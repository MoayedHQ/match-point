local Schema = MP.schema
local identityConfig = MPConfig.Identity or {}

MP.isLoaded = Players.isLoaded
MP.hasPermission = Players.hasPermission

local function applyIdStart()
    local start = math.tointeger(identityConfig.PermanentIdStart or 1)
    if not start or start < 1 then
        return true
    end
    local count = DB.scalar('SELECT COUNT(*) FROM mp_accounts')
    if count == nil then
        return false, 'cannot count accounts'
    end
    if count > 0 then
        return true
    end
    local result = DB.query(('ALTER TABLE mp_accounts AUTO_INCREMENT = %d'):format(start))
    return result ~= nil, 'cannot set AUTO_INCREMENT'
end

local function copyIdentifiers(list)
    local out = {}
    for i, v in ipairs(list or {}) do
        out[i] = v
    end
    return out
end

exports('IsReady', Players.isReady)
exports('IsLoaded', Players.isLoaded)
exports('HasPermission', Players.hasPermission)
exports('GetPlayer', Players.publicInfo)
exports('GetAccountId', function(src)
    local session = Players.get(src)
    return session and session.accountId or nil
end)

local avatars = {}

exports('SetAvatar', function(src, url)
    local session = Players.get(src)
    if not session or not session.accountId then
        return false
    end
    if
        type(url) ~= 'string'
        or #url > 160
        or not url:match('^https://cdn%.discordapp%.com/[%w/_%-]+%.png%?size=%d+$')
    then
        url = nil
    end
    if avatars[session.accountId] == (url or false) then
        return true
    end
    avatars[session.accountId] = url or false
    DB.update('UPDATE mp_accounts SET avatar = ? WHERE id = ? AND NOT (avatar <=> ?)', { url, session.accountId, url })
    TriggerEvent('mp:avatarChanged', src, session.accountId)
    return true
end)

