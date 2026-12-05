local cfg = MPServerConfig.Discord
local OFFICIAL_BASE = 'https://discord.com/api/'

local cache = {}
local inflight = {}
local blockedUntil = 0
local requests = 0
local lastProblem = nil

local guildId = cfg.GuildId
local apiBase = cfg.ApiBase
local cacheSeconds = cfg.ResponseCacheSeconds
local requestTimeout = cfg.RequestTimeout

local function token()
    return GetConvar(cfg.TokenConvar, '')
end

local function configurationProblem()
    if not cfg.Enabled then
        return 'discord integration disabled'
    end
    if not DiscordApi.isSnowflake(guildId) or guildId:match('^0+$') then
        return 'GuildId is not configured'
    end
    if token() == '' then
        return ('convar %s is not set'):format(cfg.TokenConvar)
    end
    if apiBase:sub(1, #OFFICIAL_BASE) ~= OFFICIAL_BASE then
        return 'ApiBase must be https://discord.com/api/...'
    end
    return nil
end

local function report(problem)
    if problem == lastProblem then
        return
    end
    lastProblem = problem
    if problem then
        print(('^1[mp_discord] %s^7'):format(problem))
    end
end

local function request(discordId)
    local p = promise.new()
    local settled = false
    local function settle(result)
        if settled then
            return
        end
        settled = true
        p:resolve(result)
    end
    requests = requests + 1
    local url = ('%s/guilds/%s/members/%s'):format(apiBase, guildId, discordId)
    PerformHttpRequest(
        url,
        function(status, body, headers, errorData)
            if body == nil and type(errorData) == 'string' then
                body = errorData
            end
            settle(DiscordApi.parseMember(status, body, headers, discordId, json.decode))
        end,
        'GET',
        '',
        {
            ['Authorization'] = 'Bot ' .. token(),
            ['User-Agent'] = 'DiscordBot (https://github.com/match-point, 1.0)',
            ['Accept'] = 'application/json',
        }
    )
    SetTimeout(requestTimeout, function()
        settle({ status = 'unavailable', roles = {}, error = 'timeout' })
    end)
    return Citizen.Await(p)
end

local function fetchMember(discordId, force)
    if not DiscordApi.isSnowflake(discordId) then
        return { status = 'invalid', roles = {}, error = 'invalid discord id' }
    end
    local problem = configurationProblem()
    report(problem)
    if problem then
        return { status = 'misconfigured', roles = {}, error = problem }
    end

    local now = os.time()
    local cached = cache[discordId]
    if cached and not force and now - cached.fetchedAt < cacheSeconds then
        return cached
    end

    if inflight[discordId] then
        return Citizen.Await(inflight[discordId])
    end
    if GetGameTimer() < blockedUntil then
        return { status = 'rate_limited', roles = {}, error = 'rate limited' }
    end

    local shared = promise.new()
    inflight[discordId] = shared
    local ok, result = pcall(request, discordId)
    inflight[discordId] = nil
    if not ok then
        result = { status = 'unavailable', roles = {}, error = 'request failed' }
    end

    if result.blockSeconds then
        blockedUntil = math.max(blockedUntil, GetGameTimer() + math.ceil(result.blockSeconds * 1000))
    end
    result.blockSeconds = nil
    result.fetchedAt = os.time()
    if result.status == 'ok' or result.status == 'not_member' then
        cache[discordId] = result
    elseif result.status == 'misconfigured' then
        report(result.error)
    elseif result.error then
        print(('^3[mp_discord] member lookup failed: %s^7'):format(result.error))
    end
    shared:resolve(result)
    return result
end

local guildRoles = nil
local guildRolesAt = 0
local guildRolesLoading = false
local tags = {}
local tagLoading = {}

local function loadGuildRoles()
    if guildRolesLoading or configurationProblem() or GetGameTimer() < blockedUntil then
        return
    end
    guildRolesLoading = true
    local p = promise.new()
    local settled = false
    local function settle(value)
        if settled then
            return
        end
        settled = true
        p:resolve(value)
    end
    PerformHttpRequest(
        ('%s/guilds/%s/roles'):format(apiBase, guildId),
        function(status, body)
            settle({ status = status, body = body })
        end,
        'GET',
        '',
        {
            ['Authorization'] = 'Bot ' .. token(),
            ['User-Agent'] = 'DiscordBot (https://github.com/match-point, 1.0)',
            ['Accept'] = 'application/json',
        }
    )
    SetTimeout(requestTimeout, function()
        settle({ status = 0 })
    end)
    local response = Citizen.Await(p)
    requests = requests + 1
    local parsed = DiscordApi.parseRoles(response.status, response.body, json.decode)
    if parsed then
        guildRoles = parsed
        guildRolesAt = os.time()
    elseif response.status == 429 then
        blockedUntil = math.max(blockedUntil, GetGameTimer() + 10000)
    else
        print(('^3[mp_discord] role list failed: http %s^7'):format(tostring(response.status)))
    end
    guildRolesLoading = false
end

local function rolesFresh()
    return guildRoles and os.time() - guildRolesAt < cfg.RolesCacheSeconds
end

local function refreshTag(discordId)
    if tagLoading[discordId] then
        return
    end
    tagLoading[discordId] = true
    CreateThread(function()
        if not rolesFresh() then
            loadGuildRoles()
        end
        local result = fetchMember(discordId, false)
        if result.status == 'ok' and guildRoles then
            tags[discordId] = { tag = DiscordApi.topRole(guildRoles, result.roles, guildId) or false, at = os.time() }
        elseif result.status == 'not_member' then
            tags[discordId] = { tag = false, at = os.time() }
        end
        tagLoading[discordId] = nil
    end)
end

local function roleTag(discordId)
    if not cfg.ChatRoles or not DiscordApi.isSnowflake(discordId) or configurationProblem() then
        return nil
    end
    local entry = tags[discordId]
    if not entry or os.time() - entry.at >= cfg.TagCacheSeconds then
        refreshTag(discordId)
    end
    return entry and entry.tag or nil
end

local function roleColor(roleId)
    if not DiscordApi.isSnowflake(roleId) or configurationProblem() then
        return nil
    end
    if not rolesFresh() and not guildRolesLoading then
        CreateThread(loadGuildRoles)
    end
    local role = guildRoles and guildRoles[roleId]
    if not role or role.color <= 0 or role.color > 0xFFFFFF then
        return nil
    end
    return ('#%06x'):format(role.color)
end

exports('FetchMember', fetchMember)
exports('GetRoleColor', roleColor)
exports('GetRoleTag', roleTag)
exports('WarmRoleTag', function(discordId)
    if DiscordApi.isSnowflake(discordId) then
        roleTag(discordId)
    end
end)
exports('GetMemberProfile', function(discordId, preferGuildAvatar)
    local result = fetchMember(discordId, false)
    if result.status ~= 'ok' or not result.profile then
        return false, result.status
    end
    local profile = result.profile
    return {
        nick = profile.nick,
        globalName = profile.globalName,
        username = profile.username,
        avatarUrl = DiscordApi.avatarUrl(guildId, discordId, profile, preferGuildAvatar),
    }
end)

exports('IsConfigured', function()
    return configurationProblem() == nil
end)
exports('GetStatus', function()
    return {
        configured = configurationProblem() == nil,
        problem = configurationProblem(),
        rateLimitedFor = math.max(0, blockedUntil - GetGameTimer()),
        requests = requests,
    }
end)

CreateThread(function()
    local problem = configurationProblem()
    report(problem)
    if not problem then
        print(('^2[mp_discord] ready (guild %s)^7'):format(guildId))
    end
end)

CreateThread(function()
    while true do
        Wait(60000)
        local cutoff = os.time() - math.max(cacheSeconds, 60)
        for id, entry in pairs(cache) do
            if entry.fetchedAt < cutoff then
                cache[id] = nil
            end
        end
        local tagCutoff = os.time() - cfg.TagCacheSeconds * 3
        for id, entry in pairs(tags) do
            if entry.at < tagCutoff then
                tags[id] = nil
            end
        end
    end
end)
