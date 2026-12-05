Authority = {}

local pcfg = MPServerConfig.Permissions
local dcfg = MPServerConfig.Discord
local engine = PermissionEngine.build(pcfg)
local CONSOLE_PRIORITY = 1000000
local SYSTEM = -1
local ROLE_SYNC = pcfg.RankSource == 'discord'
local ACE_IDENTIFIER_TYPES = { license = true, license2 = true, fivem = true, discord = true, steam = true }
local SELF_TARGET = {}
for _, rank in ipairs(pcfg.SelfTargetRanks or {}) do
    SELF_TARGET[rank] = true
end

local timing = {
    ttl = dcfg.VerificationTTL,
    grace = dcfg.StaleGrace,
    refresh = dcfg.RefreshInterval,
    staffRefresh = math.max(5, dcfg.StaffRefreshInterval or dcfg.RefreshInterval),
    cooldown = dcfg.ManualRefreshCooldown,
}

Authority.CONSOLE_PRIORITY = CONSOLE_PRIORITY
Authority.engine = engine
Authority.timing = timing

local function now()
    return os.time()
end

local function holdsRank(perm)
    return perm.discordRank ~= nil and perm.discordRank ~= engine.defaultRank
end

local function refreshDelay(perm)
    return holdsRank(perm) and math.min(timing.staffRefresh, timing.refresh) or timing.refresh
end

local function aceRankForPlayer(src)
    if not pcfg.AceRanks.Enabled or src < 0 then
        return nil
    end
    for _, rank in ipairs(engine.ordered) do
        if rank.priority > 0 and IsPlayerAceAllowed(src, pcfg.AceRanks.Prefix .. rank.name) then
            return rank.name
        end
    end
    return nil
end

local function aceRankForIdentifiers(identifiers)
    if not pcfg.AceRanks.Enabled then
        return nil
    end
    for _, rank in ipairs(engine.ordered) do
        if rank.priority > 0 then
            for _, identifier in ipairs(identifiers) do
                local kind = identifier:match('^(%w+):')
                if
                    ACE_IDENTIFIER_TYPES[kind]
                    and IsPrincipalAceAllowed('identifier.' .. identifier, pcfg.AceRanks.Prefix .. rank.name)
                then
                    return rank.name
                end
            end
        end
    end
    return nil
end

local function discordIdOf(identifiers)
    for _, identifier in ipairs(identifiers or {}) do
        local id = identifier:match('^discord:(%d+)$')
        if id and PermissionEngine.isSnowflake(id) then
            return id
        end
    end
    return nil
end

local function grantedRank(accountId, aceRank)
    return engine:higher(aceRank, Ranks.assignedRank(accountId))
end

function Authority.attach(session)
    session.perm = {
        discordId = discordIdOf(session.identifiers),
        discordRank = nil,
        verifiedAt = nil,
        aceRank = grantedRank(session.accountId, aceRankForPlayer(session.src)),
        effective = engine.defaultRank,
        mode = 'unverified',
        nextAttempt = ROLE_SYNC and 0 or math.huge,
        failures = 0,
        failing = false,
        verifying = nil,
        lastManual = 0,
    }
    session.perm.effective = (engine:evaluate(session.perm, now(), timing))
end

function Authority.effective(session)
    if not session or not session.perm then
        return engine.defaultRank, 'unverified'
    end
    return engine:evaluate(session.perm, now(), timing)
end

function Authority.has(src, permission)
    if src == 0 then
        return true
    end
    local session = Players.get(src)
    if not session or session.state ~= 'loaded' or not session.perm then
        return false
    end
    return (engine:allows(session.perm, permission, now(), timing))
end

function Authority.check(src, permission)
    if src == 0 then
        return true
    end
    local session = Players.get(src)
    if not session or session.state ~= 'loaded' or not session.perm then
        return false, 'not_loaded'
    end
    return engine:allows(session.perm, permission, now(), timing)
end

function Authority.actorPriority(src)
    if src == 0 then
        return CONSOLE_PRIORITY
    end
    local session = Players.get(src)
    if not session or session.state ~= 'loaded' then
        return 0
    end
    return engine:priority((Authority.effective(session)))
end

function Authority.sessionProtection(session)
    return engine:protectionPriority(session.perm)
end

function Authority.accountProtection(accountId)
    local src = Players.sourceOf(accountId)
    local session = src and Players.get(src)
    if session and session.perm then
        local live = Authority.sessionProtection(session)
        if ROLE_SYNC and not session.perm.verifiedAt then
            local last = DB.scalar('SELECT rank_name FROM mp_role_state WHERE account_id = ?', { accountId })
            if last then
                live = math.max(live, engine:priority(last))
            end
        end
        return live
    end
    local stored = false
    if ROLE_SYNC then
        stored = DB.scalar('SELECT rank_name FROM mp_role_state WHERE account_id = ?', { accountId })
        if stored == nil then
            return nil
        end
    end
    local identifiers = DB.query('SELECT identifier FROM mp_account_identifiers WHERE account_id = ?', { accountId })
    if identifiers == nil then
        return nil
    end
    local list = {}
    for i, row in ipairs(identifiers) do
        list[i] = row.identifier
    end
    return math.max(
        engine:priority(stored or nil),
        engine:priority(grantedRank(accountId, aceRankForIdentifiers(list)))
    )
