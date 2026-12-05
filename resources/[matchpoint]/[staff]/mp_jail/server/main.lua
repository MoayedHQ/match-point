local cfg = MPServerConfig.Jail
local base = exports.mp_base
local punishments = exports.mp_punishments

local states = {}
local jailedOnline = {}
local migrated = false

local function resourceStarted(name)
    return GetResourceState(name) == 'started'
end

local function inCharacterCreation(src)
    return resourceStarted('mp_spawn') and exports.mp_spawn:IsCreating(src) == true
end

local function setWeaponsBlocked(src, blocked)
    if resourceStarted('mp_inventory') then
        exports.mp_inventory:SetWeaponsBlocked(src, blocked, 'jail')
    end
end

local function jailBucket(src)
    return cfg.BucketBase + src
end

local function isolate(src)
    if inCharacterCreation(src) then
        return
    end
    local ped = GetPlayerPed(src)
    if GetPlayerRoutingBucket(src) ~= jailBucket(src) then
        SetPlayerRoutingBucket(src, jailBucket(src))
    end
    if ped ~= 0 then
        FreezeEntityPosition(ped, true)
        RemoveAllPedWeapons(ped, true)
    end
end

local function restore(src)
    SetPlayerRoutingBucket(src, MPConfig.Core.DefaultBucket)
    local ped = GetPlayerPed(src)
    if ped ~= 0 then
        FreezeEntityPosition(ped, false)
    end
    if resourceStarted('mp_spawn') then
        exports.mp_spawn:Respawn(src)
    end
end

local function sendState(src, state)
    if state then
        TriggerClientEvent(
            'mp_jail:state',
            src,
            { remaining = state.remaining, total = state.total, reason = state.reason }
        )
    else
        TriggerClientEvent('mp_jail:state', src, nil)
    end
end

local function persist(accountId, state)
    MySQL.update('UPDATE mp_jail_state SET remaining_seconds = ? WHERE account_id = ? AND punishment_id = ?', {
        math.max(0, math.floor(state.remaining)),
        accountId,
        state.punishmentId,
    })
end

local function readState(accountId)
    return DB.single(
        [[
        SELECT punishment_id, remaining_seconds, total_seconds, reason,
               TIMESTAMPDIFF(SECOND, updated_at, NOW()) AS offline_seconds
        FROM mp_jail_state WHERE account_id = ?
    ]],
        { accountId }
    )
end

local function attach(src, accountId)
    local row = readState(accountId)
    if row == nil then
        print(('^1[mp_jail] could not read jail state for #%d, retrying in 10s^7'):format(accountId))
        SetTimeout(10000, function()
            if base:GetSource(accountId) == src then
                attach(src, accountId)
            end
        end)
        return
    end
    if not row then
        return
    end
    if base:GetSource(accountId) ~= src then
        return
    end
    local remaining = row.remaining_seconds
    if cfg.CountOffline then
        remaining = remaining - math.max(0, row.offline_seconds or 0)
    end
    states[accountId] = {
        punishmentId = row.punishment_id,
        remaining = remaining,
        total = row.total_seconds,
        reason = row.reason,
        lastPersist = os.time(),
    }
    jailedOnline[src] = accountId
    setWeaponsBlocked(src, true)
    isolate(src)
    sendState(src, states[accountId])
end

local function release(accountId, kind, actorSrc)
    local state = states[accountId]
    local row = state and { punishment_id = state.punishmentId } or readState(accountId)
    if not row then
        return false, 'player is not jailed'
    end
    local deleted = DB.update('DELETE FROM mp_jail_state WHERE account_id = ?', { accountId })
    if deleted == nil then
        return false, 'database unavailable'
    end
    states[accountId] = nil
    if kind == 'served' then
        punishments:Complete(row.punishment_id)
    end

    local src = base:GetSource(accountId)
    if src then
        jailedOnline[src] = nil
        setWeaponsBlocked(src, false)
        sendState(src, nil)
        restore(src)
        MP.reply(src, 'You have been released from jail.', 'success')
    end
    base:Audit(actorSrc or -1, 'punish.jail.release', accountId, { punishmentId = row.punishment_id, kind = kind })
    return true