exports('GetSource', Players.sourceOf)
exports('GetLoadedPlayers', function()
    local out = {}
    for src, session in pairs(Players.all()) do
        if session.state == 'loaded' then
            out[#out + 1] = Players.publicInfo(src)
        end
    end
    return out
end)

exports('GetIdentifiers', function(src)
    local session = Players.get(src)
    return session and copyIdentifiers(session.identifiers) or nil
end)

local function playerRole(src)
    if src == 0 then
        return 'console'
    end
    local session = Players.get(src)
    if not session or session.state ~= 'loaded' then
        return nil
    end
    return (Authority.effective(session))
end

exports('GetPlayerRole', playerRole)
exports('GetRank', playerRole)
exports('GetPlayerRoleInfo', function(src)
    local session = Players.get(src)
    if not session or session.state ~= 'loaded' then
        return nil
    end
    return Authority.info(session)
end)
exports('HasRole', function(src, role, orHigher)
    local engine = Authority.engine
    if type(role) ~= 'string' or not engine:get(role) then
        return false
    end
    local current = playerRole(src)
    if current == nil or current == 'console' then
        return current == 'console' and orHigher == true
    end
    if orHigher then
        return engine:priority(current) >= engine:priority(role)
    end
    return current == role
end)
exports('GetRankLevel', Players.levelOf)
exports('GetRanks', function()
    return Authority.engine:list()
end)
exports('GetPermissions', function(src)
    if src == 0 then
        return { '*' }
    end
    local session = Players.get(src)
    if not session or session.state ~= 'loaded' then
        return {}
    end
    local out = {}
    for _, permission in ipairs(Authority.engine:permissionsOf((Authority.effective(session)))) do
        if Authority.has(src, permission) then
            out[#out + 1] = permission
        end
    end
    return out
end)
exports('GetAccountLevel', Authority.accountProtection)
exports('GetRankLimit', Authority.limit)
exports('RankOverview', Ranks.overview)
exports('RankSave', Ranks.save)
exports('RankDelete', Ranks.delete)
exports('RankAssign', Ranks.assign)
exports('GetAssignedRank', Ranks.assignedRank)
exports('CanTarget', Authority.canTarget)
exports('CanTargetAccount', Authority.canTargetAccount)
exports('RefreshPlayerPermissions', function(src)
    return Authority.refresh(src, -1)
end)
exports('ResolveTarget', function(spec)
    local accountId, extra = Players.resolveTarget(spec)
    if not accountId then
        return false, extra
    end
    return accountId, extra
end)
exports('GetAccount', Accounts.get)
exports('GetAccountIdentifiers', Accounts.getIdentifiers)
exports('GetSetting', function(src, key)
    local session = Players.get(src)
    if not session then
        return nil
    end
    return session.settings[key]
end)

exports('StatsDashboard', Stats.dashboard)
exports('StatsSessions', Stats.sessions)
exports('QueueState', Queue.state)
exports('QueueSetPaused', Queue.setPaused)
exports('QueueEntryAccount', Queue.entryAccount)
exports('QueueRemove', Queue.remove)
exports('QueueFront', Queue.front)
exports('QueueSetPriority', Queue.setPriority)
exports('QueueRemovePriority', Queue.removePriority)
exports('QueuePriorities', Queue.priorities)

exports('Audit', Audit.log)
exports('LogChat', DiscordLog.chat)
exports('QueryChat', DiscordLog.chatQuery)
exports('LogEvent', function(category, title, fields, reference)
    if type(category) ~= 'string' or type(title) ~= 'string' then
        return false
    end
    DiscordLog.event(category, title, fields, reference)
    return true
end)
exports('LogLine', function(category, text)
    if type(category) ~= 'string' or type(text) ~= 'string' then
        return false
    end
    DiscordLog.plain(category, text)
    return true
end)
exports('LogSecurity', function(fields, severity)
    if (tonumber(severity) or 0) < MPServerConfig.Logs.MinSecuritySeverity then
        return false
    end
    DiscordLog.event('security', 'Security violation', fields)
    return true
end)
exports('GetActor', function(src)
    local accountId, name = Audit.actor(src)
    return { accountId = accountId, name = name }
end)
exports('QueryAudit', Audit.query)
exports('RegisterConnectGuard', function(name, fn)
    if type(name) ~= 'string' or (type(fn) ~= 'function' and type(fn) ~= 'table') then
        return false
    end
    Players.registerGuard(name, fn, GetInvokingResource() or MP.resource)
    return true
end)

MP.net.on('mp_base:clientReady', { requireLoaded = false, rate = { 3, 0.2 } }, function(src)
    Players.markClientReady(src)
end)

MP.net.on('mp_base:setSetting', {
    rate = { 10, 2 },
    schema = {
        Schema.enum(Settings.keys()),
        Schema.custom(function(v)
            if type(v) == 'boolean' or MP.util.isFiniteNumber(v) or type(v) == 'string' then
                return true, v
            end
            return false, 'invalid value'
        end),
    },
}, function(src, key, value)
    local ok, normalized = Settings.validate(key, value)
    if not ok then
        MP.reportViolation(src, 'invalid_payload', { event = 'mp_base:setSetting', error = normalized }, 1)
        return
    end
    Players.setSetting(src, key, normalized)
end)

AddEventHandler('onResourceStop', function(resource)
    if resource ~= MP.resource then
        Players.removeGuardsOf(resource)
    end
end)

CreateThread(function()
    MySQL.ready.await()
    local ok, err = DbSchema.apply(applyIdStart)
    DbSchema.finish(ok, err)
    if not ok then
        print(('^1[mp_base] database schema failed, connections stay blocked: %s^7'):format(tostring(err)))
        return
    end
    if not Authority.reportConfiguration() then
        print('^1[mp_base] permission configuration is invalid, connections stay blocked^7')
        return
    end
    local seeded, seedError = Ranks.seed()
    if not seeded then
        print(('^1[mp_base] ranks could not be seeded, connections stay blocked: %s^7'):format(tostring(seedError)))
        return
    end
    Ranks.syncConfig()
    local ranksLoaded, rankError = Ranks.reload(true)
    if not ranksLoaded then
        print(('^1[mp_base] ranks could not be loaded, connections stay blocked: %s^7'):format(tostring(rankError)))
        return
    end
    Ranks.start()
    if GetConvar('onesync', 'off') == 'off' then
        print(
            '^1[mp_base] OneSync is disabled. Server-side position, distance and teleport checks will not work. Enable it with +set onesync on or in txAdmin settings.^7'
        )
    end
    Stats.closeStale()
    Players.setReady(true)
    Players.restoreOnline()
    Stats.start()
    DiscordLog.start()
    print('^2[mp_base] ready^7')
end)