end

function Authority.canTargetAccount(actorSrc, targetAccountId)
    if actorSrc == 0 then
        return true
    end
    local actor = Players.get(actorSrc)
    if not actor or actor.state ~= 'loaded' then
        return false, 'actor not loaded'
    end
    if actor.accountId == targetAccountId then
        if SELF_TARGET[(Authority.effective(actor))] then
            return true
        end
        return false, 'cannot target yourself'
    end
    local targetPriority = Authority.accountProtection(targetAccountId)
    if targetPriority == nil then
        return false, 'cannot verify target rank right now'
    end
    if not engine:canTarget(Authority.actorPriority(actorSrc), targetPriority) then
        return false, 'target has equal or higher rank'
    end
    return true
end

function Authority.canTarget(actorSrc, targetSrc)
    local target = Players.get(targetSrc)
    if not target or target.state ~= 'loaded' then
        return false, 'target not loaded'
    end
    return Authority.canTargetAccount(actorSrc, target.accountId)
end

local function persist(session, rank, roles)
    MySQL.query(
        [[
        INSERT INTO mp_role_state (account_id, discord_id, rank_name, role_ids, verified_at)
        VALUES (?, ?, ?, ?, NOW())
        ON DUPLICATE KEY UPDATE discord_id = VALUES(discord_id), rank_name = VALUES(rank_name),
            role_ids = VALUES(role_ids), verified_at = VALUES(verified_at)
    ]],
        { session.accountId, session.perm.discordId, rank, json.encode(roles or {}) }
    )
end

function Authority.sync(session, reason)
    local perm = session.perm
    if not perm then
        return
    end
    perm.aceRank = grantedRank(session.accountId, aceRankForPlayer(session.src))
    local rank, mode = engine:evaluate(perm, now(), timing)
    perm.mode = mode
    if rank == perm.effective then
        return
    end
    local previous = perm.effective
    perm.effective = rank
    if not ROLE_SYNC then
        persist(session, rank)
    end
    Audit.log(
        SYSTEM,
        'permissions.changed',
        session.accountId,
        { from = previous, to = rank, mode = mode, reason = reason }
    )
    Players.pushSession(session)
    TriggerEvent('mp:playerRankChanged', session.src, session.accountId, rank, previous)
end

local CONFIRMED = { ok = true, not_member = true, not_linked = true }

