DiscordLog = {}

local cfg = MPServerConfig.Logs
local CHAT_INTERVAL = 6 * 3600 * 1000
local URL_PATTERNS = {
    '^https://discord%.com/api/webhooks/',
    '^https://discordapp%.com/api/webhooks/',
    '^https://canary%.discord%.com/api/webhooks/',
    '^https://ptb%.discord%.com/api/webhooks/',
}
local MAX_FIELD = 1000
local MAX_DESCRIPTION = 3900
local MAX_MESSAGE_CHARS = 5500
local MAX_FIELDS = 12

local KVP_PREFIX = 'logs:webhook:'

local channels = {}
local running = false

local function validUrl(url)
    for _, pattern in ipairs(URL_PATTERNS) do
        if url:match(pattern) then
            return true
        end
    end
    return false
end

local function resolveUrl(category)
    local url = GetConvar(cfg.WebhookConvar .. '_' .. category, '')
    if url == '' then
        url = GetResourceKvpString(KVP_PREFIX .. category) or ''
    end
    if url == '' then
        url = GetConvar(cfg.WebhookConvar, '')
    end
    return validUrl(url) and url or nil
end

local function channel(category)
    local entry = channels[category]
    if entry then
        return entry
    end
    entry = { url = resolveUrl(category), queue = {}, sending = false, holdUntil = 0 }
    channels[category] = entry
    return entry
end

function DiscordLog.assign(category, url)
    if url and validUrl(url) then
        SetResourceKvp(KVP_PREFIX .. category, url)
    else
        DeleteResourceKvp(KVP_PREFIX .. category)
    end
    local entry = channels[category]
    if entry then
        entry.url = resolveUrl(category)
    end
end

local function escape(text)
    return (tostring(text or ''):gsub('[\\`*_~|><%[%]%(%)]', '\\%0'))
end

local function clip(text, limit)
    text = tostring(text or '')
    local length = utf8.len(text)
    if not length or length <= limit then
        return text
    end
    return text:sub(1, utf8.offset(text, limit) - 1) .. '...'
end

local function isoTime()
    return os.date('!%Y-%m-%dT%H:%M:%SZ')
end

