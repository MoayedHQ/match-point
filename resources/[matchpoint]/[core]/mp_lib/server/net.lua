local Schema = MP.schema

local Net = {}
local buckets = {}
local lastReport = {}
local DEFAULT_RATE = { 10, 5 }
local CALLBACK_PREFIX = '__lcb:'
local RESPONSE_PREFIX = '__lcbr:'
local RESOURCE_PATTERN = '^[%w_%-]+$'

function MP.reportViolation(src, category, details, severity)
    TriggerEvent('mp:security:violation', src, MP.resource, category, details or {}, severity or 1)
end

MP.isLoaded = MP.isLoaded
    or function(src)
        local ok, loaded = pcall(function()
            return exports.mp_base:IsLoaded(src)
        end)
        return ok and loaded == true
    end

MP.hasPermission = MP.hasPermission
    or function(src, permission)
        local ok, allowed = pcall(function()
            return exports.mp_base:HasPermission(src, permission)
        end)
        return ok and allowed == true
    end

function MP.reply(src, message, kind)
    if not src or src == 0 then
        print(('[%s] %s'):format(MP.resource, message))
        return
    end
    TriggerClientEvent('mp_notify:notify', src, { message = message, type = kind or 'info' })
end

function MP.registerCommand(name, permission, handler)
    RegisterCommand(name, function(rawSource, args, raw)
        local src = math.tointeger(tonumber(rawSource)) or 0
        if src < 0 then
            return
        end
        if src ~= 0 and permission ~= nil and not MP.hasPermission(src, permission) then
            MP.reply(src, 'You do not have permission to use this command.', 'error')
            return
        end
        if src ~= 0 and not Net.allow(src, 'cmd:' .. name, 5, 1) then
            return
        end
        pcall(function()
            exports.mp_base:Audit(src, 'command.' .. name, nil, { input = MP.util.sanitizeText(raw, 200) })
        end)
        local ok, err = xpcall(handler, debug.traceback, src, args, raw)
        if not ok then
            print(('^1[%s] command %s failed: %s^7'):format(MP.resource, name, err))
            MP.reply(src, 'Command failed.', 'error')
        end
    end, false)
end

function MP.awaitBase(timeoutMs)
    local deadline = GetGameTimer() + (timeoutMs or 120000)
    while GetGameTimer() < deadline do
        if GetResourceState('mp_base') == 'started' then
            local ok, isReady = pcall(function()
                return exports.mp_base:IsReady()
            end)
            if ok and isReady then
                return true
            end
        end
        Wait(250)
    end
    return false
end

function Net.allow(src, key, burst, perSecond)
    local now = GetGameTimer()
    local playerBuckets = buckets[src]
    if not playerBuckets then
        playerBuckets = {}
        buckets[src] = playerBuckets
    end
    local bucket = playerBuckets[key]
    if not bucket then
        bucket = { tokens = burst, last = now }
        playerBuckets[key] = bucket
    end
    bucket.tokens = math.min(burst, bucket.tokens + (now - bucket.last) / 1000 * perSecond)
    bucket.last = now
    if bucket.tokens >= 1 then
        bucket.tokens = bucket.tokens - 1
        return true
    end
    return false
end

local function reportRateLimit(src, name)
    local key = src .. '|' .. name
    local now = GetGameTimer()
    if lastReport[key] and now - lastReport[key] < 10000 then
        return
    end
    lastReport[key] = now
    MP.reportViolation(src, 'rate_limited', { event = name }, 1)
end

local function preflight(src, name, opts)
    if not GetPlayerName(src) then
        return false, 'disconnected'
    end
    local rate = opts.rate or DEFAULT_RATE
    if not Net.allow(src, name, rate[1], rate[2]) then
        reportRateLimit(src, name)
        return false, 'rate_limited'
    end
    if opts.requireLoaded ~= false and not MP.isLoaded(src) then
        return false, 'not_loaded'
    end
    if opts.permission and not MP.hasPermission(src, opts.permission) then
        MP.reportViolation(src, 'unauthorized_event', { event = name, permission = opts.permission }, 3)
        return false, 'forbidden'
    end
    return true
end

local function sourceOf(raw)
    local src = tonumber(raw)
    if not src or src <= 0 then
        return nil
    end
    return math.tointeger(src)
end

function Net.on(name, opts, handler)
    opts = opts or {}
    local specs = opts.schema or {}
    RegisterNetEvent(name, function(...)
        local src = sourceOf(source)
        if not src then
            return
        end
        if not preflight(src, name, opts) then
            return
        end
        local ok, args, n = Schema.args(specs, table.pack(...))
        if not ok then
            MP.reportViolation(src, 'invalid_payload', { event = name, error = args }, 2)
            return
        end
        local success, err = xpcall(handler, debug.traceback, src, table.unpack(args, 1, n))
        if not success then
            print(('^1[%s] event %s failed: %s^7'):format(MP.resource, name, err))
        end
    end)
end

local Callback = {}
local registry = {}

function Callback.register(name, opts, handler)
    opts = opts or {}
    local specs = opts.schema or {}
    local eventName = CALLBACK_PREFIX .. name
    registry[name] = { opts = opts, specs = specs, handler = handler }
    RegisterNetEvent(eventName, function(reqId, clientResource, ...)
        local src = sourceOf(source)
        if not src then
            return
        end
        if
            math.type(reqId) ~= 'integer'
            or type(clientResource) ~= 'string'
            or #clientResource > 64
            or not clientResource:match(RESOURCE_PATTERN)
        then
            MP.reportViolation(src, 'invalid_payload', { event = eventName, error = 'callback header' }, 2)
            return
        end
        local responseEvent = RESPONSE_PREFIX .. clientResource
        local allowed, reason = preflight(src, eventName, opts)
        if not allowed then
            TriggerClientEvent(responseEvent, src, reqId, false, reason)
            return
        end
        local ok, args, n = Schema.args(specs, table.pack(...))
        if not ok then
            MP.reportViolation(src, 'invalid_payload', { event = eventName, error = args }, 2)
            TriggerClientEvent(responseEvent, src, reqId, false, 'invalid_payload')
            return
        end
        local results = table.pack(xpcall(handler, debug.traceback, src, table.unpack(args, 1, n)))
        if not results[1] then
            print(('^1[%s] callback %s failed: %s^7'):format(MP.resource, name, results[2]))
            TriggerClientEvent(responseEvent, src, reqId, false, 'internal_error')
            return
        end
        TriggerClientEvent(responseEvent, src, reqId, table.unpack(results, 2, results.n))
    end)
end

function Callback.invoke(name, src, ...)
    local entry = registry[name]
    if not entry then
        return false, 'unknown_callback'
    end
    local rate = entry.opts.rate or DEFAULT_RATE
    if not Net.allow(src, name, rate[1], rate[2]) then
        return false, 'rate_limited'
    end
    if entry.opts.requireLoaded ~= false and not MP.isLoaded(src) then
        return false, 'not_loaded'
    end
    if entry.opts.permission and not MP.hasPermission(src, entry.opts.permission) then
        return false, 'forbidden'
    end
    local ok, args, n = Schema.args(entry.specs, table.pack(...))
    if not ok then
        return false, 'invalid_payload'
    end
    return entry.handler(src, table.unpack(args, 1, n))
end

AddEventHandler('playerDropped', function()
    local src = sourceOf(source)
    if not src then
        return
    end
    buckets[src] = nil
    local prefix = src .. '|'
    for key in pairs(lastReport) do
        if key:sub(1, #prefix) == prefix then
            lastReport[key] = nil
        end
    end
end)

MP.net = Net
MP.callback = Callback