local function apply(session, result, reason)
    local perm = session.perm
    local t = now()
    if CONFIRMED[result.status] then
        perm.discordRank = result.status == 'ok' and engine:rankFromRoles(result.roles) or engine.defaultRank
        perm.verifiedAt = t
        perm.failures = 0
        perm.nextAttempt = t + refreshDelay(perm)
        if perm.failing then
            perm.failing = false
            Audit.log(SYSTEM, 'permissions.verify_recovered', session.accountId, { status = result.status })
        end
        persist(session, perm.discordRank, result.roles)
    else
        perm.failures = perm.failures + 1
        local backoff = dcfg.RetryBackoff
        perm.nextAttempt = t + backoff[math.min(perm.failures, #backoff)]
        if not perm.failing then
            perm.failing = true
            Audit.log(
                SYSTEM,
                'permissions.verify_failed',
                session.accountId,
                { status = result.status, error = result.error }
            )
        end
    end
    Authority.sync(session, reason)
    return CONFIRMED[result.status] == true, result.status
end

local function lookup(discordId, force)
    if not discordId then
        return { status = 'not_linked', roles = {} }
    end
    if GetResourceState('mp_discord') ~= 'started' then
        return { status = 'unavailable', roles = {}, error = 'mp_discord is not running' }
    end
    local ok, result = pcall(function()
        return exports.mp_discord:FetchMember(discordId, force)
    end)
    if not ok or type(result) ~= 'table' then
        return { status = 'unavailable', roles = {}, error = 'lookup failed' }
    end
    return result
end

function Authority.verify(session, reason, force)
    local perm = session.perm
    if not perm then
        return false, 'not_loaded'
    end
    if not ROLE_SYNC then
        if Players.get(session.src) ~= session or session.state ~= 'loaded' then
            return false, 'session_replaced'
        end
        Authority.sync(session, reason)
        if reason == 'join' then
            persist(session, perm.effective)
        end
        return true, 'ok'
    end
    if perm.verifying then
        Citizen.Await(perm.verifying)
        return perm.verifiedAt ~= nil and now() - perm.verifiedAt <= timing.ttl, 'joined'
    end
    local p = promise.new()
    perm.verifying = p
    local result = lookup(perm.discordId, force)
    perm.verifying = nil
    p:resolve(true)
    if Players.get(session.src) ~= session or session.state ~= 'loaded' then
        return false, 'session_replaced'
    end
    return apply(session, result, reason)
end

function Authority.refresh(src, actorSrc)
    local session = Players.get(src)
    if not session or session.state ~= 'loaded' then
        return false, 'not_loaded'
    end
    local t = now()
    if actorSrc ~= 0 and t - session.perm.lastManual < timing.cooldown then
        return false, 'cooldown'
    end
    session.perm.lastManual = t
    local ok, status = Authority.verify(session, 'manual', true)
    return ok, ok and session.perm.effective or status
end

local function storedIdentifiers(accountId)
    local result = DB.query('SELECT identifier FROM mp_account_identifiers WHERE account_id = ?', { accountId })
    if not result then
        return nil
    end
    local list = {}
    for i, row in ipairs(result) do
        list[i] = row.identifier
    end
    return list
end

function Authority.useEngine(nextEngine, changedAccounts)
    engine = nextEngine
    Authority.engine = nextEngine
    for _, session in pairs(Players.all()) do
        if session.state == 'loaded' and session.perm then
            local before = session.perm.effective
            Authority.sync(session, 'ranks')
            if session.perm.effective == before then
                Players.pushSession(session)
                TriggerEvent('mp:playerRankChanged', session.src, session.accountId, before, before)
            end
        end
    end
    if ROLE_SYNC then
        return
    end
    for accountId in pairs(changedAccounts or {}) do
        if not Players.sourceOf(accountId) then
            local identifiers = storedIdentifiers(accountId)
            if identifiers then
                DB.update(
                    [[
                    INSERT INTO mp_role_state (account_id, rank_name, role_ids, verified_at)
                    SELECT id, ?, '[]', NOW() FROM mp_accounts WHERE id = ?
                    ON DUPLICATE KEY UPDATE rank_name = VALUES(rank_name), verified_at = VALUES(verified_at)
                ]],
                    { grantedRank(accountId, aceRankForIdentifiers(identifiers)) or engine.defaultRank, accountId }
                )
            end
        end
    end
end

function Authority.effectiveRank(src)
    local session = Players.get(src)
    return session and (Authority.effective(session)) or engine.defaultRank
end

function Authority.accountOf(src)
    local session = Players.get(src)
    return session and session.accountId or nil
end

function Authority.limit(src, kind)
    if src == 0 then
        return nil
    end
    local session = Players.get(src)
    if not session or session.state ~= 'loaded' then
        return 0
    end
    local rank = engine:get((Authority.effective(session)))
    if not rank then
        return 0
    end
    if kind == 'jail' then
        return rank.maxJail
    end
    return rank.maxBan
end

function Authority.permissionsFor(src)
    if src == 0 then
        return engine:permissionsOf(engine.fullRank)
    end
    return engine:permissionsOf(Authority.effectiveRank(src))
end

function Authority.queueStanding(accountId, pointsPerLevel)
    local priority = accountId and Authority.accountProtection(accountId) or 0
    for _, rank in ipairs(engine.ordered) do
        if rank.priority == priority then
            return rank.queuePoints or priority * pointsPerLevel, rank.reserved
        end
    end
    return priority * pointsPerLevel, false
end

function Authority.info(session)
    local rank, mode = Authority.effective(session)
    if mode == 'ace' then
        mode = Ranks.assignedRank(session.accountId) == rank and 'database' or 'ace'
    elseif not ROLE_SYNC then
        mode = 'default'
    end
    local def = engine:get(rank)
    return {
        rank = rank,
        label = def and def.label or rank,
        color = def and def.color or nil,
        priority = def and def.priority or 0,
        mode = mode,
        verifiedAt = session.perm and session.perm.verifiedAt or nil,
        source = ROLE_SYNC and mode ~= 'ace' and mode ~= 'database' and 'discord' or mode,
    }
end

function Authority.reportConfiguration()
    for _, warning in ipairs(engine.warnings) do
        print(('^3[mp_base] permissions: %s^7'):format(warning))
    end
    for _, err in ipairs(engine.errors) do
        print(('^1[mp_base] permissions: %s^7'):format(err))
    end
    return engine:ok()
end

CreateThread(function()
    while true do
        Wait(5000)
        local t = now()
        local due = {}
        for _, session in pairs(Players.all()) do
            if session.state == 'loaded' and session.perm then
                due[#due + 1] = session
            end
        end
        local started = 0
        for _, session in ipairs(due) do
            Authority.sync(session, 'expiry')
            if started < 8 and not session.perm.verifying and t >= session.perm.nextAttempt then
                started = started + 1
                session.perm.nextAttempt = t + timing.refresh
                local force = true
                CreateThread(function()
                    Authority.verify(session, 'scheduled', force)
                end)
            end
        end
    end
end)
