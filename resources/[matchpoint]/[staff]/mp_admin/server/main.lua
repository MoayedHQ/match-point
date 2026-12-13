local base = exports.mp_base
local identity = exports.mp_identity
local punishments = exports.mp_punishments
local jail = exports.mp_jail
local S = MP.schema
local util = MP.util
local items = MPConfig.Items

Admin = {}

local frozen = {}
local spectating = {}

local function started(name)
    return GetResourceState(name) == 'started'
end
local function has(src, permission)
    return base:HasPermission(src, permission)
end

local MATCH_CHECKS = {
    mp_ranked = 'IsInMatch',
}

function Admin.inMatch(src)
    for resource, name in pairs(MATCH_CHECKS) do
        if started(resource) and exports[resource][name](exports[resource], src) then
            return true
        end
    end
    return false
end

function Admin.heal(src)
    local ped = GetPlayerPed(src)
    if ped == 0 then
        return false, 'player is not spawned'
    end
    if GetEntityHealth(ped) <= 100 then
        if not started('mp_spawn') then
            return false, 'spawn service unavailable'
        end
        return exports.mp_spawn:Revive(src), 'player is not spawned'
    end
    TriggerClientEvent('mp_admin:heal', src)
    return true
end

local function vitals(src, origin)
    local ped = GetPlayerPed(src)
    if ped == 0 or not DoesEntityExist(ped) then
        return -1, 'unknown', -1
    end
    local maximum = GetEntityMaxHealth(ped)
    local health = maximum > 100
            and util.clamp(math.floor((GetEntityHealth(ped) - 100) / (maximum - 100) * 100), 0, 100)
        or 0
    local vehicle = GetVehiclePedIsIn(ped, false)
    local kind = vehicle ~= 0 and DoesEntityExist(vehicle) and GetVehicleType(vehicle) or 'walking'
    return health, kind, origin and math.floor(#(origin - GetEntityCoords(ped))) or -1
end

local function onlinePlayers(viewer)
    local out = {}
    local viewerPed = viewer and GetPlayerPed(viewer) or 0
    local origin = viewerPed ~= 0 and GetEntityCoords(viewerPed) or nil
    for _, player in ipairs(base:GetLoadedPlayers()) do
        local health, vehicle, distance = vitals(player.src, origin)
        out[#out + 1] = {
            src = player.src,
            accountId = player.accountId,
            name = player.name,
            label = identity:GetLabel(player.src) or tostring(player.accountId),
            rank = player.rank,
            staff = has(player.src, 'admin.menu'),
            health = health,
            vehicle = vehicle,
            distance = distance,
            jailed = started('mp_jail') and jail:IsJailed(player.src) or false,
        }
    end
    table.sort(out, function(a, b)
        return a.src < b.src
    end)
    return out
end

local function accountRows(ids)
    if #ids == 0 then
        return {}
    end
    local rows = DB.query(
        ([[
        SELECT a.id, a.name, a.last_seen_at, a.created_at, s.rank_name, d.display_id
        FROM mp_accounts a
        LEFT JOIN mp_role_state s ON s.account_id = a.id
        LEFT JOIN mp_display_ids d ON d.account_id = a.id
        WHERE a.id IN (%s)
    ]]):format(DB.placeholders(#ids)),
        ids
    ) or {}
    for _, row in ipairs(rows) do
        row.src = base:GetSource(row.id)
    end
    return rows
end

local function escapeLike(text)
    return (text:gsub('[\\%%_]', '\\%0'))
end

local function search(query)
    local ids, seen, tags = {}, {}, {}
    local function add(id, tag)
        if not id then
            return
        end
        if not seen[id] then
            seen[id] = true
            ids[#ids + 1] = id
            tags[id] = {}
        end
        table.insert(tags[id], tag)
    end

    local q = util.trim(query):lower()
    if q:match('^[psd]:%-?%d+$') or q:match('^#%d+$') then
        local id = base:ResolveTarget(q)
        add(id, 'exact')
    elseif q:match('^%-?%d+$') then
        local n = math.tointeger(tonumber(q))
        if n then
            if n > 0 then
                add((base:ResolveTarget('p:' .. n)), 'permanent')
                add((base:ResolveTarget('s:' .. n)), 'server')
            end
            add(identity:FindAccountByDisplayId(n), 'display')
        end
    elseif utf8.len(q) and utf8.len(q) >= 2 then
        local rows = DB.query(
            "SELECT id FROM mp_accounts WHERE name LIKE ? ESCAPE '\\\\' ORDER BY last_seen_at DESC LIMIT 25",
            {
                '%' .. escapeLike(q) .. '%',
            }
        ) or {}
        for _, row in ipairs(rows) do
            add(row.id, 'name')
        end
    end

    local rows = accountRows(ids)
    for _, row in ipairs(rows) do
        row.matched = tags[row.id]
    end
    return rows
end

local function profile(actor, accountId)
    local account = base:GetAccount(accountId)
    if account == nil then
        return nil, 'database unavailable'
    end
    if not account then
        return nil, 'account not found'
    end
    local src = base:GetSource(accountId)
    local live = src and base:GetPlayer(src)
    local note = DB.single('SELECT note, author_name FROM mp_player_notes WHERE account_id = ?', { accountId })
    local nameStyle = nil
    if has(actor, 'identity.display.set') then
        nameStyle = identity:GetNameStyle(accountId) or false
    end
    local data = {
        note = note and note.note or '',
        noteAuthor = note and note.author_name or nil,
        sessionSeconds = live and math.max(0, os.time() - live.joinedAt) or 0,
        currentIdentifiers = src and has(actor, 'player.identifiers') and base:GetIdentifiers(src) or nil,
        accountId = account.id,
        name = account.name,
        rank = account.rank_name,
        assignedRank = base:GetAssignedRank(accountId),
        createdAt = account.created_at,
        lastSeenAt = account.last_seen_at,
        playtime = account.playtime_seconds,
        displayId = identity:GetDisplayId(accountId),
        nameStyle = nameStyle,
        src = src,
        online = src ~= nil,
        frozen = src and frozen[src] == true or false,
        punishments = punishments:GetHistory(accountId, 50) or {},
        jail = started('mp_jail') and jail:GetJailState(accountId) or nil,
        stats = {
            ranked = started('mp_ranked') and exports.mp_ranked:AdminStats(accountId) or nil,
        },
    }
    if started('mp_reports') and has(actor, 'report.view') then
        data.reports = DB.query(
            [[
            SELECT id, created_at, category, status, reporter_name, target_account, message FROM mp_reports
            WHERE target_account = ? OR reporter_account = ? ORDER BY id DESC LIMIT 30
        ]],
            { accountId, accountId }
        ) or {}
    end
    if started('mp_anticheat') and has(actor, 'combat.view') then
        data.combat = exports.mp_anticheat:CombatProfile(accountId)
    end
    if has(actor, 'player.identifiers') then
        data.identifiers = base:GetAccountIdentifiers(accountId) or {}
    end
    if has(actor, 'admin.viewLogs') then
        data.audit = base:QueryAudit({ targetAccountId = accountId }, 40) or {}
        if started('mp_anticheat') then
            data.security = exports.mp_anticheat:GetEvents(accountId, 40) or {}
        end
    end
    if src and started('mp_inventory') and has(actor, 'inventory.view') then
        data.inventory = exports.mp_inventory:AdminViewInventory(actor, src)
    end
    data.notes = DB.query(
        'SELECT id, note, author_name, created_at FROM mp_player_note_log WHERE account_id = ? ORDER BY id DESC LIMIT 30',
        { accountId }
    ) or {}
    if started('mp_shop') and has(actor, 'coins.manage') then
        data.coins = exports.mp_shop:GetBalance(accountId) or 0
    end
    return data
end

local function stopSpectating(actor, notifyClient)
    local entry = spectating[actor]
    if not entry then
        return
    end
    spectating[actor] = nil
    SetPlayerRoutingBucket(actor, entry.bucket)
    if started('mp_anticheat') then
        exports.mp_anticheat:SetExempt(actor, 'spectate', false)
    end
    if notifyClient then
        TriggerClientEvent('mp_admin:spectateEnd', actor)
    end
end

local function setFrozen(src, value)
    local ped = GetPlayerPed(src)
    if ped == 0 then
        return false
    end
    frozen[src] = value or nil
    FreezeEntityPosition(ped, value)
    TriggerClientEvent('mp_admin:frozen', src, value)
    return true
end

local function requireOnline(accountId)
    local src = base:GetSource(accountId)
    if not src then
        return nil, 'player is not online'
    end
    return src
end

local function teleportTo(src, x, y, z, bucket)
    local ped = GetPlayerPed(src)
    if ped == 0 then
        return false
    end
    if bucket then
        SetPlayerRoutingBucket(src, bucket)
    end
    SetEntityCoords(ped, x, y, z, false, false, false, false)
    return true
end

local actions = {}

actions['goto'] = {
    permission = 'player.teleport',
    online = true,
    target = false,
    run = function(actor, accountId, src)
        if actor == 0 then
            return false, 'console cannot teleport'
        end
        local coords = GetEntityCoords(GetPlayerPed(src))
        Admin.rememberPosition(actor)
        return teleportTo(actor, coords.x + 1.0, coords.y, coords.z, GetPlayerRoutingBucket(src))
    end,
}

actions.bring = {
    permission = 'player.bring',
    online = true,
    run = function(actor, accountId, src)
        if actor == 0 then
            return false, 'console cannot bring'
        end
        local coords = GetEntityCoords(GetPlayerPed(actor))
        return teleportTo(src, coords.x + 1.0, coords.y, coords.z, GetPlayerRoutingBucket(actor))
    end,
}

actions.freeze = {
    permission = 'player.freeze',
    online = true,
    run = function(actor, accountId, src, params)
        local value = params.frozen
        if value == nil then
            value = not frozen[src]
        end
        return setFrozen(src, value), nil, { frozen = value }
    end,
}

actions.spectate = {
    permission = 'player.spectate',
    online = true,
    run = function(actor, accountId, src)
        if actor == 0 then
            return false, 'console cannot spectate'
        end
        if actor == src then
            return false, 'cannot spectate yourself'
        end
        local previous = spectating[actor]
        spectating[actor] = { target = src, bucket = previous and previous.bucket or GetPlayerRoutingBucket(actor) }
        SetPlayerRoutingBucket(actor, GetPlayerRoutingBucket(src))
        if started('mp_anticheat') then
            exports.mp_anticheat:SetExempt(actor, 'spectate', true)
        end
        local coords = GetEntityCoords(GetPlayerPed(src))
        TriggerClientEvent('mp_admin:spectate', actor, { target = src, x = coords.x, y = coords.y, z = coords.z })
        return true
    end,
}

actions.heal = {
    permission = 'player.heal',
    online = true,
    target = false,
    run = function(_, _, src)
        return Admin.heal(src)
    end,
}

actions.revive = {
    permission = 'player.revive',
    online = true,
    target = false,
    run = function(_, _, src)
        if not started('mp_spawn') then
            return false, 'spawn service unavailable'
        end
        return exports.mp_spawn:Revive(src), 'player is not spawned'
    end,
}

actions.kick = {
    delegated = true,
    run = function(actor, accountId, _, params)
        return punishments:Kick(actor, accountId, params.reason)
    end,
}

actions.warn = {
    delegated = true,
    run = function(actor, accountId, _, params)
        return punishments:Warn(actor, accountId, params.reason)
    end,
}

actions.ban = {
    delegated = true,
    run = function(actor, accountId, _, params)
        local ok, duration = MP.time.parseDuration(params.duration or '')
        if not ok then
            return false, 'invalid duration'
        end
        return punishments:Ban(actor, accountId, duration, params.reason)
    end,
}

actions.revoke = {
    delegated = true,
    run = function(actor, _, _, params)
        if not params.punishmentId then
            return false, 'missing punishment id'
        end
        return punishments:Revoke(actor, params.punishmentId, params.reason)
    end,
}

actions.jail = {
    delegated = true,
    run = function(actor, accountId, _, params)
        local ok, duration = MP.time.parseDuration(params.duration or '')
        if not ok or not duration then
            return false, 'invalid duration'
        end
        return jail:Jail(actor, accountId, duration, params.reason)
    end,
}

actions.unjail = {
    delegated = true,
    run = function(actor, accountId, _, params)
        return jail:Unjail(actor, accountId, params.reason)
    end,
}

actions.setDisplayId = {
    delegated = true,
    run = function(actor, accountId, _, params)
        local value = params.reset and nil or params.value
        if not params.reset and value == nil then
            return false, 'missing value'
        end
        return identity:SetDisplayId(actor, accountId, value)
    end,
}

actions.setNameStyle = {
    delegated = true,
    run = function(actor, accountId, _, params)
        if params.reset then
            return identity:SetNameStyle(actor, accountId, nil)
        end
        return identity:SetNameStyle(actor, accountId, {
            name = params.name,
            color = params.color,
            font = params.font,
            bold = params.bold,
            prefix = params.prefix,
            suffix = params.suffix,
        })
    end,
}

actions.giveItem = {
    permission = 'inventory.give',
    online = true,
    target = false,
    run = function(actor, _, src, params)
        if not started('mp_inventory') then
            return false, 'inventory unavailable'
        end
        return exports.mp_inventory:AdminGiveItem(actor, src, params.item, params.count or 1)
    end,
}

actions.resetAppearance = {
    delegated = true,
    run = function(actor, accountId)
        return exports.mp_appearance:ResetAppearance(actor, accountId)
    end,
}

actions.openAppearance = {
    permission = 'player.appearance',
    online = true,
    target = false,
    run = function(actor, _, src)
        return exports.mp_appearance:OpenEditorFor(actor, src)
    end,
}

local STAT_BOARDS = { ranked = 'mp_ranked' }

actions.setStats = {
    permission = 'stats.manage',
    run = function(_, accountId, _, params)
        local resource = STAT_BOARDS[params.board or '']
        if not resource then
            return false, 'unknown stat board'
        end
        if not started(resource) then
            return false, 'service unavailable'
        end
        if not params.field or not params.mode or not params.amount then
            return false, 'missing value'
        end
        local ok, result = exports[resource]:AdminSetStats(accountId, params.field, params.mode, params.amount)
        if not ok then
            return false, result
        end
        return true,
            nil,
            {
                board = params.board,
                field = params.field,
                mode = params.mode,
                amount = params.amount,
                result = result and result[params.field],
            }
    end,
}

actions.removeItem = {
    permission = 'inventory.manage',
    online = true,
    run = function(actor, _, src, params)
        if not started('mp_inventory') then
            return false, 'inventory unavailable'
        end
        if not params.slot then
            return false, 'missing slot'
        end
        return exports.mp_inventory:AdminRemoveSlot(actor, src, params.slot, params.count)
    end,
}

actions.clearInventory = {
    permission = 'inventory.manage',
    online = true,
    run = function(actor, _, src)
        if not started('mp_inventory') then
            return false, 'inventory unavailable'
        end
        return exports.mp_inventory:AdminClearInventory(actor, src)
    end,
}

actions.coins = {
    permission = 'coins.manage',
    run = function(actor, accountId, _, params)
        if not started('mp_shop') then
            return false, 'shop unavailable'
        end
        local amount = params.amount
        if not amount or amount < 1 or amount > 1000000 then
            return false, 'invalid amount'
        end
        if params.mode ~= 'add' and params.mode ~= 'take' then
            return false, 'invalid mode'
        end
        local actorName = actor == 0 and 'console' or base:GetActor(actor).name
        local ok, result
        if params.mode == 'add' then
            ok, result = exports.mp_shop:Credit(accountId, amount, 'staff')
        else
            ok, result = exports.mp_shop:Take(accountId, amount, 'staff', actorName)
        end
        if not ok then
            return false, type(result) == 'string' and result or 'coins could not be changed'
        end
        return true, nil, { mode = params.mode, amount = amount }
    end,
}

local ACTION_NAMES = util.keys(actions)

local PARAMS = S.object({
    reason = S.optional(S.string(0, 200, { sanitize = true })),
    duration = S.optional(S.string(1, 32)),
    value = S.optional(S.int(-1000000, 1000000)),
    reset = S.optional(S.bool()),
    punishmentId = S.optional(S.int(1, 2147483647)),
    item = S.optional(S.string(1, 64, { pattern = '^[%w_]+$' })),
    count = S.optional(S.int(1, 1000)),
    frozen = S.optional(S.bool()),
    slot = S.optional(S.int(1, 200)),
    board = S.optional(S.enum({ 'ranked' })),
    field = S.optional(S.string(1, 24, { pattern = '^[%a_]+$' })),
    mode = S.optional(S.enum({ 'set', 'add', 'take' })),
    amount = S.optional(S.int(-1000000, 1000000)),
    name = S.optional(S.string(0, 24, { sanitize = true })),
    color = S.optional(S.string(7, 7, { pattern = '^#%x%x%x%x%x%x$' })),
    font = S.optional(S.string(1, 24, { pattern = '^[%a_]+$' })),
    bold = S.optional(S.bool()),
    prefix = S.optional(S.string(0, 64, { sanitize = true })),
    suffix = S.optional(S.string(0, 64, { sanitize = true })),
})

local ACTOR_MATCH_BLOCKED = { ['goto'] = true, bring = true, spectate = true, heal = true, revive = true }
local TARGET_MATCH_BLOCKED = { bring = true, heal = true, revive = true }

local function runAction(actor, name, accountId, params)
    local action = actions[name]
    if not action then
        return false, 'unknown action'
    end
    params = params or {}
    if action.delegated then
        local ok, result = action.run(actor, accountId, nil, params)
        return ok == true, result
    end
    if not has(actor, action.permission) then
        return false, 'forbidden'
    end
    local src
    if action.online then
        local err
        src, err = requireOnline(accountId)
        if not src then
            return false, err
        end
    end
    if action.target ~= false then
        local allowed, why = base:CanTargetAccount(actor, accountId)
        if not allowed then
            return false, why
        end
    end
    if actor ~= 0 and ACTOR_MATCH_BLOCKED[name] and Admin.inMatch(actor) then
        return false, 'not available during a match'
    end
    if src and TARGET_MATCH_BLOCKED[name] and Admin.inMatch(src) then
        return false, 'player is in a match'
    end
    local ok, err, details = action.run(actor, accountId, src, params)
    if ok then
        base:Audit(actor, 'admin.' .. name, accountId, details or params)
    end
    return ok == true, err
end

local function discordCard(src)
    if GetResourceState('mp_discord') ~= 'started' then
        return nil
    end
    local discordId
    for _, identifier in ipairs(base:GetIdentifiers(src) or {}) do
        discordId = tostring(identifier):match('^discord:(%d+)$')
        if discordId then
            break
        end
    end
    if not discordId then
        return nil
    end
    local ok, profile = pcall(function()
        return exports.mp_discord:GetMemberProfile(discordId, true)
    end)
    if not ok or type(profile) ~= 'table' then
        return nil
    end
    return {
        name = profile.nick or profile.globalName or profile.username,
        username = profile.username,
        avatar = profile.avatarUrl,
    }
end

MP.callback.register('mp_admin:open', { permission = 'admin.menu', rate = { 3, 0.5 } }, function(src)
    local itemList = {}
    if has(src, 'inventory.give') or has(src, 'inventory.view') then
        for name, def in pairs(items) do
            itemList[#itemList + 1] = { name = name, label = def.label, image = def.image or (name .. '.png') }
        end
        table.sort(itemList, function(a, b)
            return a.label < b.label
        end)
    end
    return true,
        {
            permissions = base:GetPermissions(src),
            rank = base:GetRank(src),
            ranks = base:GetRanks(),
            items = itemList,
            self = base:GetAccountId(src),
            imagePath = MPConfig.Inventory.ImagePath,
            serverName = MPConfig.Core.ServerName,
            maxPlayers = GetConvarInt('sv_maxclients', 48),
            mode = Admin.currentMode(src),
            nameOptions = identity:GetNameOptions(),
            discord = discordCard(src),
        }
end)

MP.callback.register('mp_admin:players', { permission = 'admin.menu', rate = { 5, 1 } }, function(src)
    if Admin.inMatch(src) then
        return false, 'not available during a match'
    end
    return true, onlinePlayers(src)
end)

MP.callback.register('mp_admin:search', {
    permission = 'player.search',
    rate = { 5, 1 },
    schema = { S.string(1, 64, { sanitize = true }) },
}, function(_, query)
    return true, search(query)
end)

MP.callback.register('mp_admin:profile', {
    permission = 'player.search',
    rate = { 6, 1 },
    schema = { S.int(1, 2147483647) },
}, function(src, accountId)
    local data, err = profile(src, accountId)
    if not data then
        return false, err
    end
    if data.src then
        local card = discordCard(data.src)
        data.avatar = card and card.avatar or nil
    end
    return true, data
end)

MP.callback.register('mp_admin:action', {
    permission = 'admin.menu',
    rate = { 8, 1 },
    schema = { S.enum(ACTION_NAMES), S.int(1, 2147483647), S.optional(PARAMS) },
}, function(src, name, accountId, params)
    return runAction(src, name, accountId, params)
end)

MP.callback.register('mp_admin:audit', {
    permission = 'admin.viewLogs',
    rate = { 5, 1 },
    schema = {
        S.optional(S.object({
            action = S.optional(S.string(1, 64, { pattern = '^[%w_%.%-]+$' })),
            prefix = S.optional(S.string(1, 32, { pattern = '^[%w_%.%-]+$' })),
            targetAccountId = S.optional(S.int(1, 2147483647)),
            actorAccountId = S.optional(S.int(1, 2147483647)),
            beforeId = S.optional(S.int(1, 9007199254740991)),
        })),
    },
}, function(_, filters)
    filters = filters or {}
    local rows = base:QueryAudit(filters, 50, filters.beforeId)
    if not rows then
        return false, 'database unavailable'
    end
    return true, rows
end)

local startedAt = os.time()

local function count(sql, params)
    local ok, value = pcall(MySQL.scalar.await, sql, params)
    return ok and tonumber(value) or 0
end

MP.callback.register('mp_admin:dashboard', { permission = 'admin.menu', rate = { 4, 0.5 } }, function(src)
    local loaded = base:GetLoadedPlayers()
    local staff = {}
    for _, player in ipairs(loaded) do
        if has(player.src, 'admin.menu') then
            staff[#staff + 1] = {
                src = player.src,
                accountId = player.accountId,
                name = player.name,
                rank = player.rank,
                label = identity:GetLabel(player.src) or tostring(player.accountId),
            }
        end
    end
    local recentSecurity = {}
    if has(src, 'admin.viewLogs') then
        local ok, rows = pcall(
            MySQL.query.await,
            'SELECT id, created_at, account_id, player_name, category, severity FROM mp_security_events ORDER BY id DESC LIMIT 8'
        )
        if ok and rows then
            recentSecurity = rows
        end
    end
    return true,
        {
            online = #loaded,
            maxPlayers = GetConvarInt('sv_maxclients', 48),
            staffOnline = #staff,
            staff = staff,
            accounts = count('SELECT COUNT(*) FROM mp_accounts'),
            activeBans = count(
                "SELECT COUNT(*) FROM mp_punishments WHERE type = 'ban' AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > NOW())"
            ),
            activeJails = count('SELECT COUNT(*) FROM mp_jail_state'),
            punishments24h = count('SELECT COUNT(*) FROM mp_punishments WHERE created_at > NOW() - INTERVAL 1 DAY'),
            security24h = count('SELECT COUNT(*) FROM mp_security_events WHERE created_at > NOW() - INTERVAL 1 DAY'),
            uptime = os.time() - startedAt,
            recentAudit = has(src, 'admin.viewLogs') and (base:QueryAudit({}, 12) or {}) or {},
            recentSecurity = recentSecurity,
        }
end)

local PUNISHMENT_FILTERS = { active = true, ban = true, jail = true, mute = true, warn = true, kick = true, all = true }

MP.callback.register('mp_admin:punishments', {
    permission = 'player.search',
    rate = { 5, 1 },
    schema = { S.object({ filter = S.enum(util.keys(PUNISHMENT_FILTERS)) }) },
}, function(_, query)
    local where, params = {}, {}
    if query.filter == 'active' then
        where[#where + 1] =
            "p.revoked_at IS NULL AND p.completed_at IS NULL AND ((p.type = 'jail' AND js.account_id IS NOT NULL) OR (p.type IN ('ban', 'mute') AND (p.expires_at IS NULL OR p.expires_at > NOW())))"
    elseif query.filter ~= 'all' then
        where[#where + 1] = 'p.type = ?'
        params[#params + 1] = query.filter
    end
    local sql = [[
        SELECT p.id, p.type, p.account_id, a.name AS account_name, p.reason, p.actor_name, p.created_at,
               p.duration_seconds, p.revoked_at,
               CASE WHEN p.type = 'jail' THEN js.remaining_seconds ELSE TIMESTAMPDIFF(SECOND, NOW(), p.expires_at) END AS remaining,
               (p.revoked_at IS NULL AND p.completed_at IS NULL AND (
                   (p.type = 'jail' AND js.account_id IS NOT NULL) OR
                   (p.type <> 'jail' AND (p.expires_at IS NULL OR p.expires_at > NOW()))
               )) AS active
        FROM mp_punishments p
        JOIN mp_accounts a ON a.id = p.account_id
        LEFT JOIN mp_jail_state js ON js.punishment_id = p.id
    ]]
    if #where > 0 then
        sql = sql .. ' WHERE ' .. table.concat(where, ' AND ')
    end
    sql = sql .. ' ORDER BY p.id DESC LIMIT 100'
    local rows = DB.query(sql, params)
    if not rows then
        return false, 'database unavailable'
    end
    return true, rows
end)

local noclip = {}
local godmode = {}

local superjump = {}

local function setGodmode(src, enabled)
    godmode[src] = enabled or nil
    if started('mp_anticheat') then
        exports.mp_anticheat:SetExempt(src, 'godmode', enabled == true)
    end
    TriggerClientEvent('mp_admin:godmode', src, enabled)
end

AddEventHandler('onResourceStart', function(resource)
    if resource ~= 'mp_anticheat' then
        return
    end
    for src in pairs(godmode) do
        exports.mp_anticheat:SetExempt(src, 'godmode', true)
    end
    for src in pairs(noclip) do
        exports.mp_anticheat:SetExempt(src, 'noclip', true)
    end
    for src in pairs(spectating) do
        exports.mp_anticheat:SetExempt(src, 'spectate', true)
    end
end)

local TOOLS = {
    noclip = {
        permission = 'admin.noclip',
        run = function(src)
            local enabled = not noclip[src]
            if enabled and Admin.inMatch(src) then
                return nil, 'not available during a match'
            end
            noclip[src] = enabled or nil
            if started('mp_anticheat') then
                exports.mp_anticheat:SetExempt(src, 'noclip', enabled)
            end
            TriggerClientEvent('mp_admin:noclip', src, enabled)
            base:Audit(src, 'admin.tool.noclip', base:GetAccountId(src), { enabled = enabled })
            return { message = enabled and 'Noclip enabled' or 'Noclip disabled' }
        end,
    },
    godmode = {
        permission = 'admin.godmode',
        run = function(src)
            local enabled = not godmode[src]
            if enabled and Admin.inMatch(src) then
                return nil, 'not available during a match'
            end
            setGodmode(src, enabled)
            base:Audit(src, 'admin.tool.godmode', base:GetAccountId(src), { enabled = enabled })
            return { message = enabled and 'God mode enabled' or 'God mode disabled' }
        end,
    },
    superjump = {
        permission = 'admin.noclip',
        run = function(src)
            local enabled = not superjump[src]
            if enabled and Admin.inMatch(src) then
                return nil, 'not available during a match'
            end
            superjump[src] = enabled or nil
            TriggerClientEvent('mp_admin:superjump', src, enabled)
            base:Audit(src, 'admin.tool.superjump', base:GetAccountId(src), { enabled = enabled })
            return { message = enabled and 'Super Jump enabled' or 'Super Jump disabled' }
        end,
    },
    waypoint = {
        permission = 'player.teleport',
        run = function(src)
            if Admin.inMatch(src) then
                return nil, 'not available during a match'
            end
            Admin.rememberPosition(src)
            TriggerClientEvent('mp_admin:waypoint', src)
            base:Audit(src, 'admin.tool.waypoint', base:GetAccountId(src), nil)
            return { message = 'Teleporting to waypoint' }
        end,
    },
    heal = {
        permission = 'player.heal',
        run = function(src)
            if Admin.inMatch(src) then
                return nil, 'not available during a match'
            end
            TriggerClientEvent('mp_admin:heal', src)
            local ped = GetPlayerPed(src)
            if ped ~= 0 then
                SetPedArmour(ped, 100)
            end
            return { message = 'Healed' }
        end,
    },
    revive = {
        permission = 'player.revive',
        run = function(src)
            if Admin.inMatch(src) then
                return nil, 'not available during a match'
            end
            if not started('mp_spawn') or not exports.mp_spawn:Revive(src) then
                return nil, 'not spawned'
            end
            return { message = 'Revived' }
        end,
    },
    coords = {
        permission = 'admin.menu',
        run = function(src)
            local ped = GetPlayerPed(src)
            if ped == 0 then
                return nil, 'no ped'
            end
            local c = GetEntityCoords(ped)
            return { text = ('vector4(%.2f, %.2f, %.2f, %.2f)'):format(c.x, c.y, c.z, GetEntityHeading(ped)) }
        end,
    },
    appearance = {
        permission = 'player.appearance',
        run = function(src)
            local ok, err = exports.mp_appearance:OpenEditorFor(src, src)
            if not ok then
                return nil, err
            end
            return { message = 'Appearance editor opened' }
        end,
    },
}

MP.callback.register('mp_admin:tool', {
    permission = 'admin.menu',
    rate = { 6, 1 },
    schema = { S.object({ name = S.enum(util.keys(TOOLS)) }) },
}, function(src, data)
    local tool = TOOLS[data.name]
    if not has(src, tool.permission) then
        return false, 'forbidden'
    end
    local result, err = tool.run(src)
    if not result then
        return false, err
    end
    return true, result
end)

local MODES = { noclip = noclip, godmode = godmode, superjump = superjump }

function Admin.setMode(src, mode)
    local active = MODES[mode] and MODES[mode][src]
    if MODES[mode] then
        if not has(src, TOOLS[mode].permission) then
            return false, 'You do not have this permission.'
        end
        if not active and Admin.inMatch(src) then
            return false, 'Not available during a match.'
        end
    end
    for name, enabled in pairs(MODES) do
        if enabled[src] then
            TOOLS[name].run(src)
        end
    end
    if mode == 'normal' or active then
        return true, { mode = 'normal', message = 'Returned to default player mode.' }
    end
    if mode == 'noclip' then
        Admin.rememberPosition(src)
    end
    local result, err = TOOLS[mode].run(src)
    if not result then
        return false, err
    end
    return true, { mode = mode }
end

local function currentMode(src)
    for name, enabled in pairs(MODES) do
        if enabled[src] then
            return name
        end
    end
    return 'normal'
end

Admin.currentMode = currentMode

AddEventHandler('mp:playerUnloaded', function(src)
    noclip[src] = nil
    godmode[src] = nil
    superjump[src] = nil
end)

MP.callback.register('mp_admin:world', { permission = 'world.control', rate = { 5, 1 } }, function()
    if not started('mp_world') then
        return false, 'world service unavailable'
    end
    return true, exports.mp_world:GetWorld()
end)

MP.callback.register('mp_admin:setWorld', {
    permission = 'world.control',
    rate = { 6, 1 },
    schema = {
        S.object({
            hour = S.optional(S.int(0, 23)),
            minute = S.optional(S.int(0, 59)),
            weather = S.optional(S.enum(MPConfig.Weather.Types)),
            freeze = S.optional(S.bool()),
        }),
    },
}, function(src, patch)
    if not started('mp_world') then
        return false, 'world service unavailable'
    end
    local ok, result = exports.mp_world:SetWorld(patch)
    if not ok then
        return false, result
    end
    base:Audit(src, 'admin.world', base:GetAccountId(src), patch)
    return true, result
end)

MP.callback.register('mp_admin:rankedList', { permission = 'ranked.manage', rate = { 4, 1 } }, function()
    if not started('mp_ranked') then
        return false, 'ranked service unavailable'
    end
    return true, exports.mp_ranked:AdminMatches()
end)

local rankedActions = {
    stop = function(_, data)
        return exports.mp_ranked:AdminStop(data.match, data.team)
    end,
    pause = function(_, data)
        return exports.mp_ranked:AdminPause(data.match, data.value)
    end,
    endRound = function(_, data)
        return exports.mp_ranked:AdminEndRound(data.match)
    end,
    score = function(_, data)
        if not data.team or not data.delta then
            return false, 'invalid_request'
        end
        return exports.mp_ranked:AdminScore(data.match, data.team, data.delta)
    end,
    kick = function(src, data)
        if not data.player then
            return false, 'invalid_request'
        end
        local allowed, why = base:CanTarget(src, data.player)
        if not allowed then
            return false, why
        end
        return exports.mp_ranked:AdminKick(data.match, data.player)
    end,
    replace = function(src, data)
        if not data.player or not data.target then
            return false, 'invalid_request'
        end
        local allowed, why = base:CanTarget(src, data.player)
        if not allowed then
            return false, why
        end
        return exports.mp_ranked:AdminReplace(data.match, data.player, data.target, src)
    end,
}

MP.callback.register('mp_admin:rankedAction', {
    permission = 'ranked.manage',
    rate = { 8, 2 },
    schema = {
        S.object({
            action = S.enum({ 'stop', 'pause', 'endRound', 'score', 'kick', 'replace' }),
            match = S.int(1, 2147483647),
            player = S.optional(S.int(1, 65535)),
            target = S.optional(S.string(1, 32)),
            team = S.optional(S.enum({ 'A', 'B' })),
            delta = S.optional(S.int(-1, 1)),
            value = S.optional(S.bool()),
        }),
    },
}, function(src, data)
    if not started('mp_ranked') then
        return false, 'ranked service unavailable'
    end
    if exports.mp_ranked:GetMatchId(src) == data.match then
        return false, 'you are playing in this match'
    end
    local ok, why = rankedActions[data.action](src, data)
    if not ok then
        return false, why
    end
    base:Audit(src, 'ranked.' .. data.action, base:GetAccountId(src), data)
    return true
end)

MP.callback.register('mp_admin:queueState', { permission = 'queue.manage', rate = { 4, 1 } }, function()
    local priorities = base:QueuePriorities()
    if not priorities then
        return false, 'database_error'
    end
    local state = base:QueueState()
    state.priorities = priorities
    return true, state
end)

local queueActions = {
    pause = function(_, data)
        return base:QueueSetPaused(data.value == true), nil, nil
    end,
    remove = function(src, data)
        if not data.entry then
            return false, 'invalid_request'
        end
        local found, accountId = base:QueueEntryAccount(data.entry)
        if not found then
            return false, 'entry_not_found'
        end
        if accountId then
            local allowed, why = base:CanTargetAccount(src, accountId)
            if not allowed then
                return false, why
            end
        end
        local ok, why = base:QueueRemove(data.entry)
        return ok, why, accountId
    end,
    front = function(_, data)
        if not data.entry then
            return false, 'invalid_request'
        end
        local found, accountId = base:QueueEntryAccount(data.entry)
        if not found then
            return false, 'entry_not_found'
        end
        local ok, why = base:QueueFront(data.entry)
        return ok, why, accountId
    end,
    grant = function(src, data)
        if not data.target or not data.points then
            return false, 'invalid_request'
        end
        local accountId, resolveError = base:ResolveTarget(data.target)
        if not accountId then
            return false, resolveError
        end
        local allowed, why = base:CanTargetAccount(src, accountId)
        if not allowed then
            return false, why
        end
        local note = data.note and util.sanitizeText(data.note, 120) or nil
        local ok, failure = base:QueueSetPriority(accountId, data.points, data.days, note, base:GetAccountId(src))
        return ok, failure, accountId
    end,
    revoke = function(src, data)
        if not data.account then
            return false, 'invalid_request'
        end
        local allowed, why = base:CanTargetAccount(src, data.account)
        if not allowed then
            return false, why
        end
        local ok, failure = base:QueueRemovePriority(data.account)
        return ok, failure, data.account
    end,
}

MP.callback.register('mp_admin:queueAction', {
    permission = 'queue.manage',
    rate = { 8, 2 },
    schema = {
        S.object({
            action = S.enum({ 'pause', 'remove', 'front', 'grant', 'revoke' }),
            entry = S.optional(S.int(1, 2147483647)),
            account = S.optional(S.int(1, 2147483647)),
            target = S.optional(S.string(1, 32)),
            points = S.optional(S.int(1, 1000)),
            days = S.optional(S.int(1, 3650)),
            note = S.optional(S.string(1, 120)),
            value = S.optional(S.bool()),
        }),
    },
}, function(src, data)
    local ok, why, accountId = queueActions[data.action](src, data)
    if not ok then
        return false, why
    end
    base:Audit(src, 'queue.' .. data.action, accountId or base:GetAccountId(src), data)
    return true
end)

MP.net.on('mp_admin:spectateStop', { rate = { 3, 1 } }, function(src)
    stopSpectating(src, false)
end)

local function openCommand(src, args)
    if src == 0 then
        return
    end
    local target, why = Admin.resolvePanelTarget(table.concat(args, ' '))
    if why then
        return MP.reply(src, why, 'error')
    end
    TriggerClientEvent('mp_admin:openPanel', src, target)
end

MP.registerCommand('admin', 'admin.menu', openCommand)

exports('ClearRestrictions', function(src)
    if frozen[src] then
        setFrozen(src, false)
    end
    stopSpectating(src, true)
    for actor, entry in pairs(spectating) do
        if entry.target == src then
            stopSpectating(actor, true)
        end
    end
end)
Admin.runAction = runAction
function Admin.spectateTarget(src)
    return spectating[src] and spectating[src].target
end
exports('RunAction', runAction)
exports('IsSpectating', function(src)
    return spectating[src] ~= nil
end)

AddEventHandler('mp:playerUnloaded', function(src)
    frozen[src] = nil
    spectating[src] = nil
    for actor, entry in pairs(spectating) do
        if entry.target == src then
            stopSpectating(actor, true)
        end
    end
end)

AddEventHandler('mp:playerRankChanged', function(src)
    if spectating[src] and not has(src, 'player.spectate') then
        stopSpectating(src, true)
    end
end)

AddEventHandler('mp:playerRankChanged', function(src)
    if noclip[src] and not has(src, 'admin.noclip') then
        noclip[src] = nil
        if started('mp_anticheat') then
            exports.mp_anticheat:SetExempt(src, 'noclip', false)
        end
        TriggerClientEvent('mp_admin:noclip', src, false)
    end
    if godmode[src] and not has(src, 'admin.godmode') then
        setGodmode(src, nil)
    end
    if superjump[src] and not has(src, 'admin.noclip') then
        superjump[src] = nil
        TriggerClientEvent('mp_admin:superjump', src, false)
    end
end)

CreateThread(function()
    while true do
        Wait(2000)
        for name, active in pairs(MODES) do
            for src in pairs(active) do
                if Admin.inMatch(src) then
                    TOOLS[name].run(src)
                end
            end
        end
    end
end)

local function toolCommand(command, name)
    local tool = TOOLS[name]
    MP.registerCommand(command, tool.permission, function(src)
        if src == 0 then
            return
        end
        local result, err = tool.run(src)
        if not result then
            return MP.reply(src, ('%s failed: %s'):format(command, tostring(err)), 'error')
        end
        MP.reply(src, result.message, 'success')
    end)
end

toolCommand('noclip', 'noclip')
toolCommand('godmode', 'godmode')
toolCommand('superjump', 'superjump')
toolCommand('tpm', 'waypoint')
toolCommand('heal', 'heal')
toolCommand('revive', 'revive')

local function targetCommand(command, permission, action)
    MP.registerCommand(command, permission, function(src, args)
        if src == 0 then
            return
        end
        local accountId, err = base:ResolveTarget(args[1])
        if not accountId then
            return MP.reply(src, ('Usage: %s <target> (%s)'):format(command, tostring(err)), 'error')
        end
        local ok, why = runAction(src, action, accountId, {})
        if not ok then
            return MP.reply(src, ('%s failed: %s'):format(command, tostring(why)), 'error')
        end
        MP.reply(src, 'Done.', 'success')
    end)
end

targetCommand('goto', 'player.teleport', 'goto')
targetCommand('bring', 'player.bring', 'bring')

for _, format in ipairs({ 'vec2', 'vec3', 'vec4', 'heading' }) do
    MP.registerCommand(format, 'admin.menu', function(src)
        if src ~= 0 then
            TriggerClientEvent('mp_admin:position', src, format)
        end
    end)
end

local NOTE_LOG_MAX = 500

MP.callback.register('mp_admin:notes', {
    permission = 'player.search',
    rate = { 4, 1 },
    schema = {
        S.object({
            accountId = S.int(1, 2147483647),
            op = S.enum({ 'add', 'delete' }),
            text = S.optional(S.string(1, NOTE_LOG_MAX, { sanitize = true })),
            id = S.optional(S.int(1, 9007199254740991)),
        }),
    },
}, function(src, data)
    local allowed, why = base:CanTargetAccount(src, data.accountId)
    if not allowed and base:GetAccountId(src) ~= data.accountId then
        return false, why or 'forbidden'
    end
    if data.op == 'add' then
        local text = util.trim(((data.text or ''):gsub('[\0-\8\11-\31\127]', '')))
        if text == '' then
            return false, 'note is empty'
        end
        local inserted = DB.insert(
            'INSERT INTO mp_player_note_log (account_id, author_account, author_name, note) VALUES (?, ?, ?, ?)',
            { data.accountId, base:GetAccountId(src), base:GetActor(src).name, text }
        )
        if not inserted then
            return false, 'database unavailable'
        end
        base:Audit(src, 'admin.noteAdd', data.accountId, { note = util.sanitizeText(text, 200) })
    else
        if not data.id then
            return false, 'missing note'
        end
        local removed = DB.update(
            'DELETE FROM mp_player_note_log WHERE id = ? AND account_id = ?',
            { data.id, data.accountId }
        )
        if not removed or removed < 1 then
            return false, 'note not found'
        end
        base:Audit(src, 'admin.noteDelete', data.accountId, { id = data.id })
    end
    return true,
        DB.query(
            'SELECT id, note, author_name, created_at FROM mp_player_note_log WHERE account_id = ? ORDER BY id DESC LIMIT 30',
            { data.accountId }
        ) or {}
end)

local function zoneOf(src)
    if started('mp_spawn') then
        local ok, zone = pcall(function()
            return exports.mp_spawn:GetZone(src)
        end)
        if ok and type(zone) == 'table' and type(zone.key) == 'string' then
            return zone.key
        end
    end
    return nil
end

MP.callback.register('mp_admin:map', { permission = 'admin.menu', rate = { 3, 1 } }, function()
    local list = {}
    for _, player in ipairs(base:GetLoadedPlayers()) do
        local ped = GetPlayerPed(player.src)
        if ped ~= 0 then
            local at = GetEntityCoords(ped)
            list[#list + 1] = {
                src = player.src,
                accountId = player.accountId,
                name = player.name,
                label = identity:GetLabel(player.src) or tostring(player.accountId),
                x = math.floor(at.x * 10 + 0.5) / 10,
                y = math.floor(at.y * 10 + 0.5) / 10,
                z = math.floor(at.z * 10 + 0.5) / 10,
                bucket = GetPlayerRoutingBucket(player.src),
                health = GetEntityHealth(ped),
                inMatch = Admin.inMatch(player.src),
                zone = zoneOf(player.src),
                frozen = frozen[player.src] == true,
            }
        end
    end
    return true, list
end)

local BULK_ACTIONS = { heal = true, revive = true, bring = true, freeze = true, unfreeze = true, kick = true }

MP.callback.register('mp_admin:bulk', {
    permission = 'admin.menu',
    rate = { 2, 1 },
    schema = {
        S.object({
            action = S.enum(util.keys(BULK_ACTIONS)),
            ids = S.array(S.int(1, 2147483647), 32, 1),
            reason = S.optional(S.string(0, 200, { sanitize = true })),
        }),
    },
}, function(src, data)
    local name, params = data.action, {}
    if name == 'freeze' or name == 'unfreeze' then
        params.frozen = name == 'freeze'
        name = 'freeze'
    elseif name == 'kick' then
        if not data.reason or util.trim(data.reason) == '' then
            return false, 'reason required'
        end
        params.reason = data.reason
    end
    local seen, done, failed = {}, 0, {}
    for _, accountId in ipairs(data.ids) do
        if not seen[accountId] then
            seen[accountId] = true
            local ok, err = runAction(src, name, accountId, params)
            if ok then
                done = done + 1
            else
                failed[#failed + 1] = { accountId = accountId, error = err }
            end
        end
    end
    return true, { done = done, failed = failed }
end)
