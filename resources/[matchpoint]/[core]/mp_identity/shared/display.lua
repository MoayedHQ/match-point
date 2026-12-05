DisplayIds = {}

function DisplayIds.validate(value, config)
    config = config or MPConfig.Identity
    local n = MP.util.toInteger(value)
    if n == nil then
        return false, 'display id must be an integer'
    end
    local range = config.CustomIdRange
    if n < range.min or n > range.max then
        return false, ('display id must be between %d and %d'):format(range.min, range.max)
    end
    if n == 0 and not config.AllowZero then
        return false, 'display id 0 is not allowed'
    end
    return true, n
end

function DisplayIds.label(accountId, displayId)
    return tostring(displayId or accountId)
end

function DisplayIds.rangeOverlapsPermanent(config)
    config = config or MPConfig.Identity
    return config.CustomIdRange.max >= config.PermanentIdStart
end

NameStyles = {}

local function fontKeys(config)
    local keys = {}
    for _, font in ipairs(config.Names.Fonts) do
        keys[font.key] = true
    end
    return keys
end

local function cleanText(value, maxChars)
    if value == nil then
        return true, nil
    end
    if type(value) ~= 'string' then
        return false
    end
    local text = MP.util.sanitizeText(value)
    if not text then
        return false
    end
    if text == '' then
        return true, nil
    end
    if utf8.len(text) > maxChars then
        return false
    end
    return true, text
end

function NameStyles.validate(style, config)
    config = config or MPConfig.Identity
    if type(style) ~= 'table' then
        return false, 'invalid style'
    end
    local names = config.Names
    local out = {}
    local ok
    ok, out.name = cleanText(style.name, names.MaxNameLength)
    if not ok then
        return false, ('name must be 1-%d characters'):format(names.MaxNameLength)
    end
    ok, out.prefix = cleanText(style.prefix, names.MaxEmojiLength * 8)
    if not ok then
        return false, ('prefix must be up to %d characters'):format(names.MaxEmojiLength)
    end
    ok, out.suffix = cleanText(style.suffix, names.MaxEmojiLength * 8)
    if not ok then
        return false, ('suffix must be up to %d characters'):format(names.MaxEmojiLength)
    end
    if style.color ~= nil then
        if type(style.color) ~= 'string' or not style.color:match('^#%x%x%x%x%x%x$') then
            return false, 'color must look like #RRGGBB'
        end
        out.color = style.color:upper()
    end
    if style.font ~= nil then
        if not fontKeys(config)[style.font] then
            return false, 'unknown font'
        end
        out.font = style.font
    end
    out.bold = style.bold ~= false
    return true, out
end