local function enqueue(category, item)
    if not cfg.Enabled then
        return
    end
    local entry = channel(category)
    if not entry.url then
        return
    end
    if #entry.queue >= cfg.QueueLimit then
        table.remove(entry.queue, 1)
    end
    entry.queue[#entry.queue + 1] = item
end

local function footer(category, reference)
    local info = cfg.Categories[category]
    local parts = { MPConfig.Core.ServerName, info and info.label or category }
    if reference then
        parts[#parts + 1] = reference
    end
    return { text = table.concat(parts, '  |  ') }
end

local function field(name, value, inline)
    return { name = name, value = clip(value == '' and 'None' or value, MAX_FIELD), inline = inline == true }
end

function DiscordLog.event(category, title, fields, reference)
    local info = cfg.Categories[category] or cfg.Categories.system
    local list = {}
    for i, item in ipairs(fields or {}) do
        if i > MAX_FIELDS then
            break
        end
        list[i] = field(escape(item.name), escape(item.value), item.inline)
    end
    enqueue(category, {
        embed = {
            title = clip(title, 200),
            color = info.color,
            fields = list,
            footer = footer(category, reference),
            timestamp = isoTime(),
        },
    })
end

function DiscordLog.line(category, text)
    enqueue(category, { line = ('`%s`  %s'):format(os.date('%H:%M:%S'), clip(text, 900)) })
end

function DiscordLog.plain(category, text)
    DiscordLog.line(category, escape(text))
end

local function person(name, accountId, suffix)
    local text = ('**%s**'):format(escape(name or 'Unknown'))
    if accountId then
        text = ('%s  `#%s`'):format(text, accountId)
    end
    if suffix and suffix ~= '' then
        text = ('%s  %s'):format(text, escape(suffix))
    end
    return text
end

function DiscordLog.connection(joined, session, reason)
    local text = person(session.name, session.accountId)
    if joined then
        DiscordLog.line('connections', text .. '  joined')
    else
        local detail = reason and tostring(reason) ~= '' and ('  left: %s'):format(escape(clip(reason, 120)))
            or '  left'
        DiscordLog.line('connections', text .. detail)
    end
end

local function routeOf(action)
    for _, route in ipairs(cfg.Routes) do
        if action:sub(1, #route.prefix) == route.prefix then
            return route.category
        end
    end
    return 'system'
end

local function prettify(key)
    local text = tostring(key):gsub('(%l)(%u)', '%1 %2'):gsub('[_%.]', ' ')
    return text:sub(1, 1):upper() .. text:sub(2):lower()
end

local function formatValue(key, value)
    if type(value) == 'table' then
        local ok, encoded = pcall(json.encode, value)
        return ok and encoded or 'Unavailable'
    end
    if type(value) == 'boolean' then
        return value and 'Yes' or 'No'
    end
    if key == 'duration' and math.type(value) == 'integer' then
        return MP.time.formatDuration(value)
    end
    return tostring(value)
end

local function titleOf(action)
    if cfg.Titles[action] then
        return cfg.Titles[action]
    end
    if action:sub(1, 8) == 'command.' then
        return ('Command used: /%s'):format(action:sub(9))
    end
    return prettify(action)
end

local function sourceLabel(actorSrc)
    if not actorSrc or actorSrc == 0 then
        return 'Console'
    end
    if actorSrc == -1 then
        return 'System'
    end
    return 'In game'
end

local function muted(action)
    for _, prefix in ipairs(cfg.Muted or {}) do
        if action:sub(1, #prefix) == prefix then
            return true
        end
    end
    return false
end

function DiscordLog.audit(actorSrc, action, targetAccountId, details, actorId, actorName)
    if not cfg.Enabled or muted(tostring(action)) then
        return
    end
    local category = routeOf(action)
    if not channel(category).url then
        return
    end
    local source = sourceLabel(actorSrc)
    CreateThread(function()
        local fields = {
            { name = 'By', value = actorId and ('%s  #%s'):format(actorName, actorId) or actorName, inline = true },
            { name = 'Source', value = source, inline = true },
        }
        if targetAccountId then
            local src = Players.sourceOf(targetAccountId)
            local session = src and Players.get(src)
            local account = not session and Accounts.get(targetAccountId) or nil
            local name = session and session.name or (account and account.name) or 'Unknown'
            fields[#fields + 1] = { name = 'Player', value = ('%s  #%s'):format(name, targetAccountId), inline = true }
        end
        local reference = nil
        if type(details) == 'table' then
            reference = details.punishmentId and ('Case %s'):format(details.punishmentId) or nil
            local keys = {}
            for key in pairs(details) do
                if key ~= 'punishmentId' and key ~= 'reason' and not cfg.HiddenKeys[key] then
                    keys[#keys + 1] = tostring(key)
                end
            end
            table.sort(keys)
            for _, key in ipairs(keys) do
                local value = formatValue(key, details[key])
                fields[#fields + 1] = { name = prettify(key), value = value, inline = #value <= 28 }
            end
            if details.reason then
                fields[#fields + 1] = { name = 'Reason', value = formatValue('reason', details.reason) }
            end
        end
        DiscordLog.event(category, titleOf(action), fields, reference)
    end)
end

function DiscordLog.chat(entry)
    if type(entry) ~= 'table' or type(entry.text) ~= 'string' then
        return
    end
    local kind = entry.kind == 'command' and 'command' or (entry.kind == 'system' and 'system' or 'chat')
    MySQL.insert('INSERT INTO mp_chat_logs (kind, account_id, name, label, role, message) VALUES (?, ?, ?, ?, ?, ?)', {
        kind,
        entry.accountId,
        clip(entry.name, 60),
        entry.label and clip(entry.label, 30) or nil,
        entry.role and clip(entry.role, 60) or nil,
        clip(entry.text, 240),
    })
    local tag = kind == 'command' and 'Command' or (kind == 'system' and 'System' or nil)
    local text = person(entry.name, entry.accountId, entry.role)
    if tag then
        text = ('%s  %s'):format(tag, text)
    end
    DiscordLog.line('chat', ('%s\n%s'):format(text, escape(entry.text)))
end

function DiscordLog.chatQuery(filters)
    local where, params = {}, {}
    if filters.query then
        local pattern = '%' .. filters.query:gsub('[\\%%_]', '\\%0') .. '%'
        where[#where + 1] = '(name LIKE ? OR message LIKE ?)'
        params[#params + 1] = pattern
        params[#params + 1] = pattern
    end
    if filters.kind then
        where[#where + 1] = 'kind = ?'
        params[#params + 1] = filters.kind
    end
    if filters.accountId then
        where[#where + 1] = 'account_id = ?'
        params[#params + 1] = filters.accountId
    end
    if filters.beforeId then
        where[#where + 1] = 'id < ?'
        params[#params + 1] = filters.beforeId
    end
    local sql =
        'SELECT id, kind, account_id AS accountId, name, label, role, message, UNIX_TIMESTAMP(created_at) * 1000 AS createdAt FROM mp_chat_logs'
    if #where > 0 then
        sql = sql .. ' WHERE ' .. table.concat(where, ' AND ')
    end
    params[#params + 1] = 60
    return DB.query(sql .. ' ORDER BY id DESC LIMIT ?', params)
end

local function buildMessage(category, entry)
    local info = cfg.Categories[category] or cfg.Categories.system
    local embeds, taken, chars = {}, 0, 0
    local lines, size = {}, 0
    local function closeLines()
        if #lines == 0 then
            return
        end
        embeds[#embeds + 1] = {
            title = info.label,
            description = table.concat(lines, '\n\n'),
            color = info.color,
            footer = footer(category),
            timestamp = isoTime(),
        }
        chars = chars + size
        lines, size = {}, 0
    end
    for _, item in ipairs(entry.queue) do
        if #embeds >= cfg.MaxEmbedsPerMessage then
            break
        end
        if item.line then
            if #lines >= cfg.MaxLinesPerEmbed or size + #item.line > MAX_DESCRIPTION then
                closeLines()
            end
            if #embeds >= cfg.MaxEmbedsPerMessage or chars + size + #item.line > MAX_MESSAGE_CHARS then
                break
            end
            lines[#lines + 1] = item.line
            size = size + #item.line + 2
        else
            closeLines()
            local weight = #json.encode(item.embed)
            if #embeds >= cfg.MaxEmbedsPerMessage or (#embeds > 0 and chars + weight > MAX_MESSAGE_CHARS) then
                break
            end
            embeds[#embeds + 1] = item.embed
            chars = chars + weight
        end
        taken = taken + 1
    end
    closeLines()
    return embeds, taken
end

local function send(category, entry)
    local embeds, taken = buildMessage(category, entry)
    if #embeds == 0 then
        return
    end
    entry.sending = true
    local body = json.encode({ embeds = embeds, allowed_mentions = { parse = {} } })
    PerformHttpRequest(entry.url, function(status, response, headers)
        entry.sending = false
        if status >= 200 and status < 300 then
            entry.retries = 0
            for _ = 1, taken do
                table.remove(entry.queue, 1)
            end
            return
        end
        entry.retries = (entry.retries or 0) + 1
        local wait = 5000
        if status == 429 then
            local ok, parsed = pcall(json.decode, response or '')
            local seconds = ok and type(parsed) == 'table' and tonumber(parsed.retry_after) or 5
            wait = math.ceil(seconds * 1000) + 250
            entry.retries = 0
        end
        entry.holdUntil = GetGameTimer() + wait
        if entry.retries >= cfg.MaxRetries then
            print(('^3[mp_base] discord log %s dropped a batch, status %s^7'):format(category, tostring(status)))
            entry.retries = 0
            for _ = 1, taken do
                table.remove(entry.queue, 1)
            end
        end
    end, 'POST', body, { ['Content-Type'] = 'application/json' })
end

function DiscordLog.start()
    if running then
        return
    end
    running = true
    CreateThread(function()
        while true do
            Wait(cfg.FlushMs)
            local now = GetGameTimer()
            for category, entry in pairs(channels) do
                if entry.url and not entry.sending and now >= entry.holdUntil and #entry.queue > 0 then
                    send(category, entry)
                end
            end
        end
    end)
    CreateThread(function()
        while true do
            MySQL.update(
                'DELETE FROM mp_chat_logs WHERE created_at < NOW() - INTERVAL ? DAY',
                { cfg.ChatRetentionDays }
            )
            Wait(CHAT_INTERVAL)
        end
    end)
end
