local cfg = MPConfig.Reports
local base = exports.mp_base
local S = MP.schema
local util = MP.util

local VIEW = 'report.view'
local HANDLE = 'report.handle'
local OPEN_STATES = { open = true, claimed = true }

local migrated = false
local lastReport = {}
local known = {}
local recent = {}
local categories, categoryKeys = {}, {}
for _, entry in ipairs(cfg.Categories) do
    categories[entry.key] = entry
    categoryKeys[#categoryKeys + 1] = entry.key
end

local function started(name)
    return GetResourceState(name) == 'started'
end

local function playerName(src)
    return util.sanitizeText(GetPlayerName(src) or 'Player', 32)
end

local function labelOf(src)
    return started('mp_identity') and exports.mp_identity:GetLabel(src) or tostring(src)
end

local function modeOf(src)
    local checks = {
        { 'mp_ranked', 'IsInMatch', 'Ranked' },
    }
    for _, check in ipairs(checks) do
        if started(check[1]) then
            local ok, value = pcall(function()
                return exports[check[1]][check[2]](exports[check[1]], src)
            end)
            if ok and value then
                return check[3]
            end
        end
    end
    return 'Lobby'
end

local function snapshot(src)
    local ped = GetPlayerPed(src)
    if ped == 0 then
        return nil
    end
    local c = GetEntityCoords(ped)
    return {
        x = math.floor(c.x * 10) / 10,
        y = math.floor(c.y * 10) / 10,
        z = math.floor(c.z * 10) / 10,
        health = GetEntityHealth(ped),
        armour = GetPedArmour(ped),
        bucket = GetPlayerRoutingBucket(src),
        ping = GetPlayerPing(src),
        mode = modeOf(src),
    }
end

local function evidence(reporter, target, reporterAccount, targetAccount)
    local chat = DB.query(
        [[
        SELECT account_id AS accountId, name, label, kind, message, UNIX_TIMESTAMP(created_at) * 1000 AS at
        FROM mp_chat_logs
        WHERE account_id IN (?, ?) AND created_at > NOW() - INTERVAL ? MINUTE
        ORDER BY id DESC LIMIT ?
    ]],
        { reporterAccount, targetAccount, cfg.EvidenceChatMinutes, cfg.EvidenceChatLines }
    ) or {}
    local a, b = snapshot(reporter), target and snapshot(target) or nil
    local distance = nil
    if a and b then
        distance = math.floor(#(vector3(a.x, a.y, a.z) - vector3(b.x, b.y, b.z)) * 10) / 10
    end
    return { chat = chat, reporter = a, target = b, distance = distance }
end

local function staffOnline()
    local list = {}
    for _, player in ipairs(base:GetLoadedPlayers()) do
        if base:HasPermission(player.src, VIEW) then
            list[#list + 1] = player.src
        end
    end
    return list
end

local function openCount()
    return tonumber(DB.scalar("SELECT COUNT(*) FROM mp_reports WHERE status IN ('open', 'claimed')") or 0) or 0
end

local function broadcastCount()
    local count = openCount()
    for _, src in ipairs(staffOnline()) do
        TriggerClientEvent('mp_reports:count', src, count)
    end
end

local function alertStaff(text, exclude)
    for _, src in ipairs(staffOnline()) do
        if src ~= exclude then
            TriggerClientEvent('mp_reports:alert', src, text)
        end
    end
end

local function shape(row)
    if not row then
        return nil
    end
    row.reporterSrc = base:GetSource(row.reporter_account)
    row.targetSrc = base:GetSource(row.target_account)
    row.categoryLabel = categories[row.category] and categories[row.category].label or row.category
    return row
end

local LIST_COLUMNS = [[
    id, created_at, reporter_account, reporter_name, target_account, target_name, category, message, status,
    claimed_by, claimed_name, claimed_at, closed_by, closed_name, closed_at, note
]]

local function list(actor, filter)
    if not base:HasPermission(actor, VIEW) then
        return false, 'forbidden'
    end
    local where, params = '', {}
    if filter == 'open' then
        where = "WHERE status IN ('open', 'claimed')"
    elseif filter == 'mine' then
        where = "WHERE status = 'claimed' AND claimed_by = ?"
        params[1] = base:GetAccountId(actor) or 0
    elseif filter == 'closed' then
        where = "WHERE status IN ('resolved', 'rejected')"
    end
    local rows =
        DB.query(('SELECT %s FROM mp_reports %s ORDER BY id DESC LIMIT 100'):format(LIST_COLUMNS, where), params)
    if not rows then
        return false, 'database unavailable'
    end
    for _, row in ipairs(rows) do
        shape(row)
    end
    return true, { reports = rows, open = openCount() }
end

local function get(actor, id)
    if not base:HasPermission(actor, VIEW) then
        return false, 'forbidden'
    end
    local row = DB.single(('SELECT %s, evidence FROM mp_reports WHERE id = ?'):format(LIST_COLUMNS), { id })
    if row == nil then
        return false, 'database unavailable'
    end
    if not row then
        return false, 'report not found'
    end
    local ok, decoded = pcall(json.decode, row.evidence or 'null')
    row.evidence = ok and decoded or nil
    row.targetHistory = row.target_account
            and DB.query(
                [[
        SELECT id, created_at, category, status, reporter_name FROM mp_reports
        WHERE target_account = ? AND id <> ? ORDER BY id DESC LIMIT 10
    ]],
                { row.target_account, id }
            )
        or {}
    return true, shape(row)
end

local function notifyReporter(row, text, kind)
    local src = base:GetSource(row.reporter_account)
    if src then
        MP.reply(src, text, kind)
    end
end

local function act(actor, id, action, note)
    if not base:HasPermission(actor, HANDLE) then
        return false, 'forbidden'
    end
    local accountId = base:GetAccountId(actor)
    local actorInfo = base:GetActor(actor)
    local actorName = actorInfo and actorInfo.name or playerName(actor)
    local row = DB.single(
        'SELECT id, status, claimed_by, reporter_account, target_account, category FROM mp_reports WHERE id = ?',
        { id }
    )
    if row == nil then
        return false, 'database unavailable'
    end
    if not row then
        return false, 'report not found'
    end
    local selfReport = actor ~= 0
        and accountId
        and row.target_account == accountId
        and not base:HasPermission(actor, 'report.override')
    if action ~= 'claim' and selfReport then
        return false, 'cannot handle a report about yourself'
    end
    if action == 'claim' then
        if selfReport then
            return false, 'cannot claim a report about yourself'
        end
        local changed = DB.update(
            [[
            UPDATE mp_reports SET status = 'claimed', claimed_by = ?, claimed_name = ?, claimed_at = NOW(3)
            WHERE id = ? AND status = 'open'
        ]],
            { accountId, actorName, id }
        )
        if not changed or changed == 0 then
            return false, 'report is no longer open'
        end
        notifyReporter(row, ('Staff is now looking at your report #%d.'):format(id), 'info')
    elseif action == 'release' then
        local changed = DB.update(
            [[
            UPDATE mp_reports SET status = 'open', claimed_by = NULL, claimed_name = NULL, claimed_at = NULL
            WHERE id = ? AND status = 'claimed' AND claimed_by = ?
        ]],
            { id, accountId }
        )
        if not changed or changed == 0 then
            return false, 'you do not hold this report'
        end
    else
        if not note or utf8.len(note) < 3 then
            return false, 'a note of at least 3 characters is required'
        end
        if
            row.status == 'claimed'
            and row.claimed_by ~= accountId
            and not base:HasPermission(actor, 'report.override')
        then
            return false, 'another staff member holds this report'
        end
        local status = action == 'resolve' and 'resolved' or 'rejected'
        local changed = DB.update(
            [[
            UPDATE mp_reports SET status = ?, closed_by = ?, closed_name = ?, closed_at = NOW(3), note = ?,
                claimed_by = COALESCE(claimed_by, ?), claimed_name = COALESCE(claimed_name, ?), claimed_at = COALESCE(claimed_at, NOW(3))
            WHERE id = ? AND status IN ('open', 'claimed')
        ]],
            { status, accountId, actorName, note, accountId, actorName, id }
        )
        if not changed or changed == 0 then
            return false, 'report is already closed'
        end
        if status == 'resolved' then
            notifyReporter(row, ('Your report #%d was reviewed and action was taken. Thank you.'):format(id), 'success')
        else
            notifyReporter(row, ('Your report #%d was reviewed and closed: %s'):format(id, note), 'info')
        end
    end
    base:Audit(actor, 'report.' .. action, row.target_account, { report = id, note = note })
    broadcastCount()
    return true
end

local function performance(actor)
    if not base:HasPermission(actor, VIEW) then
        return false, 'forbidden'
    end
    local rows = DB.query([[
        SELECT closed_by AS accountId, MAX(closed_name) AS name, COUNT(*) AS handled,
            SUM(status = 'resolved') AS resolved, SUM(status = 'rejected') AS rejected,
            AVG(TIMESTAMPDIFF(SECOND, created_at, COALESCE(claimed_at, closed_at))) AS response,
            MAX(closed_at) AS lastAt
        FROM mp_reports
        WHERE closed_by IS NOT NULL AND closed_at > NOW() - INTERVAL 30 DAY
        GROUP BY closed_by ORDER BY handled DESC LIMIT 25
    ]])
    if not rows then
        return false, 'database unavailable'
    end
    return true, rows
end

MP.callback.register('mp_reports:setup', { rate = { 3, 1 } }, function(src)
    local players = {}
    for _, player in ipairs(base:GetLoadedPlayers()) do
        players[#players + 1] = {
            src = player.src,
            name = playerName(player.src),
            label = labelOf(player.src),
            you = player.src == src or nil,
        }
    end
    table.sort(players, function(a, b)
        return a.src < b.src
    end)
    local now, self = os.time(), base:GetAccountId(src)
    for accountId, entry in pairs(recent) do
        if now - entry.leftAt > cfg.RecentMinutes * 60 then
            recent[accountId] = nil
        elseif accountId ~= self and not base:GetSource(accountId) then
            players[#players + 1] = {
                account = accountId,
                name = entry.name,
                label = entry.label,
                left = math.max(1, (now - entry.leftAt) // 60),
            }
        end
    end
    local wait = (lastReport[src] or 0) + cfg.CooldownSeconds - os.time()
    return true,
        {
            players = players,
            categories = cfg.Categories,
            cooldown = math.max(0, wait),
            messageMin = cfg.MessageMin,
            messageMax = cfg.MessageMax,
        }
end)

MP.callback.register('mp_reports:submit', {
    rate = { 2, 0.2 },
    schema = {
        S.object({
            target = S.optional(S.int(1, 65535)),
            account = S.optional(S.int(1, 2147483647)),
            targetText = S.optional(S.string(1, 64, { sanitize = true })),
            category = S.enum(categoryKeys),
            message = S.string(1, cfg.MessageMax * 4, { sanitize = true }),
        }),
    },
}, function(src, data)
    if not migrated then
        return false, 'reports are not ready yet'
    end
    local message = util.sanitizeText(data.message, cfg.MessageMax)
    if not message or utf8.len(message) < cfg.MessageMin then
        return false, ('describe what happened (at least %d characters)'):format(cfg.MessageMin)
    end
    local now = os.time()
    if lastReport[src] and now - lastReport[src] < cfg.CooldownSeconds then
        return false, ('wait %ds before sending another report'):format(cfg.CooldownSeconds - (now - lastReport[src]))
    end
    local reporterAccount = base:GetAccountId(src)
    if not reporterAccount then
        return false, 'player data is not ready'
    end
    local target, targetAccount, targetName = data.target, nil, nil
    if target then
        if not GetPlayerName(target) or not base:IsLoaded(target) then
            return false, 'that player is not online'
        end
        targetAccount, targetName = base:GetAccountId(target), playerName(target)
    elseif data.account then
        local entry = recent[data.account]
        if not entry or os.time() - entry.leftAt > cfg.RecentMinutes * 60 then
            return false, 'that player left too long ago'
        end
        targetAccount, targetName = data.account, entry.name
        target = base:GetSource(targetAccount)
    else
        local text = data.targetText and util.trim(util.sanitizeText(data.targetText, 64) or '') or ''
        if text ~= '' then
            local resolved = base:ResolveTarget(text)
            local online = resolved and base:GetSource(resolved)
            if online then
                target, targetAccount, targetName = online, resolved, playerName(online)
            else
                targetName = text
            end
        end
        targetName = targetName or 'Not specified'
    end
    if (data.target or data.account) and not targetAccount then
        return false, 'player data is not ready'
    end

    local openOwn = tonumber(
        DB.scalar(
            "SELECT COUNT(*) FROM mp_reports WHERE reporter_account = ? AND status IN ('open', 'claimed')",
            { reporterAccount }
        ) or 0
    ) or 0
    if openOwn >= cfg.MaxOpenPerPlayer then
        return false, 'you already have open reports, wait for staff to review them'
    end
    local duplicate = targetAccount
        and DB.scalar(
            "SELECT id FROM mp_reports WHERE reporter_account = ? AND target_account = ? AND status IN ('open', 'claimed') LIMIT 1",
            { reporterAccount, targetAccount }
        )
    if duplicate then
        return false, ('you already reported this player (#%d)'):format(duplicate)
    end

    lastReport[src] = now
    local reporterName = playerName(src)
    local id = DB.insert(
        [[
        INSERT INTO mp_reports (reporter_account, reporter_name, target_account, target_name, category, message, evidence)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    ]],
        {
            reporterAccount,
            reporterName,
            targetAccount,
            targetName,
            data.category,
            message,
            json.encode(evidence(src, target, reporterAccount, targetAccount)),
        }
    )
    if not id then
        lastReport[src] = nil
        return false, 'report could not be saved'
    end
    base:Audit(src, 'report.create', targetAccount, { report = id, category = data.category, message = message })
    alertStaff(
        ('New report #%d: %s reported %s (%s)'):format(id, reporterName, targetName, categories[data.category].label),
        src
    )
    broadcastCount()
    return true, { id = id }
end)

MP.callback.register('mp_reports:list', {
    permission = VIEW,
    rate = { 5, 1 },
    schema = { S.object({ filter = S.enum({ 'open', 'mine', 'closed', 'all' }) }) },
}, function(src, data)
    return list(src, data.filter)
end)

MP.callback.register('mp_reports:get', {
    permission = VIEW,
    rate = { 6, 1 },
    schema = { S.object({ id = S.int(1, 2147483647) }) },
}, function(src, data)
    return get(src, data.id)
end)

MP.callback.register('mp_reports:act', {
    permission = HANDLE,
    rate = { 6, 1 },
    schema = {
        S.object({
            id = S.int(1, 2147483647),
            action = S.enum({ 'claim', 'release', 'resolve', 'reject' }),
            note = S.optional(S.string(1, cfg.NoteMax, { sanitize = true })),
        }),
    },
}, function(src, data)
    return act(src, data.id, data.action, data.note)
end)

MP.callback.register('mp_reports:performance', { permission = VIEW, rate = { 3, 1 } }, function(src)
    return performance(src)
end)

MP.callback.register('mp_reports:count', { permission = VIEW, rate = { 3, 1 } }, function()
    return true, openCount()
end)

exports('List', list)
exports('Get', get)
exports('Act', act)
exports('Performance', performance)
exports('OpenCount', function()
    return migrated and openCount() or 0
end)

AddEventHandler('mp:playerLoaded', function(src)
    if migrated and base:HasPermission(src, VIEW) then
        TriggerClientEvent('mp_reports:count', src, openCount())
    end
end)

AddEventHandler('mp:playerLoaded', function(src, accountId)
    known[src] = { account = accountId, name = playerName(src), label = labelOf(src) }
    if accountId then
        recent[accountId] = nil
    end
end)

AddEventHandler('mp:playerUnloaded', function(src)
    lastReport[src] = nil
    local entry = known[src]
    known[src] = nil
    if entry and entry.account then
        recent[entry.account] = { name = entry.name, label = entry.label, leftAt = os.time() }
    end
end)

CreateThread(function()
    if not MP.awaitBase() then
        return
    end
    local ok, err = base:SchemaReady()
    if not ok then
        print(('^1[mp_reports] database not ready: %s^7'):format(tostring(err)))
        return
    end
    migrated = true
    for _, player in ipairs(base:GetLoadedPlayers()) do
        known[player.src] = { account = player.accountId, name = playerName(player.src), label = labelOf(player.src) }
    end
end)
