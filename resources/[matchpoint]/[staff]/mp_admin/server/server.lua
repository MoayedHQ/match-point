local base = exports.mp_base
local S = MP.schema

local PERMISSION = 'server.control'
local KVP_KEY = 'mp:storm'
local FLAG_FILE = 'restart.flag'
local MAX_TIMES = 8
local MIN_WARN, MAX_WARN, DEFAULT_WARN = 1, 30, 5
local BOOT_GRACE_MS = 15 * 60 * 1000
local PROTECTED = {
    mp_admin = true,
    mp_base = true,
    mp_lib = true,
    mp_config = true,
    mp_identity = true,
    oxmysql = true,
    sessionmanager = true,
    hardcap = true,
}

local schedule = { times = {}, warn = DEFAULT_WARN }
local storm
local stormToken = 0
local fired = {}

local function minutesOf(text)
    local h, m = tostring(text):match('^(%d%d):(%d%d)$')
    h, m = tonumber(h), tonumber(m)
    if not h or h > 23 or m > 59 then
        return nil
    end
    return h * 60 + m
end

local function normalizeTimes(list)
    local seen, out = {}, {}
    for _, text in ipairs(type(list) == 'table' and list or {}) do
        local minutes = minutesOf(text)
        if minutes and not seen[minutes] and #out < MAX_TIMES then
            seen[minutes] = true
            out[#out + 1] = minutes
        end
    end
    table.sort(out)
    for i, minutes in ipairs(out) do
        out[i] = ('%02d:%02d'):format(minutes // 60, minutes % 60)
    end
    return out
end

local function loadSchedule()
    local raw = GetResourceKvpString(KVP_KEY)
    local saved = raw and json.decode(raw)
    if type(saved) ~= 'table' then
        return
    end
    schedule.times = normalizeTimes(saved.times)
    local warn = math.floor(tonumber(saved.warn) or DEFAULT_WARN)
    schedule.warn = math.max(MIN_WARN, math.min(MAX_WARN, warn))
end

local function stormLeft()
    return storm and math.max(0, storm.endsAt - os.time()) or 0
end

local function snapshot()
    return {
        times = schedule.times,
        warn = schedule.warn,
        now = os.date('%H:%M'),
        maxTimes = MAX_TIMES,
        storm = storm and { seconds = stormLeft(), action = storm.action, by = storm.by } or nil,
    }
end

local function shutdown(action)
    TriggerEvent('txAdmin:events:serverShuttingDown')
    local reason = action == 'stop' and 'The server is shutting down.'
        or 'The hurricane hit the city. The server is restarting, reconnect in a minute.'
    for _, id in ipairs(GetPlayers()) do
        DropPlayer(id, reason)
    end
    Wait(3000)
    if action == 'restart' then
        SaveResourceFile(GetCurrentResourceName(), FLAG_FILE, tostring(os.time()), -1)
    end
    ExecuteCommand('quit')
end

local function startStorm(seconds, action, by)
    stormToken = stormToken + 1
    local token = stormToken
    storm = { endsAt = os.time() + seconds, action = action, by = by }
    TriggerClientEvent('mp_admin:storm', -1, { seconds = seconds, action = action })
    CreateThread(function()
        while stormToken == token and os.time() < storm.endsAt do
            Wait(500)
        end
        if stormToken == token then
            shutdown(action)
        end
    end)
end

local function cancelStorm()
    if not storm then
        return false
    end
    stormToken = stormToken + 1
    storm = nil
    TriggerClientEvent('mp_admin:storm', -1, false)
    return true
end

AddEventHandler('mp:playerLoaded', function(src)
    local left = stormLeft()
    if storm and left > 0 then
        TriggerClientEvent('mp_admin:storm', src, { seconds = left, action = storm.action })
    end
end)

CreateThread(function()
    loadSchedule()
    while true do
        Wait(10000)
        local date = os.date('*t')
        local nowSeconds = date.hour * 3600 + date.min * 60 + date.sec
        for _, text in ipairs(schedule.times) do
            local left = minutesOf(text) * 60 - nowSeconds
            if left <= 0 then
                left = left + 86400
            end
            if left <= schedule.warn * 60 then
                local key = os.date('%Y%m%d', os.time() + left) .. text
                if not fired[key] then
                    fired[key] = true
                    if not storm and GetGameTimer() > BOOT_GRACE_MS then
                        startStorm(left, 'restart', 'Schedule')
                        base:Audit(0, 'server.storm', nil, { seconds = left, action = 'restart', scheduled = text })
                    end
                end
            end
        end
    end
end)

MP.callback.register('mp_admin:server', { permission = PERMISSION, rate = { 6, 2 } }, function()
    return true, snapshot()
end)

MP.callback.register('mp_admin:serverSchedule', {
    permission = PERMISSION,
    rate = { 6, 2 },
    schema = {
        S.object({
            times = S.array(S.string(5, 5, { pattern = '^%d%d:%d%d$' }), MAX_TIMES),
            warn = S.int(MIN_WARN, MAX_WARN),
        }),
    },
}, function(src, data)
    for _, text in ipairs(data.times) do
        if not minutesOf(text) then
            return false, 'invalid_time'
        end
    end
    schedule.times = normalizeTimes(data.times)
    schedule.warn = data.warn
    SetResourceKvp(KVP_KEY, json.encode(schedule))
    base:Audit(src, 'server.schedule', nil, { times = table.concat(schedule.times, ', '), warn = schedule.warn })
    return true, snapshot()
end)

MP.callback.register('mp_admin:serverStorm', {
    permission = PERMISSION,
    rate = { 4, 2 },
    schema = {
        S.object({
            action = S.enum({ 'restart', 'stop', 'cancel' }),
            minutes = S.optional(S.int(MIN_WARN, MAX_WARN)),
        }),
    },
}, function(src, data)
    if data.action == 'cancel' then
        if not cancelStorm() then
            return false, 'no_storm'
        end
        base:Audit(src, 'server.stormCancel', nil, {})
        return true, snapshot()
    end
    if storm then
        return false, 'storm_running'
    end
    local seconds = (data.minutes or schedule.warn) * 60
    startStorm(seconds, data.action, GetPlayerName(src) or 'Staff')
    base:Audit(src, 'server.storm', nil, { seconds = seconds, action = data.action })
    return true, snapshot()
end)

local function resources()
    local list = {}
    for i = 0, GetNumResources() - 1 do
        local name = GetResourceByFindIndex(i)
        if name and name ~= '_cfx_internal' then
            list[#list + 1] = {
                name = name,
                state = GetResourceState(name),
                version = GetResourceMetadata(name, 'version', 0),
                description = GetResourceMetadata(name, 'description', 0),
                locked = PROTECTED[name] == true,
            }
        end
    end
    table.sort(list, function(a, b)
        return a.name < b.name
    end)
    return list
end

MP.callback.register('mp_admin:resources', { permission = PERMISSION, rate = { 6, 2 } }, function()
    return true, resources()
end)

MP.callback.register('mp_admin:resource', {
    permission = PERMISSION,
    rate = { 4, 2 },
    schema = {
        S.object({
            name = S.string(1, 64, { pattern = '^[%w_%-]+$' }),
            action = S.enum({ 'start', 'stop', 'restart' }),
        }),
    },
}, function(src, data)
    local state = GetResourceState(data.name)
    if state == 'missing' or state == 'unknown' then
        return false, 'unknown_resource'
    end
    if PROTECTED[data.name] then
        return false, 'protected_resource'
    end
    base:Audit(src, 'server.resource', nil, { name = data.name, action = data.action })
    if data.action == 'stop' then
        StopResource(data.name)
    elseif data.action == 'start' then
        StartResource(data.name)
    else
        if state == 'started' then
            StopResource(data.name)
            Wait(500)
        end
        StartResource(data.name)
    end
    Wait(700)
    return true, resources()
end)