end

local accountLocks = {}

local function withAccountLock(accountId, fn, ...)
    if math.type(accountId) ~= 'integer' then
        return false, 'invalid account'
    end
    if accountLocks[accountId] then
        return false, 'another action on this player is in progress'
    end
    accountLocks[accountId] = true
    local result = table.pack(pcall(fn, ...))
    accountLocks[accountId] = nil
    if not result[1] then
        print(('^1[%s] locked action failed: %s^7'):format(MP.resource, tostring(result[2])))
        return false, 'internal error'
    end
    return table.unpack(result, 2, result.n)
end

local function jailUnlocked(actorSrc, accountId, seconds, reason)
    if not migrated then
        return false, 'jail service is starting'
    end
    if not base:HasPermission(actorSrc, 'player.jail') then
        return false, 'forbidden'
    end
    if math.type(accountId) ~= 'integer' then
        return false, 'invalid account'
    end
    if math.type(seconds) ~= 'integer' or seconds < 10 or seconds > MP.time.MAX_SECONDS then
        return false, 'invalid duration'
    end
    local allowed, why = base:CanTargetAccount(actorSrc, accountId)
    if not allowed then
        return false, why
    end

    local limit, unlimited = punishments:GetMaxDuration(actorSrc, 'jail')
    if not unlimited and seconds > limit then
        return false, ('your rank can jail for at most %s'):format(MP.time.formatDuration(limit))
    end

    local existing = states[accountId] or readState(accountId)
    if existing == nil then
        return false, 'database unavailable'
    end
    if existing then
        return false, 'player is already jailed'
    end
    if not punishments:ConsumeActorLimit(actorSrc, 'jails') then
        return false, 'jail limit reached, try again later'
    end

    local punishmentId, text = punishments:CreateRecord(actorSrc, 'jail', accountId, reason, seconds)
    if not punishmentId then
        return false, text
    end

    local inserted = DB.insert(
        'INSERT INTO mp_jail_state (account_id, punishment_id, remaining_seconds, total_seconds, reason) VALUES (?, ?, ?, ?, ?)',
        { accountId, punishmentId, seconds, seconds, text }
    )
    if inserted == nil then
        return false, 'database unavailable'
    end
    base:Audit(actorSrc, 'punish.jail', accountId, { punishmentId = punishmentId, duration = seconds, reason = text })

    local src = base:GetSource(accountId)
    if src then
        states[accountId] = {
            punishmentId = punishmentId,
            remaining = seconds,
            total = seconds,
            reason = text,
            lastPersist = os.time(),
        }
        jailedOnline[src] = accountId
        if resourceStarted('mp_admin') then
            exports.mp_admin:ClearRestrictions(src)
        end
        setWeaponsBlocked(src, true)
        isolate(src)
        sendState(src, states[accountId])
        MP.reply(src, ('You were jailed for %s: %s'):format(MP.time.formatDuration(seconds), text), 'warning')
    end
    return true, punishmentId
end

local function jail(actorSrc, accountId, seconds, reason)
    return withAccountLock(accountId, jailUnlocked, actorSrc, accountId, seconds, reason)
end

local function unjail(actorSrc, accountId, reason)
    if not base:HasPermission(actorSrc, 'player.jail') then
        return false, 'forbidden'
    end
    local state = states[accountId] or readState(accountId)
    if state == nil then
        return false, 'database unavailable'
    end
    if not state then
        return false, 'player is not jailed'
    end
    return punishments:Revoke(actorSrc, state.punishmentId or state.punishment_id, reason)
end

AddEventHandler('mp_punishments:revoked', function(punishmentId, kind, accountId, actorSrc)
    if kind ~= 'jail' then
        return
    end
    local state = states[accountId] or readState(accountId)
    if not state then
        return
    end
    if (state.punishmentId or state.punishment_id) ~= punishmentId then
        return
    end
    release(accountId, 'revoked', actorSrc)
end)

AddEventHandler('mp:playerLoaded', function(src, accountId)
    if migrated then
        attach(src, accountId)
    end
end)

