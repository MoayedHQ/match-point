DiscordApi = {}

local SNOWFLAKE = '^%d+$'

function DiscordApi.isSnowflake(value)
    return type(value) == 'string' and #value >= 17 and #value <= 20 and value:match(SNOWFLAKE) ~= nil
end

local function header(headers, name)
    if type(headers) ~= 'table' then
        return nil
    end
    for key, value in pairs(headers) do
        if type(key) == 'string' and key:lower() == name then
            return value
        end
    end
    return nil
end

local function decode(body, decoder)
    if type(body) ~= 'string' or body == '' then
        return nil
    end
    local ok, data = pcall(decoder, body)
    if ok and type(data) == 'table' then
        return data
    end
    return nil
end

local function cleanName(value)
    if type(value) ~= 'string' then
        return nil
    end
    value = value:gsub('[\0-\31\127]', ''):gsub('^%s+', ''):gsub('%s+$', '')
    if value == '' or not utf8.len(value) or utf8.len(value) > 64 then
        return nil
    end
    return value
end

local function cleanHash(value)
    if type(value) ~= 'string' or #value > 64 or not value:match('^a?_?%x+$') then
        return nil
    end
    return value
end

function DiscordApi.profile(data)
    local user = type(data.user) == 'table' and data.user or {}
    return {
        nick = cleanName(data.nick),
        globalName = cleanName(user.global_name),
        username = cleanName(user.username),
        guildAvatar = cleanHash(data.avatar),
        avatar = cleanHash(user.avatar),
    }
end

function DiscordApi.avatarUrl(guildId, discordId, profile, preferGuild)
    if preferGuild ~= false and profile.guildAvatar then
        return ('https://cdn.discordapp.com/guilds/%s/users/%s/avatars/%s.png?size=128'):format(
            guildId,
            discordId,
            profile.guildAvatar
        )
    end
    if profile.avatar then
        return ('https://cdn.discordapp.com/avatars/%s/%s.png?size=128'):format(discordId, profile.avatar)
    end
    return nil
end

function DiscordApi.parseMember(status, body, headers, discordId, decoder)
    local result = { status = 'unavailable', roles = {} }
    local data = decode(body, decoder)

    local remaining = tonumber(header(headers, 'x-ratelimit-remaining'))
    local resetAfter = tonumber(header(headers, 'x-ratelimit-reset-after'))
    if remaining and remaining <= 0 and resetAfter then
        result.blockSeconds = resetAfter
    end

    if status == 200 then
        if not data or type(data.roles) ~= 'table' then
            result.error = 'malformed member payload'
            return result
        end
        if type(data.user) == 'table' and data.user.id ~= nil and data.user.id ~= discordId then
            result.error = 'member id mismatch'
            return result
        end
        local roles = {}
        for i, roleId in ipairs(data.roles) do
            if not DiscordApi.isSnowflake(roleId) then
                result.error = 'malformed role id'
                return result
            end
            roles[i] = roleId
        end
        result.status = 'ok'
        result.roles = roles
        result.profile = DiscordApi.profile(data)
        return result
    end

    if status == 404 then
        local code = data and tonumber(data.code)
        if code == 10004 then
            result.status = 'misconfigured'
            result.error = 'unknown guild'
        else
            result.status = 'not_member'
        end
        return result
    end

    if status == 401 or status == 403 then
        result.status = 'misconfigured'
        result.error = status == 401 and 'invalid bot token' or 'bot lacks access to the guild'
        return result
    end

    if status == 429 then
        local retry = data and tonumber(data.retry_after) or tonumber(header(headers, 'retry-after')) or 5
        result.status = 'rate_limited'
        result.blockSeconds = math.max(retry, 1)
        result.global = data and data.global == true
        result.error = 'rate limited'
        return result
    end

    result.error = status and ('http ' .. tostring(status)) or 'no response'
    return result
end

function DiscordApi.parseRoles(status, body, decoder)
    if status ~= 200 then
        return nil
    end
    local data = decode(body, decoder)
    if type(data) ~= 'table' then
        return nil
    end
    local roles = {}
    for _, role in ipairs(data) do
        if type(role) == 'table' and DiscordApi.isSnowflake(role.id) then
            roles[role.id] = {
                name = cleanName(role.name),
                color = math.tointeger(tonumber(role.color)) or 0,
                position = math.tointeger(tonumber(role.position)) or 0,
            }
        end
    end
    return roles
end

function DiscordApi.topRole(guildRoles, memberRoles, guildId)
    local best, painted
    for _, roleId in ipairs(memberRoles or {}) do
        local role = roleId ~= guildId and guildRoles[roleId]
        if role and role.name then
            if not best or role.position > best.position then
                best = role
            end
            if role.color > 0 and role.color <= 0xFFFFFF and (not painted or role.position > painted.position) then
                painted = role
            end
        end
    end
    if not best then
        return nil
    end
    return { name = best.name, color = painted and ('#%06x'):format(painted.color) or '#b5bac1' }
end
