local cfg = MPConfig.Hud
local base = exports.mp_base

local ONLINE_KEY = 'mp:online'
local identities = {}

local function discordIdOf(src)
    for _, identifier in ipairs(base:GetIdentifiers(src) or {}) do
        local id = identifier:match('^discord:(%d+)$')
        if id then
            return id
        end
    end
    return nil
end

local function fallbackName(src)
    local player = base:GetPlayer(src)
    return player and player.name or 'UNKNOWN'
end

local function resolve(src)
    local accountId = base:GetAccountId(src)
    if not accountId then
        return
    end

    local profile
    local discordId = cfg.Discord.Enabled and discordIdOf(src) or nil
    if discordId and GetResourceState('mp_discord') == 'started' then
        local ok, result = pcall(function()
            return exports.mp_discord:GetMemberProfile(discordId, cfg.Discord.PreferGuildAvatar)
        end)
        if ok and type(result) == 'table' then
            profile = result
        end
    end

    if base:GetAccountId(src) ~= accountId then
        return
    end

    local name = profile and ((cfg.Discord.UseGuildNickname and profile.nick) or profile.globalName or profile.username)
        or nil
    local avatar = profile and cfg.Discord.UseDiscordAvatar and profile.avatarUrl or nil
    local identity = {
        displayName = name or fallbackName(src),
        avatar = avatar or cfg.Avatar.Fallback,
        source = profile and 'discord' or 'fallback',
    }
    identities[src] = identity
    base:SetAvatar(src, identity.source == 'discord' and avatar or nil)
    TriggerClientEvent('mp_hud:identity', src, identity)
end

local function publishOnline()
    GlobalState[ONLINE_KEY] = #base:GetLoadedPlayers()
end

exports('GetIdentity', function(src)
    return identities[src]
end)

AddEventHandler('mp:playerReady', function(src)
    publishOnline()
    CreateThread(function()
        resolve(src)
    end)
end)

AddEventHandler('mp:playerUnloaded', function(src)
    identities[src] = nil
    SetTimeout(0, publishOnline)
end)

MP.net.on('mp_hud:requestIdentity', { rate = { 2, 0.05 } }, function(src)
    if identities[src] then
        TriggerClientEvent('mp_hud:identity', src, identities[src])
        return
    end
    resolve(src)
end)

CreateThread(function()
    if not MP.awaitBase() then
        return
    end
    publishOnline()
    for _, player in ipairs(base:GetLoadedPlayers()) do
        CreateThread(function()
            resolve(player.src)
        end)
    end
end)
