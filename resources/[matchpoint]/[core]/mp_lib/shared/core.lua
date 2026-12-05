MP = MP or {}
MP.resource = GetCurrentResourceName()
MP.isServer = IsDuplicityVersion()

local util = {}
local MAX_DEPTH = 32
local MAX_SAFE_INT = 9007199254740991

function util.deepCopy(value, depth)
    if type(value) ~= 'table' then
        return value
    end
    depth = (depth or 0) + 1
    if depth > MAX_DEPTH then
        error('deepCopy: maximum depth exceeded', 2)
    end
    local out = {}
    for k, v in pairs(value) do
        out[k] = util.deepCopy(v, depth)
    end
    return out
end

function util.deepEqual(a, b, depth)
    if a == b then
        return true
    end
    if type(a) ~= 'table' or type(b) ~= 'table' then
        return false
    end
    depth = (depth or 0) + 1
    if depth > MAX_DEPTH then
        return false
    end
    for k, v in pairs(a) do
        if not util.deepEqual(v, b[k], depth) then
            return false
        end
    end
    for k in pairs(b) do
        if a[k] == nil then
            return false
        end
    end
    return true
end

function util.isEmpty(t)
    return next(t) == nil
end

function util.count(t)
    local n = 0
    for _ in pairs(t) do
        n = n + 1
    end
    return n
end

function util.trim(s)
    return (s:gsub('^%s+', ''):gsub('%s+$', ''))
end

function util.clamp(n, min, max)
    if n < min then
        return min
    end
    if n > max then
        return max
    end
    return n
end

function util.round(n, decimals)
    local m = 10 ^ (decimals or 0)
    return math.floor(n * m + 0.5) / m
end

function util.isFiniteNumber(v)
    return type(v) == 'number' and v == v and v ~= math.huge and v ~= -math.huge
end

function util.toInteger(v)
    if math.type(v) == 'integer' then
        return v
    end
    if not util.isFiniteNumber(v) then
        return nil
    end
    if v ~= math.floor(v) or v > MAX_SAFE_INT or v < -MAX_SAFE_INT then
        return nil
    end
    return math.tointeger(v)
end

function util.sanitizeText(s, maxChars)
    if type(s) ~= 'string' then
        return nil
    end
    s = s:gsub('[\0-\31\127]', ' ')
    s = util.trim(s:gsub('%s+', ' '))
    if not utf8.len(s) then
        return nil
    end
    if maxChars and utf8.len(s) > maxChars then
        s = s:sub(1, utf8.offset(s, maxChars + 1) - 1)
    end
    return s
end

function util.split(s, sep)
    local out = {}
    for part in (s .. sep):gmatch('(.-)' .. sep:gsub('%p', '%%%0')) do
        out[#out + 1] = part
    end
    return out
end

function util.keys(t)
    local out = {}
    for k in pairs(t) do
        out[#out + 1] = k
    end
    return out
end

function util.setOf(list)
    local out = {}
    for i = 1, #list do
        out[list[i]] = true
    end
    return out
end

function util.normalizeHash(h)
    if type(h) == 'string' then
        h = GetHashKey(h)
    end
    if math.type(h) ~= 'integer' then
        h = math.tointeger(h) or 0
    end
    return h & 0xFFFFFFFF
end

MP.util = util
