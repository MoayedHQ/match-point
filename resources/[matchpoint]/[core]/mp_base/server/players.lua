Players = {}

local coreConfig = MPConfig.Core
local PRIMARY = coreConfig.PrimaryIdentifier
local PENDING_TTL = 180
local MSG_DB = 'Unable to reach the account service right now. Please try again in a moment.'
local MSG_VERIFY = 'Unable to verify your account right now. Please try again in a moment.'

local sessions = {}
local byAccount = {}
local pending = {}
local connecting = {}
local guards = {}
local ready = false

local function playerName(src)
    return MP.util.sanitizeText(GetPlayerName(src) or '', 64) or 'unknown'
end

function Players.setReady(value)
    ready = value
end
function Players.isReady()
    return ready
end
function Players.get(src)
    return sessions[src]
end
function Players.isLoaded(src)
    local session = Players.get(src)
    return session ~= nil and session.state == 'loaded'
end
function Players.sourceOf(accountId)
    return byAccount[accountId]
end
function Players.all()
    return sessions
end

function Players.registerGuard(name, fn, resource)
    guards[name] = { fn = fn, resource = resource }
end

function Players.removeGuardsOf(resource)
    for name, guard in pairs(guards) do
        if guard.resource == resource then
            guards[name] = nil
        end
    end
end

local function missingGuard()
    for _, name in ipairs(coreConfig.RequiredConnectGuards or {}) do
        if not guards[name] then
            return name
        end
    end
    return nil
end

local function sortedGuards()
    local names = MP.util.keys(guards)
    table.sort(names)
    return names
end

function Players.runGuards(ctx)
    for _, guardName in ipairs(sortedGuards()) do
        local guard = guards[guardName]
        if guard then
            local ok, allowed, reason = pcall(guard.fn, ctx)
            if not ok then
                print(('^1[mp_base] connect guard %s failed: %s^7'):format(guardName, tostring(allowed)))
                return false, MSG_VERIFY
            end
            if allowed ~= true then
                return false, reason or 'Connection rejected.'
            end
        end
    end
    return true
end

local function waitForSessionRelease(accountId)
    local oldSrc = byAccount[accountId]
    if not oldSrc then
        return
    end
    if GetPlayerName(oldSrc) then
        DropPlayer(oldSrc, 'Your account connected from another session.')
    end
    local deadline = GetGameTimer() + 8000
    while byAccount[accountId] == oldSrc and GetGameTimer() < deadline do
        Wait(100)
    end
    if byAccount[accountId] == oldSrc then
        Players.unload(oldSrc, 'replaced')
    end
end

local function processConnection(src, license, deferrals)
    local name = playerName(src)
    local identifiers = Accounts.collectIdentifiers(src)

    local account = Accounts.findByLicense(license)
    if account == nil then
        return MSG_DB
    end
    local accountId = account and account.id or nil

    local missing = missingGuard()
    if missing then
        print(('^1[mp_base] rejecting connection: required guard "%s" is not registered^7'):format(missing))
        return 'Server security services are starting. Please try again shortly.'
    end

    deferrals.update(('[%s] Checking account status...'):format(coreConfig.ServerName))
    local allowed, reason =
        Players.runGuards({ name = name, license = license, identifiers = identifiers, accountId = accountId })
    if not allowed then
        return reason
    end

    if not GetPlayerName(src) then
        return nil, true
    end

    if accountId then
        waitForSessionRelease(accountId)
    end

    local admitted, queueReason = Queue.wait(src, license, accountId, name, deferrals)
    if not admitted then
        if queueReason then
            return queueReason
        end
        return nil, true
    end

    allowed, reason =
        Players.runGuards({ name = name, license = license, identifiers = identifiers, accountId = accountId })
    if not allowed then
        return reason
    end

    local isNew = false
    if not accountId then
        local created
        accountId, created = Accounts.create(license, name)
        if not accountId then
            return MSG_DB
        end
        isNew = created == true
    end

    if not Accounts.touch(accountId, name, identifiers) then
        return MSG_DB
    end

    pending[license] = {
        accountId = accountId,
        isNew = isNew,
        name = name,
        license = license,
        identifiers = identifiers,
        createdAt = os.time(),
    }
    return nil
