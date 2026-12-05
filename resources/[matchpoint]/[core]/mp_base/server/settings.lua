Settings = {}

local Schema = MP.schema
local definitions = MPConfig.Settings or {}
local specs = {}

for key, def in pairs(definitions) do
    if def.type == 'bool' then
        specs[key] = Schema.bool()
    elseif def.type == 'number' then
        specs[key] = Schema.number(def.min, def.max)
    elseif def.type == 'int' then
        specs[key] = Schema.int(def.min, def.max)
    elseif def.type == 'enum' then
        specs[key] = Schema.enum(def.values)
    end
end

function Settings.keys()
    return MP.util.keys(specs)
end

function Settings.validate(key, value)
    local spec = specs[key]
    if not spec then
        return false, 'unknown setting'
    end
    return Schema.check(spec, value, key)
end

function Settings.defaults()
    local out = {}
    for key, def in pairs(definitions) do
        out[key] = def.default
    end
    return out
end

function Settings.decode(raw)
    local out = Settings.defaults()
    if type(raw) ~= 'string' or raw == '' then
        return out
    end
    local ok, stored = pcall(json.decode, raw)
    if not ok or type(stored) ~= 'table' then
        return out
    end
    for key, value in pairs(stored) do
        local valid, normalized = Settings.validate(key, value)
        if valid then
            out[key] = normalized
        end
    end
    return out
end

function Settings.encode(values)
    local out = {}
    for key in pairs(specs) do
        if values[key] ~= nil and values[key] ~= definitions[key].default then
            out[key] = values[key]
        end
    end
    return json.encode(out)
end
