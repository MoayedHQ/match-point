local Time = {}

local UNITS = { s = 1, m = 60, h = 3600, d = 86400, w = 604800 }
local PERMANENT = { perm = true, permanent = true, p = true, forever = true }
local MAX_SECONDS = 10 * 365 * 86400

function Time.parseDuration(input)
    if math.type(input) == 'integer' then
        if input <= 0 or input > MAX_SECONDS then
            return false, 'duration out of range'
        end
        return true, input
    end
    if type(input) ~= 'string' then
        return false, 'invalid duration'
    end
    local s = input:lower():gsub('%s+', '')
    if PERMANENT[s] then
        return true, nil
    end
    if s == '' or #s > 32 then
        return false, 'invalid duration'
    end
    if s:match('^%d+$') then
        s = s .. 'm'
    end
    if s:gsub('%d+[smhdw]', '') ~= '' then
        return false, 'invalid duration'
    end
    local total = 0
    for amount, unit in s:gmatch('(%d+)([smhdw])') do
        local n = tonumber(amount)
        if not n or n > MAX_SECONDS then
            return false, 'duration out of range'
        end
        total = total + n * UNITS[unit]
        if total > MAX_SECONDS then
            return false, 'duration out of range'
        end
    end
    if total <= 0 then
        return false, 'duration out of range'
    end
    return true, math.tointeger(total)
end

function Time.formatDuration(seconds)
    if seconds == nil then
        return 'permanent'
    end
    seconds = math.max(0, math.floor(seconds))
    if seconds < 60 then
        return seconds .. 's'
    end
    local parts = {}
    local d = seconds // 86400
    local h = (seconds % 86400) // 3600
    local m = (seconds % 3600) // 60
    if d > 0 then
        parts[#parts + 1] = d .. 'd'
    end
    if h > 0 then
        parts[#parts + 1] = h .. 'h'
    end
    if m > 0 then
        parts[#parts + 1] = m .. 'm'
    end
    return table.concat(parts, ' ')
end

Time.MAX_SECONDS = MAX_SECONDS
MP.time = Time