AddEventHandler('mp:playerSpawned', function(src)
    local accountId = jailedOnline[src]
    if not accountId or not states[accountId] then
        return
    end
    isolate(src)
    sendState(src, states[accountId])
end)

AddEventHandler('mp_appearance:saved', function(src)
    if jailedOnline[src] then
        SetTimeout(500, function()
            if jailedOnline[src] then
                isolate(src)
            end
        end)
    end
end)

AddEventHandler('mp:playerUnloaded', function(src, accountId)
    jailedOnline[src] = nil
    local state = states[accountId]
    if state then
        persist(accountId, state)
        states[accountId] = nil
    end
end)

exports('Jail', jail)
exports('Unjail', unjail)
exports('IsJailed', function(src)
    return jailedOnline[src] ~= nil
end)
exports('GetJailState', function(accountId)
    local state = states[accountId]
    if state then
        return {
            remaining = state.remaining,
            total = state.total,
            reason = state.reason,
            punishmentId = state.punishmentId,
        }
    end
    local row = readState(accountId)
    if not row then
        return row
    end
    return {
        remaining = row.remaining_seconds,
        total = row.total_seconds,
        reason = row.reason,
        punishmentId = row.punishment_id,
    }
end)

MP.registerCommand('jail', 'player.jail', function(src, args)
    local accountId, err = base:ResolveTarget(args[1])
    if not accountId then
        return MP.reply(src, 'Usage: jail <target> <duration> <reason> (' .. tostring(err) .. ')', 'error')
    end
    local ok, seconds = MP.time.parseDuration(args[2])
    if not ok or not seconds then
        return MP.reply(src, 'Invalid duration. Examples: 10m, 1h', 'error')
    end
    local success, result = jail(src, accountId, seconds, table.concat(args, ' ', 3))
    if not success then
        return MP.reply(src, 'Jail failed: ' .. tostring(result), 'error')
    end
    MP.reply(src, ('Player #%d jailed (#%d).'):format(accountId, result), 'success')
end)

MP.registerCommand('unjail', 'player.jail', function(src, args)
    local accountId, err = base:ResolveTarget(args[1])
    if not accountId then
        return MP.reply(src, 'Usage: unjail <target> <reason> (' .. tostring(err) .. ')', 'error')
    end
    local success, result = unjail(src, accountId, table.concat(args, ' ', 2))
    if not success then
        return MP.reply(src, 'Unjail failed: ' .. tostring(result), 'error')
    end
    MP.reply(src, ('Player #%d released.'):format(accountId), 'success')
end)

local function tick()
    local now = os.time()
    local expired = {}
    for src, accountId in pairs(jailedOnline) do
        local state = states[accountId]
        if state then
            state.remaining = state.remaining - cfg.TickInterval
            if state.remaining <= 0 then
                expired[#expired + 1] = accountId
            else
                if not inCharacterCreation(src) and GetPlayerRoutingBucket(src) ~= jailBucket(src) then
                    isolate(src)
                end
                if now - state.lastPersist >= cfg.PersistInterval then
                    state.lastPersist = now
                    persist(accountId, state)
                    sendState(src, state)
                end
            end
        end
    end
    for _, accountId in ipairs(expired) do
        release(accountId, 'served')
    end
end

CreateThread(function()
    while true do
        Wait(cfg.TickInterval * 1000)
        local ok, err = pcall(tick)
        if not ok then
            print(('^1[mp_jail] tick failed: %s^7'):format(tostring(err)))
        end
    end
end)

CreateThread(function()
    if not MP.awaitBase() then
        return
    end
    local ok, err = base:SchemaReady()
    if not ok then
        print(('^1[mp_jail] database not ready: %s^7'):format(tostring(err)))
        return
    end
    migrated = true
    for _, player in ipairs(base:GetLoadedPlayers()) do
        attach(player.src, player.accountId)
    end
end)

AddEventHandler('onResourceStop', function(resource)
    if resource ~= MP.resource then
        return
    end
    for accountId, state in pairs(states) do
        persist(accountId, state)
    end
end)
