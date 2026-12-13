local cfg = MPConfig.Menu
local base = exports.mp_base
local S = MP.schema

local lastTravel = {}
local travelByKey = {}
local travelKeys = {}
for _, entry in ipairs(cfg.Travel) do
    travelByKey[entry.key] = entry
    travelKeys[#travelKeys + 1] = entry.key
end

local function started(name)
    return GetResourceState(name) == 'started'
end

local function busyReason(src)
    if started('mp_ranked') then
        if exports.mp_ranked:IsInMatch(src) then
            return 'in_match'
        end
        if exports.mp_ranked:IsSearching(src) then
            return 'searching'
        end
    end
    if started('mp_jail') and exports.mp_jail:IsJailed(src) then
        return 'jailed'
    end
    if not started('mp_appearance') or not started('mp_spawn') then
        return 'unavailable'
    end
    if exports.mp_appearance:IsEditing(src) or exports.mp_spawn:IsCreating(src) then
        return 'editing'
    end
    if not exports.mp_spawn:IsSpawned(src) then
        return 'not_spawned'
    end
    local ped = GetPlayerPed(src)
    if ped == 0 or GetEntityHealth(ped) <= 100 then
        return 'dead'
    end
    return nil
end

local function avatarOf(src)
    if not started('mp_hud') then
        return nil
    end
    local ok, identity = pcall(function()
        return exports.mp_hud:GetIdentity(src)
    end)
    if not ok or type(identity) ~= 'table' or identity.source ~= 'discord' or type(identity.avatar) ~= 'string' then
        return nil
    end
    return identity.avatar
end

MP.callback.register('mp_menu:open', { rate = { 6, 1 } }, function(src)
    local label = started('mp_identity') and exports.mp_identity:GetLabel(src) or nil
    return true,
        {
            name = GetPlayerName(src) or 'Player',
            id = label or tostring(base:GetAccountId(src) or src),
            online = #GetPlayers(),
            staff = base:HasPermission(src, 'admin.menu') == true,
            avatar = avatarOf(src),
            profile = started('mp_ranked') and exports.mp_ranked:GetProfile(src) or nil,
            shop = started('mp_shop') and exports.mp_shop:Summary(src) or nil,
        }
end)

MP.callback.register('mp_menu:wardrobe', { rate = { 3, 0.5 } }, function(src)
    local reason = busyReason(src)
    if reason then
        return false, reason
    end
    if exports.mp_spawn:GetZone(src) then
        return false, 'in_zone'
    end
    if not exports.mp_appearance:StartEditor(src, { firstTime = false }) then
        return false, 'unavailable'
    end
    return true
end)

MP.callback.register('mp_menu:travel', {
    rate = { 3, 0.5 },
    schema = { S.object({ key = S.enum(travelKeys), bucket = S.optional(S.int(1, 100000)) }) },
}, function(src, data)
    local reason = busyReason(src)
    if reason then
        return false, reason
    end
    local now = os.time()
    if now - (lastTravel[src] or 0) < cfg.TravelCooldown then
        return false, 'cooldown'
    end
    local entry = travelByKey[data.key]
    if entry.zone then
        local ok, err = exports.mp_spawn:EnterZone(src, entry.zone, data.bucket)
        if not ok then
            return false, err or 'unavailable'
        end
        lastTravel[src] = now
        return true
    end
    lastTravel[src] = now
    if not exports.mp_spawn:Respawn(src, entry.point) then
        return false, 'unavailable'
    end
    return true
end)

MP.callback.register('mp_menu:leave', { rate = { 2, 0.5 } }, function(src)
    DropPlayer(src, MPConfig.Core.ServerName ~= '' and ('You left ' .. MPConfig.Core.ServerName .. '.') or 'You left the server.')
    return true
end)

AddEventHandler('mp:playerSpawned', function(src, _, customize)
    if not customize then
        TriggerClientEvent('mp_menu:hint', src)
    end
end)

AddEventHandler('mp_appearance:saved', function(src, _, firstTime)
    if firstTime then
        TriggerClientEvent('mp_menu:hint', src)
    end
end)

AddEventHandler('mp:playerUnloaded', function(src)
    lastTravel[src] = nil
end)
