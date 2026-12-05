local cfg = MPConfig.Spawn
local DEFAULT_BUCKET = MPConfig.Core.DefaultBucket
local base = exports.mp_base

local pendingSpawn = {}
local spawned = {}
local creating = {}
local respawnRefusals = {}

local function started(name)
    return GetResourceState(name) == 'started'
end

local function choosePoint(accountId)
    local points = cfg.Points
    local point = cfg.Selection == 'random' and points[math.random(1, #points)] or points[1]
    return { x = point.x, y = point.y, z = point.z, heading = point.heading or 0.0 }
end

local function loadAppearance(accountId)
    if not started('mp_appearance') then
        return false
    end
    for attempt = 1, 3 do
        local data = exports.mp_appearance:GetAppearance(accountId)
        if data ~= nil then
            return data
        end
        Wait(1000 * attempt)
    end
    return nil
end

AddEventHandler('mp:playerReady', function(src, accountId)
    local appearance = loadAppearance(accountId)
    if not base:IsLoaded(src) then
        return
    end
    if appearance == nil then
        DropPlayer(src, 'Failed to load your character. Please reconnect.')
        return
    end

    local customize = appearance == false and started('mp_appearance')
    local creation = cfg.CreationPoint
    local point = customize
            and creation
            and { x = creation.x, y = creation.y, z = creation.z, heading = creation.heading or 0.0 }
        or choosePoint(accountId)
    if customize then
        local bucket = cfg.CreationBucketBase + src
        creating[src] = bucket
        SetPlayerRoutingBucket(src, bucket)
    else
        SetPlayerRoutingBucket(src, DEFAULT_BUCKET)
    end

    spawned[src] = true
    pendingSpawn[src] = { point = point, customize = customize, accountId = accountId }
    TriggerClientEvent('mp_spawn:spawn', src, {
        point = point,
        appearance = appearance or nil,
        customize = customize,
    })
end)

MP.net.on('mp_spawn:spawned', { rate = { 3, 0.5 } }, function(src)
    local entry = pendingSpawn[src]
    if not entry then
        return
    end
    pendingSpawn[src] = nil
    if entry.customize then
        exports.mp_appearance:StartEditor(src, { firstTime = true })
    end
    TriggerEvent('mp:playerSpawned', src, entry.accountId, entry.customize)
end)

AddEventHandler('mp_appearance:saved', function(src)
    if creating[src] then
        creating[src] = nil
        SetPlayerRoutingBucket(src, DEFAULT_BUCKET)
    end
end)

local zones = cfg.Zones or {}
local zoneList = zones.List or {}
local zoneOf = {}

local function zonePoint(src)
    local entry = zoneOf[src]
    local def = entry and zoneList[entry.key]
    if not def then
        return nil
    end
    local point = def.points[math.random(1, #def.points)]
    return { x = point.x, y = point.y, z = point.z, heading = point.heading or 0.0 }
end

local function setZone(src, key, bucket)
    zoneOf[src] = key and { key = key, bucket = bucket } or nil
    TriggerClientEvent('mp_spawn:zone', src, key)
    TriggerEvent('mp_spawn:zoneChanged', src, key)
end

local function leaveZone(src)
    if not zoneOf[src] then
        return
    end
    setZone(src, nil)
    SetPlayerRoutingBucket(src, DEFAULT_BUCKET)
end

local function enterZone(src, key, number)
    local def = zoneList[key]
    if not def or not spawned[src] or creating[src] then
        return false, 'unavailable'
    end
    local bucket = DEFAULT_BUCKET
    if def.bucket == 'choose' then
        number = math.tointeger(tonumber(number))
        if not number or number < 1 or number > zones.MaxUserBucket then
            return false, 'bucket_required'
        end
        bucket = zones.UserBucketBase + number
    elseif def.bucket == 'private' then
        bucket = zones.PrivateBucketBase + src
    end
    if bucket ~= DEFAULT_BUCKET then
        SetRoutingBucketPopulationEnabled(bucket, false)
    end
    TriggerEvent('mp:playerRespawning', src, base:GetAccountId(src))
    SetPlayerRoutingBucket(src, bucket)
    setZone(src, key, bucket)
    TriggerClientEvent('mp_spawn:respawn', src, zonePoint(src))
    return true
end

MP.net.on('mp_spawn:respawn', { rate = { 2, 0.4 } }, function(src)
    if not spawned[src] or creating[src] then
        return
    end
    if started('mp_ranked') and exports.mp_ranked:IsInMatch(src) then
        return
    end
    local ped = GetPlayerPed(src)
    if ped == 0 then
        return
    end
    if GetEntityHealth(ped) > 100 then
        respawnRefusals[src] = (respawnRefusals[src] or 0) + 1
        if respawnRefusals[src] < 20 then
            return
        end
        respawnRefusals[src] = nil
        MP.reportViolation(src, 'respawn_while_alive', { health = GetEntityHealth(ped) }, 2)
        return
    end
    respawnRefusals[src] = nil
    local accountId = base:GetAccountId(src)
    local point = zonePoint(src) or choosePoint(accountId)
    TriggerEvent('mp:playerRespawning', src, accountId)
    TriggerClientEvent('mp_spawn:respawn', src, point)
end)

local function revive(src)
    if not spawned[src] then
        return false
    end
    TriggerEvent('mp:playerRespawning', src, base:GetAccountId(src))
    TriggerClientEvent('mp_spawn:revive', src)
    return true
end

local function respawnAt(src, point)
    if not spawned[src] then
        return false
    end
    leaveZone(src)
    TriggerClientEvent('mp_spawn:respawn', src, point or choosePoint(base:GetAccountId(src)))
    return true
end

exports('IsSpawned', function(src)
    return spawned[src] == true
end)
exports('IsCreating', function(src)
    return creating[src] ~= nil
end)
exports('Revive', revive)
exports('Respawn', respawnAt)
exports('GetSpawnPoint', choosePoint)
exports('EnterZone', enterZone)
exports('LeaveZone', leaveZone)
exports('GetZone', function(src)
    local entry = zoneOf[src]
    local def = entry and zoneList[entry.key]
    if not def or GetPlayerRoutingBucket(src) ~= entry.bucket then
        return nil
    end
    return {
        key = entry.key,
        bucket = entry.bucket,
        vehicles = def.vehicles == true,
        noVehicles = def.vehicles == false,
    }
end)

AddEventHandler('mp:playerUnloaded', function(src)
    pendingSpawn[src] = nil
    spawned[src] = nil
    creating[src] = nil
    respawnRefusals[src] = nil
    zoneOf[src] = nil
end)

CreateThread(function()
    if not MP.awaitBase() then
        return
    end
    for _, player in ipairs(base:GetLoadedPlayers()) do
        if GetPlayerRoutingBucket(player.src) < cfg.CreationBucketBase then
            spawned[player.src] = true
        end
    end
end)
