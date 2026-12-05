local util = MP.util
local Schema = {}
local checkers = {}

local function fail(path, msg)
    if path ~= '' then
        return false, path .. ': ' .. msg
    end
    return false, msg
end

local function make(kind, fields, opts)
    local spec = fields or {}
    spec.kind = kind
    if opts then
        for k, v in pairs(opts) do
            spec[k] = v
        end
    end
    return spec
end

function Schema.int(min, max, opts)
    return make('int', { min = min, max = max }, opts)
end
function Schema.number(min, max, opts)
    return make('number', { min = min, max = max }, opts)
end
function Schema.string(min, max, opts)
    return make('string', { min = min, max = max }, opts)
end
function Schema.bool(opts)
    return make('bool', nil, opts)
end
function Schema.array(item, max, min, opts)
    return make('array', { item = item, max = max, min = min }, opts)
end
function Schema.object(fields, opts)
    return make('object', { fields = fields }, opts)
end
function Schema.map(key, value, max, opts)
    return make('map', { key = key, value = value, max = max }, opts)
end

function Schema.enum(values, opts)
    return make('enum', { values = values, set = util.setOf(values) }, opts)
end

function Schema.custom(fn, opts)
    return make('custom', { fn = fn }, opts)
end

function Schema.optional(spec)
    local copy = {}
    for k, v in pairs(spec) do
        copy[k] = v
    end
    copy.optional = true
    return copy
end

function Schema.check(spec, value, path)
    path = path or ''
    if value == nil then
        if spec.optional then
            return true, spec.default
        end
        return fail(path, 'required')
    end
    local checker = checkers[spec.kind]
    if not checker then
        return fail(path, 'unknown schema kind')
    end
    return checker(spec, value, path)
end

function checkers.int(spec, v, path)
    local n = util.toInteger(v)
    if n == nil then
        return fail(path, 'expected integer')
    end
    if spec.min and n < spec.min then
        return fail(path, 'below minimum')
    end
    if spec.max and n > spec.max then
        return fail(path, 'above maximum')
    end
    return true, n
end

function checkers.number(spec, v, path)
    if not util.isFiniteNumber(v) then
        return fail(path, 'expected number')
    end
    if spec.min and v < spec.min then
        return fail(path, 'below minimum')
    end
    if spec.max and v > spec.max then
        return fail(path, 'above maximum')
    end
    return true, v
end

function checkers.string(spec, v, path)
    if type(v) ~= 'string' then
        return fail(path, 'expected string')
    end
    if spec.sanitize then
        v = util.sanitizeText(v)
        if not v then
            return fail(path, 'invalid text')
        end
    end
    local len = utf8.len(v)
    if not len then
        return fail(path, 'invalid utf-8')
    end
    if spec.min and len < spec.min then
        return fail(path, 'too short')
    end
    if spec.max and len > spec.max then
        return fail(path, 'too long')
    end
    if spec.pattern and not v:match(spec.pattern) then
        return fail(path, 'invalid format')
    end
    return true, v
end

function checkers.bool(_, v, path)
    if type(v) ~= 'boolean' then
        return fail(path, 'expected boolean')
    end
    return true, v
end

function checkers.enum(spec, v, path)
    if (type(v) ~= 'string' and type(v) ~= 'number') or not spec.set[v] then
        return fail(path, 'invalid value')
    end
    return true, v
end

function checkers.array(spec, v, path)
    if type(v) ~= 'table' then
        return fail(path, 'expected array')
    end
    local n = #v
    if spec.max and n > spec.max then
        return fail(path, 'too many items')
    end
    if spec.min and n < spec.min then
        return fail(path, 'too few items')
    end
    for k in pairs(v) do
        if math.type(k) ~= 'integer' or k < 1 or k > n then
            return fail(path, 'expected array')
        end
    end
    local out = {}
    for i = 1, n do
        local ok, val = Schema.check(spec.item, v[i], path .. '[' .. i .. ']')
        if not ok then
            return false, val
        end
        out[i] = val
    end
    return true, out
end

function checkers.object(spec, v, path)
    if type(v) ~= 'table' then
        return fail(path, 'expected object')
    end
    local out = {}
    for key, fieldSpec in pairs(spec.fields) do
        local ok, val = Schema.check(fieldSpec, v[key], path == '' and key or (path .. '.' .. key))
        if not ok then
            return false, val
        end
        out[key] = val
    end
    if spec.strict ~= false then
        for key in pairs(v) do
            if spec.fields[key] == nil then
                return fail(path, 'unexpected field ' .. tostring(key))
            end
        end
    end
    return true, out
end

function checkers.custom(spec, v, path)
    local ok, result = spec.fn(v)
    if not ok then
        return fail(path, result or 'invalid value')
    end
    return true, result
end

function checkers.map(spec, v, path)
    if type(v) ~= 'table' then
        return fail(path, 'expected map')
    end
    local out, n = {}, 0
    for key, value in pairs(v) do
        n = n + 1
        if spec.max and n > spec.max then
            return fail(path, 'too many entries')
        end
        local okK, k = Schema.check(spec.key, key, path .. '<key>')
        if not okK then
            return false, k
        end
        local okV, val = Schema.check(spec.value, value, path .. '.' .. tostring(k))
        if not okV then
            return false, val
        end
        out[k] = val
    end
    return true, out
end

function Schema.args(specs, packed)
    local count = #specs
    if packed.n > count then
        return false, 'too many arguments'
    end
    local out = {}
    for i = 1, count do
        local ok, val = Schema.check(specs[i], packed[i], 'arg' .. i)
        if not ok then
            return false, val
        end
        out[i] = val
    end
    return true, out, count
end

MP.schema = Schema