end

AddEventHandler('playerConnecting', function(_, _, deferrals)
    local src = source
    deferrals.defer()
    Wait(0)
    deferrals.update(('[%s] Verifying your account...'):format(coreConfig.ServerName))

    if not ready then
        deferrals.done('The server is starting. Please try again in a moment.')
        return
    end
    local license = GetPlayerIdentifierByType(src, PRIMARY)
    if not license or license == '' then
        deferrals.done('A valid Rockstar license is required to join this server.')
        return
    end
    if connecting[license] then
        deferrals.done('A connection for this account is already in progress.')
        return
    end

    connecting[license] = true
    local ok, rejection, aborted = xpcall(processConnection, debug.traceback, src, license, deferrals)
    connecting[license] = nil

    if not ok then
        print(('^1[mp_base] connection processing failed: %s^7'):format(tostring(rejection)))
        deferrals.done(MSG_VERIFY)
        return
    end
    if aborted then
        return
    end
    if rejection then
        deferrals.done(rejection)
    else
        deferrals.done()
    end
end)

local function publicSession(session)
    local info = Authority.info(session)
    return {
        accountId = session.accountId,
        settings = session.settings,
        rank = info.rank,
        rankLabel = info.label,
    }
end

function Players.pushSession(session)
    if session.state == 'loaded' and session.clientReady then
        TriggerClientEvent('mp_base:session', session.src, publicSession(session))
    end
end

local function emitReady(session)
    if session.state ~= 'loaded' or not session.clientReady then
        return
    end
    TriggerClientEvent('mp_base:session', session.src, publicSession(session))
    if session.readyFired then
        return
    end
    session.readyFired = true
    TriggerEvent('mp:playerReady', session.src, session.accountId, session.isNew)
end

local function loadProfile(accountId)
    for attempt = 1, 3 do
        local row = DB.single('SELECT settings FROM mp_accounts WHERE id = ?', { accountId })
        if row then
            return row
        end
        if row == false then
            return nil, 'missing'
        end
        Wait(1000 * attempt)
    end
    return nil, 'database'
end

function Players.load(src, entry, restored)
    local session = {
        src = src,
        accountId = entry.accountId,
        license = entry.license,
        name = entry.name,
        identifiers = entry.identifiers,
        isNew = entry.isNew,
        state = 'loading',
        clientReady = restored == true,
        readyFired = restored == true,
        joinedAt = os.time(),
        settings = Settings.defaults(),
    }
    local previous = byAccount[entry.accountId]
    if previous and previous ~= src then
        Players.unload(previous, 'replaced')
        if GetPlayerName(previous) then
            DropPlayer(previous, 'Your account connected from another session.')
        end
    end
    sessions[src] = session
    byAccount[entry.accountId] = src

    local profile, err = loadProfile(entry.accountId)
    if sessions[src] ~= session then
        return
    end
    if not profile then
        print(('^1[mp_base] failed to load account %d (%s)^7'):format(entry.accountId, err))
        Players.unload(src, 'load_failed')
        DropPlayer(src, 'Failed to load your data. Please reconnect.')
        return
    end

    session.settings = Settings.decode(profile.settings)
    Authority.attach(session)
    session.state = 'loaded'
    session.loadedAt = os.time()
    Stats.open(session)

    TriggerEvent('mp:playerLoaded', src, session.accountId, session.isNew, restored == true)
    emitReady(session)
    CreateThread(function()
        Authority.verify(session, 'join')
    end)
end

function Players.unload(src, reason)
    local session = sessions[src]
    if not session then
        return
    end
    sessions[src] = nil
    if byAccount[session.accountId] == src then
        byAccount[session.accountId] = nil
    end
    if session.state ~= 'loaded' then
        return
    end
    Stats.close(session, reason)
    session.state = 'unloaded'
    local played = math.max(0, os.time() - session.joinedAt)
    MySQL.update(
        'UPDATE mp_accounts SET playtime_seconds = playtime_seconds + ?, settings = ?, last_seen_at = NOW() WHERE id = ?',
        {
            played,
            Settings.encode(session.settings),
            session.accountId,
        }
    )
    TriggerEvent('mp:playerUnloaded', src, session.accountId, reason)
