local cfg = MPConfig.Chat
local base = exports.mp_base
local S = MP.schema
local util = MP.util

local RECENT_LIMIT = 300
local BLOCK_LIMIT = 100
local MUTE_RECHECK = 60

local sequence = 0
local recent = {}
local recentOrder = {}
local blocks = {}
local blockersOf = {}
local mutes = {}
local ready = false

local function started(name)
    return GetResourceState(name) == 'started'
end

local function discordIdOf(src)
    for _, identifier in ipairs(base:GetIdentifiers(src) or {}) do
        local id = identifier:match('^discord:(%d+)$')
        if id then
            return id
        end
    end
    return nil
end

local function discordTag(src)
    if not started('mp_discord') then
        return nil
    end
    local discordId = discordIdOf(src)
    if not discordId then
        return nil
    end
    local ok, tag = pcall(function()
        return exports.mp_discord:GetRoleTag(discordId)
    end)
    if ok and type(tag) == 'table' then
        return tag
    end
    return nil
end

local function remember(id, entry)
    recent[id] = entry
    recentOrder[#recentOrder + 1] = id
    if #recentOrder > RECENT_LIMIT then
        recent[table.remove(recentOrder, 1)] = nil
    end
end

local function nextId()
    sequence = sequence + 1
    return sequence
end

local function broadcast(message)
    message.id = nextId()
    TriggerClientEvent('mp_chat:message', -1, message)
end

local function deliver(message, senderAccount)
    local blockers = blockersOf[senderAccount]
    if not blockers or next(blockers) == nil then
        TriggerClientEvent('mp_chat:message', -1, message)
        return
    end
    for _, player in ipairs(GetPlayers()) do
        local target = tonumber(player)
        if not blockers[target] then
            TriggerClientEvent('mp_chat:message', target, message)
        end
    end
end

local function blockList(src)
    local list = {}
    for accountId, name in pairs(blocks[src] or {}) do
        list[#list + 1] = { id = accountId, name = name }
    end
    table.sort(list, function(a, b)
        return a.name:lower() < b.name:lower()
    end)
    return list
end

local function setBlock(src, accountId, name)
    blocks[src] = blocks[src] or {}
    blocks[src][accountId] = name
    blockersOf[accountId] = blockersOf[accountId] or {}
    blockersOf[accountId][src] = true
end

local function clearBlock(src, accountId)
    if blocks[src] then
        blocks[src][accountId] = nil
    end
    local set = blockersOf[accountId]
    if set then
        set[src] = nil
        if next(set) == nil then
            blockersOf[accountId] = nil
        end
    end
end

local function unloadBlocks(src)
    for accountId in pairs(blocks[src] or {}) do
        clearBlock(src, accountId)
    end
    blocks[src] = nil
end

local function loadBlocks(src, accountId)
    if not ready or math.type(accountId) ~= 'integer' then
        return
    end
    local rows = DB.query(
        'SELECT blocked_id, blocked_name FROM mp_chat_blocks WHERE account_id = ? LIMIT ?',
        { accountId, BLOCK_LIMIT }
    )
    if not rows or base:GetAccountId(src) ~= accountId then
        return
    end
    unloadBlocks(src)
    blocks[src] = {}
    for _, row in ipairs(rows) do
        setBlock(src, row.blocked_id, row.blocked_name)
    end
end

local function muteOf(accountId)
    local now = os.time()
    local cached = mutes[accountId]
    if cached and now < cached.checkAt then
        if cached.untilAt and now < cached.untilAt then
            return cached.untilAt - now
        end
        if not cached.untilAt then
            return nil
        end
    end
    if not started('mp_punishments') then
        return nil
    end
    local active = exports.mp_punishments:GetActiveMute(accountId)
    if active == nil then
        return nil
    end
    if active then
        mutes[accountId] =
            { untilAt = now + active.remaining, checkAt = now + math.min(MUTE_RECHECK, active.remaining) }
        return active.remaining
    end
    mutes[accountId] = { checkAt = now + MUTE_RECHECK }
    return nil
end

AddEventHandler('mp_punishments:muted', function(accountId, _, seconds)
    local now = os.time()
    mutes[accountId] = { untilAt = now + seconds, checkAt = now + math.min(MUTE_RECHECK, seconds) }
end)

AddEventHandler('mp_punishments:revoked', function(_, kind, accountId)
    if kind == 'mute' then
        mutes[accountId] = nil
    end
end)

AddEventHandler('mp:playerLoaded', function(src, accountId)
    loadBlocks(src, accountId)
    discordTag(src)
end)

AddEventHandler('mp:playerUnloaded', function(src, accountId)
    unloadBlocks(src)
    if accountId then
        mutes[accountId] = nil
    end
end)

MP.callback.register('mp_chat:send', {
    rate = { 4, 1 },
    schema = { S.object({ text = S.string(1, cfg.MaxLength) }) },
}, function(src, data)
    local text = util.sanitizeText(data.text, cfg.MaxLength)
    if not text or text == '' then
        return false, 'empty'
    end
    local accountId = base:GetAccountId(src)
    if not accountId then
        return false, 'loading'
    end
    local muted = muteOf(accountId)
    if muted then
        return false, 'muted', muted
    end
    local role = base:GetPlayerRoleInfo(src)
    local identity = started('mp_hud') and exports.mp_hud:GetIdentity(src) or nil
    local name = identity and identity.displayName or util.sanitizeText(GetPlayerName(src) or 'Player', 32)
    local label = started('mp_identity') and exports.mp_identity:GetLabel(src) or tostring(src)
    local rank = role and role.priority > 0 and role.label or nil
    local rankColor = rank and role.color or nil
    local tag = discordTag(src)
    if tag then
        rank, rankColor = tag.name, tag.color
    end
    local style = started('mp_shop') and exports.mp_shop:GetEquipped(src, 'chat') or nil
    local id = nextId()
    remember(id, { accountId = accountId, name = name, text = text })
    deliver({
        id = id,
        src = src,
        text = text,
        name = name,
        avatar = identity and identity.avatar or nil,
        label = label,
        role = rank,
        roleColor = rankColor,
        nameColor = style and style.color or nil,
    }, accountId)
    base:LogChat({ kind = 'chat', accountId = accountId, name = name, label = label, role = rank, text = text })
    return true
end)

MP.callback.register('mp_chat:session', { rate = { 3, 1 } }, function(src)
    local list = {}
    for _, command in ipairs(cfg.Commands) do
        if not command.permission or base:HasPermission(src, command.permission) then
            list[#list + 1] = { name = command.name, args = command.args, description = command.description }
        end
    end
    return true,
        {
            commands = list,
            blocks = blockList(src),
            perms = {
                warn = base:HasPermission(src, 'player.warn'),
                mute = base:HasPermission(src, 'player.mute'),
                ban = base:HasPermission(src, 'player.ban'),
                delete = base:HasPermission(src, 'chat.delete'),
            },
        }
end)

local function removeMessage(id)
    recent[id] = nil
    for i, value in ipairs(recentOrder) do
        if value == id then
            table.remove(recentOrder, i)
            break
        end
    end
    TriggerClientEvent('mp_chat:remove', -1, { id })
end

MP.callback.register('mp_chat:moderate', {
    rate = { 3, 1 },
    schema = {
        S.object({
            id = S.int(1, 2147483647),
            action = S.enum({ 'warn', 'mute', 'ban', 'delete' }),
            reason = S.optional(S.string(0, 200)),
            duration = S.optional(S.string(1, 16)),
        }),
    },
}, function(src, data)
    local entry = recent[data.id]
    if not entry then
        return false, 'message_gone'
    end
    if data.action == 'delete' then
        if not base:HasPermission(src, 'chat.delete') then
            return false, 'forbidden'
        end
        if entry.accountId ~= base:GetAccountId(src) then
            local allowed, why = base:CanTargetAccount(src, entry.accountId)
            if not allowed then
                return false, why
            end
        end
        removeMessage(data.id)
        base:Audit(src, 'chat.delete', entry.accountId, { text = entry.text })
        return true
    end
    if not started('mp_punishments') then
        return false, 'unavailable'
    end
    local punish = exports.mp_punishments
    local reason = data.reason or ''
    if data.action == 'warn' then
        return punish:Warn(src, entry.accountId, reason)
    end
    local ok, duration = MP.time.parseDuration(data.duration)
    if not ok then
        return false, 'invalid duration'
    end
    if data.action == 'mute' then
        if not duration then
            return false, 'invalid duration'
        end
        return punish:Mute(src, entry.accountId, duration, reason)
    end
    return punish:Ban(src, entry.accountId, duration, reason)
end)

MP.callback.register('mp_chat:block', {
    rate = { 3, 1 },
    schema = { S.object({ id = S.int(1, 2147483647) }) },
}, function(src, data)
    local accountId = base:GetAccountId(src)
    local entry = recent[data.id]
    if not accountId or not blocks[src] then
        return false, 'loading'
    end
    if not entry then
        return false, 'message_gone'
    end
    if entry.accountId == accountId then
        return false, 'cannot_block_self'
    end
    if not blocks[src][entry.accountId] then
        local count = 0
        for _ in pairs(blocks[src]) do
            count = count + 1
        end
        if count >= BLOCK_LIMIT then
            return false, 'blocks_full'
        end
        local done = DB.update(
            [[
            INSERT INTO mp_chat_blocks (account_id, blocked_id, blocked_name) VALUES (?, ?, ?)
            ON DUPLICATE KEY UPDATE blocked_name = VALUES(blocked_name)
        ]],
            { accountId, entry.accountId, entry.name }
        )
        if done == nil then
            return false, 'database_error'
        end
        setBlock(src, entry.accountId, entry.name)
    end
    local hidden = {}
    for _, id in ipairs(recentOrder) do
        if recent[id] and recent[id].accountId == entry.accountId then
            hidden[#hidden + 1] = id
        end
    end
    return true, { blocks = blockList(src), hidden = hidden }
end)

MP.callback.register('mp_chat:unblock', {
    rate = { 4, 1 },
    schema = { S.object({ id = S.int(1, 2147483647) }) },
}, function(src, data)
    local accountId = base:GetAccountId(src)
    if not accountId or not blocks[src] then
        return false, 'loading'
    end
    if not blocks[src][data.id] then
        return false, 'not_blocked'
    end
    local done = DB.update('DELETE FROM mp_chat_blocks WHERE account_id = ? AND blocked_id = ?', { accountId, data.id })
    if done == nil then
        return false, 'database_error'
    end
    clearBlock(src, data.id)
    return true, blockList(src)
end)

exports('Announce', function(text)
    if type(text) ~= 'string' then
        return false
    end
    local clean = util.sanitizeText(text, cfg.MaxLength)
    broadcast({ text = clean, system = true, name = 'SERVER' })
    base:LogChat({ kind = 'system', name = 'Server', text = clean })
    return true
end)

CreateThread(function()
    if not MP.awaitBase() then
        return
    end
    local ok, err = base:SchemaReady()
    if not ok then
        print(('^1[mp_chat] database not ready: %s^7'):format(tostring(err)))
        return
    end
    ready = true
    for _, player in ipairs(base:GetLoadedPlayers()) do
        loadBlocks(player.src, base:GetAccountId(player.src))
    end
end)
