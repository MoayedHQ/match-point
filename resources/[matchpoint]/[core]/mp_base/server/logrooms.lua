local cfg = MPServerConfig.Logs
local discord = MPServerConfig.Discord

local BRAND = MPConfig.Core.ServerName ~= '' and MPConfig.Core.ServerName or 'Server'
local CATEGORY_NAME = BRAND .. ' Logs'
local WEBHOOK_NAME = BRAND
local TYPE_TEXT, TYPE_CATEGORY = 0, 4
local VIEW_CHANNEL, MANAGE_CHANNELS, MANAGE_WEBHOOKS = 1024, 16, 536870912
local MAX_ATTEMPTS = 5

local busy = false

local function say(text, color)
    print(('%s[mp_base] %s^7'):format(color or '^5', text))
end

local function request(method, path, body)
    local token = GetConvar(discord.TokenConvar, '')
    for _ = 1, MAX_ATTEMPTS do
        local pending = promise.new()
        PerformHttpRequest(
            discord.ApiBase .. path,
            function(status, text, _, failure)
                pending:resolve({ status = tonumber(status) or 0, text = text or failure or '' })
            end,
            method,
            body and json.encode(body) or '',
            {
                ['Authorization'] = 'Bot ' .. token,
                ['Content-Type'] = 'application/json',
            }
        )
        local result = Citizen.Await(pending)
        if result.status ~= 429 then
            local ok, data = pcall(json.decode, result.text)
            return result.status, ok and data or nil
        end
        Wait(2500)
    end
    return 429, nil
end

local function fail(step, status)
    local hint = ''
    if status == 401 then
        hint = ' (the bot token is wrong)'
    elseif status == 403 then
        hint = ' (give the bot the Manage Channels and Manage Webhooks permissions)'
    elseif status == 404 then
        hint = ' (the bot is not in the guild, or mp_discord_guild is wrong)'
    elseif status == 429 then
        hint = ' (Discord is rate limiting, try again in a minute)'
    end
    say(('Could not %s: HTTP %s%s'):format(step, status, hint), '^1')
    return false
end

local function findChannel(list, name, kind, parent)
    for _, item in ipairs(list) do
        if item.type == kind and item.name == name and (not parent or item.parent_id == parent) then
            return item
        end
    end
    return nil
end

local function ensureCategory(guildId, list, botId)
    local existing = findChannel(list, CATEGORY_NAME, TYPE_CATEGORY)
    if existing then
        return existing.id
    end
    local status, created = request('POST', ('/guilds/%s/channels'):format(guildId), {
        name = CATEGORY_NAME,
        type = TYPE_CATEGORY,
        permission_overwrites = {
            { id = guildId, type = 0, deny = tostring(VIEW_CHANNEL) },
            { id = botId, type = 1, allow = tostring(VIEW_CHANNEL | MANAGE_CHANNELS | MANAGE_WEBHOOKS) },
        },
    })
    if status ~= 201 or type(created) ~= 'table' then
        return nil, status
    end
    return created.id
end

local function ensureRoom(guildId, list, parent, name)
    local existing = findChannel(list, name, TYPE_TEXT, parent)
    if existing then
        return existing.id, false
    end
    local status, created = request('POST', ('/guilds/%s/channels'):format(guildId), {
        name = name,
        type = TYPE_TEXT,
        parent_id = parent,
    })
    if status ~= 201 or type(created) ~= 'table' then
        return nil, status
    end
    return created.id, true
end

local function ensureWebhook(channelId)
    local status, hooks = request('GET', ('/channels/%s/webhooks'):format(channelId))
    if status ~= 200 or type(hooks) ~= 'table' then
        return nil, status
    end
    for _, hook in ipairs(hooks) do
        if hook.name == WEBHOOK_NAME and type(hook.token) == 'string' then
            return ('https://discord.com/api/webhooks/%s/%s'):format(hook.id, hook.token)
        end
    end
    local created
    status, created = request('POST', ('/channels/%s/webhooks'):format(channelId), { name = WEBHOOK_NAME })
    if status ~= 200 or type(created) ~= 'table' or type(created.token) ~= 'string' then
        return nil, status
    end
    return ('https://discord.com/api/webhooks/%s/%s'):format(created.id, created.token)
end

local function categoryKeys()
    local keys = {}
    for key in pairs(cfg.Categories) do
        keys[#keys + 1] = key
    end
    table.sort(keys)
    return keys
end

local function build()
    local guildId = discord.GuildId
    if GetConvar(discord.TokenConvar, '') == '' or guildId == '' then
        return say('Set mp_discord_bot_token and mp_discord_guild first.', '^1')
    end

    local status, me = request('GET', '/users/@me')
    if status ~= 200 or type(me) ~= 'table' then
        return fail('sign in as the bot', status)
    end
    local list
    status, list = request('GET', ('/guilds/%s/channels'):format(guildId))
    if status ~= 200 or type(list) ~= 'table' then
        return fail('read the guild channels', status)
    end
    local parent, problem = ensureCategory(guildId, list, me.id)
    if not parent then
        return fail('create the log category', problem)
    end

    local made, linked = 0, 0
    for _, key in ipairs(categoryKeys()) do
        local roomId, created = ensureRoom(guildId, list, parent, key)
        if not roomId then
            return fail(('create the #%s room'):format(key), created)
        end
        if created then
            made = made + 1
        end
        local url, hookProblem = ensureWebhook(roomId)
        if not url then
            return fail(('create the webhook for #%s'):format(key), hookProblem)
        end
        DiscordLog.assign(key, url)
        linked = linked + 1
        say(('#%s is ready'):format(key))
        Wait(400)
    end
    say(('Done. %d rooms created, %d rooms linked to the logs.'):format(made, linked), '^2')
    DiscordLog.event('system', 'Log rooms linked', {
        { name = 'Rooms', value = tostring(linked), inline = true },
        { name = 'Created now', value = tostring(made), inline = true },
    })
end

local function start()
    if busy then
        return false
    end
    busy = true
    CreateThread(function()
        local ok, err = pcall(build)
        busy = false
        if not ok then
            say(('Building the log rooms failed: %s'):format(tostring(err)), '^1')
        end
    end)
    return true
end

RegisterCommand('buildrooms', function(rawSource, args)
    if rawSource ~= 0 then
        return
    end
    if args[1] == 'clear' then
        for _, key in ipairs(categoryKeys()) do
            DiscordLog.assign(key, nil)
        end
        return say('Saved log rooms cleared. Logs use the webhooks from cfg/secrets.cfg again.', '^2')
    end
    if not start() then
        say('Already building the log rooms.', '^3')
    end
end, true)