end

function Players.markClientReady(src)
    local session = sessions[src]
    if not session then
        return
    end
    session.clientReady = true
    emitReady(session)
end

function Players.setSetting(src, key, value)
    local session = sessions[src]
    if not session then
        return false
    end
    session.settings[key] = value
    if not session.settingsSaveScheduled then
        session.settingsSaveScheduled = true
        SetTimeout(3000, function()
            session.settingsSaveScheduled = false
            if session.state ~= 'loaded' then
                return
            end
            MySQL.update(
                'UPDATE mp_accounts SET settings = ? WHERE id = ?',
                { Settings.encode(session.settings), session.accountId }
            )
        end)
    end
    return true
end

function Players.hasPermission(src, permission)
    return Authority.has(src, permission)
end

function Players.levelOf(src)
    return Authority.actorPriority(src)
end

function Players.canTarget(actorSrc, targetAccountId)
    return Authority.canTargetAccount(actorSrc, targetAccountId)
end

function Players.resolveTarget(spec)
    spec = tostring(spec or ''):lower()
    local kind, value = spec:match('^([psd]):(%-?%d+)$')
    local bare = not kind
    if bare then
        kind, value = 'p', spec:match('^#?(%-?%d+)$')
    end
    local n = value and math.tointeger(tonumber(value))
    if bare and n and n < MPConfig.Identity.PermanentIdStart then
        kind = 'd'
    end
    if not n then
        return nil, 'invalid target (use 1042, p:1042, s:12 or d:-1)'
    end

    if kind == 's' then
        local session = sessions[n]
        if not session then
            return nil, 'no loaded player with that server id'
        end
        return session.accountId, n
    end
    if kind == 'd' then
        if GetResourceState('mp_identity') ~= 'started' then
            return nil, 'identity service unavailable'
        end
        local accountId = exports.mp_identity:FindAccountByDisplayId(n)
        if not accountId then
            return nil, 'no player with that display id'
        end
        return accountId, byAccount[accountId]
    end
    local exists = Accounts.exists(n)
    if exists == nil then
        return nil, 'database unavailable'
    end
    if not exists then
        return nil, 'no account with that permanent id'
    end
    return n, byAccount[n]
end

function Players.publicInfo(src)
    local session = sessions[src]
    if not session then
        return nil
    end
    return {
        src = src,
        accountId = session.accountId,
        name = session.name,
        rank = session.perm and session.perm.effective or nil,
        isNew = session.isNew,
        loaded = session.state == 'loaded',
        joinedAt = session.joinedAt,
    }
end

AddEventHandler('playerJoining', function()
    local src = math.tointeger(tonumber(source))
    if not src then
        return
    end
    local license = GetPlayerIdentifierByType(src, PRIMARY)
    local entry = license and pending[license]
    if not entry then
        DropPlayer(src, 'Your session could not be verified. Please reconnect.')
        return
    end
    pending[license] = nil
    Players.load(src, entry, false)
end)

AddEventHandler('playerDropped', function(reason)
    local src = math.tointeger(tonumber(source))
    if src then
        Players.unload(src, reason)
    end
end)

function Players.restoreOnline()
    for _, raw in ipairs(GetPlayers()) do
        local src = math.tointeger(tonumber(raw))
        local license = src and GetPlayerIdentifierByType(src, PRIMARY)
        if license and not sessions[src] then
            local account = Accounts.findByLicense(license)
            if account then
                Players.load(src, {
                    accountId = account.id,
                    isNew = false,
                    name = playerName(src),
                    license = license,
                    identifiers = Accounts.collectIdentifiers(src),
                }, true)
            else
                DropPlayer(src, 'Session expired. Please reconnect.')
            end
        end
    end
end

CreateThread(function()
    while true do
        Wait(60000)
        local cutoff = os.time() - PENDING_TTL
        for license, entry in pairs(pending) do
            if entry.createdAt < cutoff then
                pending[license] = nil
            end
        end
    end
end)
