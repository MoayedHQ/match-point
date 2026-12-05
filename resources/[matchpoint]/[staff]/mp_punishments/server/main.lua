local cfg = MPServerConfig.Punishments
local coreConfig = MPConfig.Core
local base = exports.mp_base
local util = MP.util
local MATCH = util.setOf(cfg.BanMatchIdentifiers)
local SYSTEM = -1

local actorUsage = {}

local function cleanReason(reason)
    local text = util.sanitizeText(reason or '', cfg.ReasonMaxLength)
    if not text or utf8.len(text) < cfg.ReasonMinLength then
        return nil, ('reason must be at least %d characters'):format(cfg.ReasonMinLength)
    end
    return text
end

local function consumeActorLimit(actorSrc, kind)
    if actorSrc == 0 then
        return true
    end
    local limit = cfg.ActorLimits[kind]
    if not limit then
        return true
    end
    if base:GetRankLevel(actorSrc) >= (cfg.ActorLimits.exemptLevel or 100) then
        return true
    end
    local key = (base:GetAccountId(actorSrc) or actorSrc) .. ':' .. kind
    local now = os.time()
    local usage = actorUsage[key] or {}
    local kept = {}
    for _, t in ipairs(usage) do
        if now - t < cfg.ActorLimits.window then
            kept[#kept + 1] = t
        end
    end
    if #kept >= limit then
        actorUsage[key] = kept
        return false
    end
    kept[#kept + 1] = now
    actorUsage[key] = kept
    return true
end

local function maxDurationFor(actorSrc, kind)
    local limit = base:GetRankLimit(actorSrc, kind)
    if limit == nil then
        return false, true
    end
    return limit, false
end

local UNACKNOWLEDGED = '{"acknowledged":false}'
local ACKNOWLEDGED = '{"acknowledged":true}'

local function escapeHtml(text)
    return (
        tostring(text):gsub(
            '[&<>"\']',
            { ['&'] = '&amp;', ['<'] = '&lt;', ['>'] = '&gt;', ['"'] = '&quot;', ["'"] = '&#39;' }
        )
    )
end

local function humanize(seconds)
    local parts = {}
    local left = math.max(60, math.floor(tonumber(seconds) or 0))
    for _, unit in ipairs({ { 'week', 604800 }, { 'day', 86400 }, { 'hour', 3600 }, { 'minute', 60 } }) do
        local amount = left // unit[2]
        left = left % unit[2]
        if amount > 0 and #parts < 2 then
            parts[#parts + 1] = ('%d %s%s'):format(amount, unit[1], amount == 1 and '' or 's')
        end
    end
    return table.concat(parts, ', ')
end

local function banDropMessage(ban)
    if ban.expires_at == nil then
        return ('[%s] (%s) You have been permanently banned from this server for "%s".'):format(
            coreConfig.ServerName,
            ban.actor_name,
            ban.reason
        )
    end
    return ('[%s] (%s) You have been banned from this server for "%s". Your ban will expire in: %s.'):format(
        coreConfig.ServerName,
        ban.actor_name,
        ban.reason,
        humanize(ban.remaining)
    )
end

local function banRejectCard(ban)
    local permanent = ban.expires_at == nil
    local lines = {}
    if not permanent then
        lines[1] = ('<strong>Your ban will expire in:</strong> %s'):format(humanize(ban.remaining))
    end
    lines[#lines + 1] = ('<strong>Ban Date:</strong> %s'):format(
        os.date('%d %B %Y, %H:%M', tonumber(ban.created_ts) or os.time())
    )
    lines[#lines + 1] = ('<strong>Ban Reason:</strong> %s'):format(escapeHtml(ban.reason))
    lines[#lines + 1] = ('<strong>Banned by:</strong> %s'):format(escapeHtml(ban.actor_name))
    lines[#lines + 1] = ('<strong>Ban ID:</strong> <code style="letter-spacing: 2px; background-color: #ff7f5059; padding: 2px 4px; border-radius: 6px;">B%d</code>'):format(
        ban.id
    )
    return ('<div style="background-color: rgba(30, 30, 30, 0.5); padding: 20px; border: solid 1.5px #80282B; border-radius: 8px; margin-top: 25px; position: relative;"><h2>%s</h2><br><p style="font-size: 1.25rem; padding: 0px">%s</p></div>'):format(
        permanent and 'You have been permanently banned from this server.'
            or 'You have been temporarily banned from this server.',
        table.concat(lines, '<br>')
    )
end

local function activeBan(accountIds)
    if #accountIds == 0 then
        return false
    end
    return DB.single(
        ([[
        SELECT id, account_id, reason, actor_name, created_at, expires_at, UNIX_TIMESTAMP(created_at) AS created_ts,
               TIMESTAMPDIFF(SECOND, NOW(), expires_at) AS remaining
        FROM mp_punishments
        WHERE type = 'ban' AND revoked_at IS NULL
          AND (expires_at IS NULL OR expires_at > NOW())
          AND account_id IN (%s)
        ORDER BY (expires_at IS NULL) DESC, expires_at DESC
        LIMIT 1
    ]]):format(DB.placeholders(#accountIds)),
        accountIds
    )
end

local function linkedAccounts(identifiers, accountId)
    local ids = {}
    for _, identifier in ipairs(identifiers or {}) do
        local kind = identifier:match('^(%w+):')
        if kind and MATCH[kind] then
            ids[#ids + 1] = identifier
        end
    end
    local accounts, seen = {}, {}
    if accountId then
        accounts[1] = accountId
        seen[accountId] = true
    end
    if #ids > 0 then
        local rows = DB.query(
            ('SELECT DISTINCT account_id FROM mp_account_identifiers WHERE identifier IN (%s)'):format(
                DB.placeholders(#ids)
            ),
            ids
        )
        if not rows then
            return nil
        end
        for _, row in ipairs(rows) do
            if not seen[row.account_id] then
                seen[row.account_id] = true
                accounts[#accounts + 1] = row.account_id
            end
        end
    end
    return accounts
end

local function connectGuard(ctx)
    local accounts = linkedAccounts(ctx.identifiers, ctx.accountId)
    if not accounts then
        return false, 'Unable to verify your ban status right now. Please try again shortly.'
    end
    local ban = activeBan(accounts)
    if ban == nil then
        return false, 'Unable to verify your ban status right now. Please try again shortly.'
    end
    if not ban then
        return true
    end
    if ban.account_id ~= ctx.accountId then
        base:Audit(SYSTEM, 'punish.ban_evasion_blocked', ban.account_id, {
            banId = ban.id,
            connectingAccount = ctx.accountId,
            license = ctx.license,
            name = ctx.name,
        })
    end
    return false, banRejectCard(ban)
end

local function insertPunishment(kind, accountId, reason, actorSrc, durationSeconds, metadata)
    local actor = base:GetActor(actorSrc)
    local actorId, actorName = actor.accountId, actor.name
    return DB.insert(
        [[
        INSERT INTO mp_punishments (type, account_id, reason, actor_account_id, actor_name, duration_seconds, expires_at, metadata)
        VALUES (?, ?, ?, ?, ?, ?, IF(? IS NULL, NULL, DATE_ADD(NOW(), INTERVAL ? SECOND)), ?)
    ]],
        {
            kind,
            accountId,
            reason,
            actorId,
            actorName,
            durationSeconds,
            durationSeconds,
            durationSeconds,
            metadata and json.encode(metadata) or nil,
        }
    )
end

local function authorize(actorSrc, permission, accountId)
    if not base:HasPermission(actorSrc, permission) then
        return false, 'forbidden'
    end
    if math.type(accountId) ~= 'integer' then
        return false, 'invalid account'
    end
    return base:CanTargetAccount(actorSrc, accountId)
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

local function banUnlocked(actorSrc, accountId, durationSeconds, reason)
    if
        durationSeconds ~= nil
        and (math.type(durationSeconds) ~= 'integer' or durationSeconds <= 0 or durationSeconds > MP.time.MAX_SECONDS)
    then
        return false, 'invalid duration'
    end
    if actorSrc ~= 0 and base:GetAccountId(actorSrc) == accountId then
        return false, 'you cannot ban yourself'
    end
    local permission = durationSeconds == nil and 'player.ban.permanent' or 'player.ban'
    local allowed, why = authorize(actorSrc, permission, accountId)
    if not allowed then
        return false, why
    end
    local text, err = cleanReason(reason)
    if not text then
        return false, err
    end

    local limit, unlimited = maxDurationFor(actorSrc, 'ban')
    if not unlimited and (durationSeconds == nil or durationSeconds > limit) then
        return false, ('your rank can ban for at most %s'):format(MP.time.formatDuration(limit))
    end

    local existing = activeBan({ accountId })
    if existing == nil then
        return false, 'database unavailable'
    end
    if existing then
        return false, ('player is already banned (#%d)'):format(existing.id)
    end
    if not consumeActorLimit(actorSrc, 'bans') then
        return false, 'ban limit reached, try again later'
    end

    local id = insertPunishment('ban', accountId, text, actorSrc, durationSeconds)
    if not id then
        return false, 'database unavailable'
    end
    base:Audit(actorSrc, 'punish.ban', accountId, { punishmentId = id, duration = durationSeconds, reason = text })

    local src = base:GetSource(accountId)
    if src then
        local row = activeBan({ accountId })
        DropPlayer(src, row and banDropMessage(row) or 'You have been banned.')
    end
    return true, id
end

local function ban(actorSrc, accountId, durationSeconds, reason)
    return withAccountLock(accountId, banUnlocked, actorSrc, accountId, durationSeconds, reason)
end

local warnings = {}
local walked = {}

local function displayWarning(src)
    local queue = warnings[src]
    local entry = queue and queue[1]
    if not entry then
        warnings[src] = nil
        return
    end
    entry.shownAt = GetGameTimer()
    TriggerClientEvent('mp_punishments:warning', src, {
        id = entry.id,
        reason = entry.reason,
        author = entry.author,
        isNew = entry.isNew,
        seconds = cfg.WarnHoldSeconds,
    })
end

local function queueWarning(src, entry)
    local queue = warnings[src] or {}
    warnings[src] = queue
    for _, existing in ipairs(queue) do
        if existing.id == entry.id then
            return
        end
    end
    queue[#queue + 1] = entry
    if #queue == 1 then
        displayWarning(src)
    end
end

local function nextWarning(src, queue)
    SetTimeout(1000, function()
        if warnings[src] == queue and (not queue[1] or not queue[1].shownAt) then
            displayWarning(src)
        end
    end)
end

local function warn(actorSrc, accountId, reason)
    local allowed, why = authorize(actorSrc, 'player.warn', accountId)
    if not allowed then
        return false, why
    end
    local text, err = cleanReason(reason)
    if not text then
        return false, err
    end
    if not consumeActorLimit(actorSrc, 'warns') then
        return false, 'warn limit reached, try again later'
    end
    local id = insertPunishment('warn', accountId, text, actorSrc, nil, { acknowledged = false })
    if not id then
        return false, 'database unavailable'
    end
    base:Audit(actorSrc, 'punish.warn', accountId, { punishmentId = id, reason = text })
    local src = base:GetSource(accountId)
    if src then
        queueWarning(src, { id = id, reason = text, author = base:GetActor(actorSrc).name, isNew = true })
    end
    return true, id
end

local function kick(actorSrc, accountId, reason)
    local allowed, why = authorize(actorSrc, 'player.kick', accountId)
    if not allowed then
        return false, why
    end
    local text, err = cleanReason(reason)
    if not text then
        return false, err
    end
    local src = base:GetSource(accountId)
    if not src then
        return false, 'player is not online'
    end
    if not consumeActorLimit(actorSrc, 'kicks') then
        return false, 'kick limit reached, try again later'
    end
    local id = insertPunishment('kick', accountId, text, actorSrc, nil)
    if not id then
        return false, 'database unavailable'
    end
    base:Audit(actorSrc, 'punish.kick', accountId, { punishmentId = id, reason = text })
    DropPlayer(src, ('[%s] You have been kicked: %s'):format(coreConfig.ServerName, text))
    return true, id
end

local function getPunishment(id)
    return DB.single(
        'SELECT id, type, account_id, revoked_at, completed_at, expires_at FROM mp_punishments WHERE id = ?',
        { id }
    )
end

local REVOKE_PERMISSION = { ban = 'player.unban', jail = 'player.jail', warn = 'player.warn', mute = 'player.mute' }

local function revoke(actorSrc, punishmentId, reason)
    if math.type(punishmentId) ~= 'integer' then
        return false, 'invalid punishment id'
    end
    local text, err = cleanReason(reason)
    if not text then
        return false, err
    end
    local record = getPunishment(punishmentId)
    if record == nil then
        return false, 'database unavailable'
    end
    if not record then
        return false, 'punishment not found'
    end
    local permission = REVOKE_PERMISSION[record.type]
    if not permission then
        return false, 'this punishment type cannot be revoked'
    end
    if not base:HasPermission(actorSrc, permission) then
        return false, 'forbidden'
    end
    if record.revoked_at then
        return false, 'punishment already revoked'
    end
    local allowed, why = base:CanTargetAccount(actorSrc, record.account_id)
    if not allowed then
        return false, why
    end

    local actor = base:GetActor(actorSrc)
    local actorId, actorName = actor.accountId, actor.name
    local changed = DB.update(
        [[
        UPDATE mp_punishments
        SET revoked_at = NOW(), revoked_by_account_id = ?, revoked_by_name = ?, revoke_reason = ?
        WHERE id = ? AND revoked_at IS NULL
    ]],
        { actorId, actorName, text, punishmentId }
    )
    if changed == nil then
        return false, 'database unavailable'
    end
    if changed == 0 then
        return false, 'punishment already revoked'
    end
    base:Audit(
        actorSrc,
        'punish.revoke',
        record.account_id,
        { punishmentId = punishmentId, type = record.type, reason = text }
    )
    TriggerEvent('mp_punishments:revoked', punishmentId, record.type, record.account_id, actorSrc)
    return true
end

local function activeMute(accountId)
    if math.type(accountId) ~= 'integer' then
        return false
    end
    local row = DB.single(
        [[
        SELECT id, reason, TIMESTAMPDIFF(SECOND, NOW(), expires_at) AS remaining
        FROM mp_punishments
        WHERE account_id = ? AND type = 'mute' AND revoked_at IS NULL AND completed_at IS NULL
          AND (expires_at IS NULL OR expires_at > NOW())
        ORDER BY id DESC LIMIT 1
    ]],
        { accountId }
    )
    if row == nil then
        return nil
    end
    if not row then
        return false
    end
    return { id = row.id, reason = row.reason, remaining = math.max(1, tonumber(row.remaining) or 1) }
end

local function muteUnlocked(actorSrc, accountId, durationSeconds, reason)
    if math.type(durationSeconds) ~= 'integer' or durationSeconds <= 0 or durationSeconds > cfg.MuteMaxSeconds then
        return false,
            ('mute duration must be between 1 minute and %s'):format(MP.time.formatDuration(cfg.MuteMaxSeconds))
    end
    if actorSrc ~= 0 and base:GetAccountId(actorSrc) == accountId then
        return false, 'you cannot mute yourself'
    end
    local allowed, why = authorize(actorSrc, 'player.mute', accountId)
    if not allowed then
        return false, why
    end
    local text, err = cleanReason(reason)
    if not text then
        return false, err
    end
    local existing = activeMute(accountId)
    if existing == nil then
        return false, 'database unavailable'
    end
    if existing then
        return false, ('player is already muted (#%d)'):format(existing.id)
    end
    if not consumeActorLimit(actorSrc, 'mutes') then
        return false, 'mute limit reached, try again later'
    end
    local id = insertPunishment('mute', accountId, text, actorSrc, durationSeconds)
    if not id then
        return false, 'database unavailable'
    end
    base:Audit(actorSrc, 'punish.mute', accountId, { punishmentId = id, duration = durationSeconds, reason = text })
    TriggerEvent('mp_punishments:muted', accountId, id, durationSeconds)
    local src = base:GetSource(accountId)
    if src then
        MP.reply(src, ('You are muted for %s: %s'):format(MP.time.formatDuration(durationSeconds), text), 'error')
    end
    return true, id
end

local function mute(actorSrc, accountId, durationSeconds, reason)
    return withAccountLock(accountId, muteUnlocked, actorSrc, accountId, durationSeconds, reason)
end

local function unmute(actorSrc, accountId, reason)
    local current = activeMute(accountId)
    if current == nil then
        return false, 'database unavailable'
    end
    if not current then
        return false, 'player is not muted'
    end
    local ok, err = revoke(actorSrc, current.id, reason)
    if not ok then
        return false, err
    end
    local src = base:GetSource(accountId)
    if src then
        MP.reply(src, 'You are no longer muted.', 'success')
    end
    return true, current.id
end

local function createRecord(actorSrc, kind, accountId, reason, durationSeconds, metadata)
    if kind ~= 'jail' then
        return false, 'unsupported record type'
    end
    local text, err = cleanReason(reason)
    if not text then
        return false, err
    end
    local id = insertPunishment(kind, accountId, text, actorSrc, durationSeconds, metadata)
    if not id then
        return false, 'database unavailable'
    end
    return id, text
end

local function complete(punishmentId)
    return DB.update(
        'UPDATE mp_punishments SET completed_at = NOW() WHERE id = ? AND completed_at IS NULL',
        { punishmentId }
    ) ~= nil
end

local function history(accountId, limit)
    return DB.query(
        [[
        SELECT id, type, reason, actor_name, created_at, duration_seconds, expires_at, completed_at,
               revoked_at, revoked_by_name, revoke_reason,
               (revoked_at IS NULL AND completed_at IS NULL AND (expires_at IS NULL OR expires_at > NOW())) AS active
        FROM mp_punishments
        WHERE account_id = ?
        ORDER BY id DESC
        LIMIT ?
    ]],
        { accountId, math.min(limit or 50, 200) }
    )
end

MP.net.on(
    'mp_punishments:acknowledge',
    { rate = { 3, 0.2 }, schema = { MP.schema.int(1, 4294967295) } },
    function(src, id)
        local queue = warnings[src]
        local entry = queue and queue[1]
        if not entry or entry.id ~= id or not entry.shownAt then
            return
        end
        if GetGameTimer() - entry.shownAt < (cfg.WarnHoldSeconds - 1) * 1000 then
            return displayWarning(src)
        end
        table.remove(queue, 1)
        DB.update(
            "UPDATE mp_punishments SET metadata = ? WHERE id = ? AND account_id = ? AND type = 'warn'",
            { ACKNOWLEDGED, id, base:GetAccountId(src) }
        )
        nextWarning(src, queue)
    end
)

MP.net.on('mp_punishments:walking', { requireLoaded = false, rate = { 3, 0.1 } }, function(src)
    if walked[src] or not base:IsLoaded(src) then
        return
    end
    walked[src] = true
    local accountId = base:GetAccountId(src)
    local rows = DB.query(
        [[
        SELECT id, reason, actor_name FROM mp_punishments
        WHERE account_id = ? AND type = 'warn' AND revoked_at IS NULL AND metadata = ? ORDER BY id LIMIT 10
    ]],
        { accountId, UNACKNOWLEDGED }
    ) or {}
    if base:GetAccountId(src) ~= accountId then
        return
    end
    for _, row in ipairs(rows) do
        queueWarning(src, { id = row.id, reason = row.reason, author = row.actor_name, isNew = false })
    end
end)

AddEventHandler('mp_punishments:revoked', function(id, kind, accountId)
    local src = kind == 'warn' and base:GetSource(accountId)
    local queue = src and warnings[src]
    for i, entry in ipairs(queue or {}) do
        if entry.id == id then
            table.remove(queue, i)
            if i == 1 then
                TriggerClientEvent('mp_punishments:clear', src, id)
                nextWarning(src, queue)
            end
            return
        end
    end
end)

AddEventHandler('mp:playerUnloaded', function(src)
    warnings[src] = nil
    walked[src] = nil
end)

exports('Ban', ban)
exports('Warn', warn)
exports('Kick', kick)
exports('Revoke', revoke)
exports('Mute', mute)
exports('Unmute', unmute)
exports('GetActiveMute', activeMute)
exports('CreateRecord', createRecord)
exports('Complete', complete)
exports('GetHistory', history)
exports('GetActiveBan', function(accountId)
    return activeBan({ accountId })
end)
exports('ConsumeActorLimit', consumeActorLimit)
exports('GetMaxDuration', function(actorSrc, kind)
    return maxDurationFor(actorSrc, kind == 'jail' and 'jail' or 'ban')
end)

local function joinReason(args, from)
    return table.concat(args, ' ', from)
end

MP.registerCommand('ban', 'player.ban', function(src, args)
    local accountId, err = base:ResolveTarget(args[1])
    if not accountId then
        return MP.reply(src, 'Usage: ban <target> <duration|perm> <reason> (' .. tostring(err) .. ')', 'error')
    end
    local ok, duration = MP.time.parseDuration(args[2])
    if not ok then
        return MP.reply(src, 'Invalid duration. Examples: 30m, 12h, 7d, perm', 'error')
    end
    local success, result = ban(src, accountId, duration, joinReason(args, 3))
    if not success then
        return MP.reply(src, 'Ban failed: ' .. tostring(result), 'error')
    end
    MP.reply(
        src,
        ('Ban #%d created for #%d (%s).'):format(result, accountId, MP.time.formatDuration(duration)),
        'success'
    )
end)

MP.registerCommand('unban', 'player.unban', function(src, args)
    local id = args[1] and math.tointeger(tonumber((args[1]:gsub('^#', ''))))
    if not id then
        return MP.reply(src, 'Usage: unban <punishment id> <reason>', 'error')
    end
    local success, err = revoke(src, id, joinReason(args, 2))
    if not success then
        return MP.reply(src, 'Revoke failed: ' .. tostring(err), 'error')
    end
    MP.reply(src, ('Punishment #%d revoked.'):format(id), 'success')
end)

MP.registerCommand('warn', 'player.warn', function(src, args)
    local accountId, err = base:ResolveTarget(args[1])
    if not accountId then
        return MP.reply(src, 'Usage: warn <target> <reason> (' .. tostring(err) .. ')', 'error')
    end
    local success, result = warn(src, accountId, joinReason(args, 2))
    if not success then
        return MP.reply(src, 'Warn failed: ' .. tostring(result), 'error')
    end
    MP.reply(src, ('Warning #%d issued to #%d.'):format(result, accountId), 'success')
end)

MP.registerCommand('mute', 'player.mute', function(src, args)
    local accountId, err = base:ResolveTarget(args[1])
    if not accountId then
        return MP.reply(src, 'Usage: mute <target> <duration> <reason> (' .. tostring(err) .. ')', 'error')
    end
    local ok, duration = MP.time.parseDuration(args[2])
    if not ok or not duration then
        return MP.reply(src, 'Invalid duration. Examples: 10m, 1h, 1d', 'error')
    end
    local success, result = mute(src, accountId, duration, joinReason(args, 3))
    if not success then
        return MP.reply(src, 'Mute failed: ' .. tostring(result), 'error')
    end
    MP.reply(
        src,
        ('Mute #%d created for #%d (%s).'):format(result, accountId, MP.time.formatDuration(duration)),
        'success'
    )
end)

MP.registerCommand('unmute', 'player.mute', function(src, args)
    local accountId, err = base:ResolveTarget(args[1])
    if not accountId then
        return MP.reply(src, 'Usage: unmute <target> <reason> (' .. tostring(err) .. ')', 'error')
    end
    local success, result = unmute(src, accountId, joinReason(args, 2))
    if not success then
        return MP.reply(src, 'Unmute failed: ' .. tostring(result), 'error')
    end
    MP.reply(src, ('Player #%d unmuted.'):format(accountId), 'success')
end)

MP.registerCommand('kick', 'player.kick', function(src, args)
    local accountId, err = base:ResolveTarget(args[1])
    if not accountId then
        return MP.reply(src, 'Usage: kick <target> <reason> (' .. tostring(err) .. ')', 'error')
    end
    local success, result = kick(src, accountId, joinReason(args, 2))
    if not success then
        return MP.reply(src, 'Kick failed: ' .. tostring(result), 'error')
    end
    MP.reply(src, ('Player #%d kicked.'):format(accountId), 'success')
end)

CreateThread(function()
    if not MP.awaitBase() then
        print('^1[mp_punishments] mp_base did not become ready^7')
        return
    end
    local ok, err = base:SchemaReady()
    if not ok then
        print(('^1[mp_punishments] database not ready, ban guard not registered: %s^7'):format(tostring(err)))
        return
    end
    base:RegisterConnectGuard('bans', connectGuard)
    print('^2[mp_punishments] ban guard registered^7')
end)
