local cfg = MPConfig.Shop
local S = MP.schema

local cars, carKeys = {}, {}
for _, item in ipairs(cfg.Items) do
    if item.category == 'car' and type(item.model) == 'string' then
        cars[item.key] = item
        carKeys[#carKeys + 1] = item.key
    end
end
if #carKeys == 0 then
    return
end

local carOf = {}
local lastSpawn = {}

local function started(name)
    return GetResourceState(name) == 'started'
end

local function despawn(src)
    local entry = carOf[src]
    carOf[src] = nil
    if entry and DoesEntityExist(entry.entity) then
        DeleteEntity(entry.entity)
    end
end

local function allowed(src)
    if started('mp_jail') and exports.mp_jail:IsJailed(src) then
        return false, 'jailed'
    end
    if started('mp_ranked') and exports.mp_ranked:IsInMatch(src) then
        if not exports.mp_ranked:MatchAllowsVehicles(src) then
            return false, 'no_vehicles_here'
        end
        return GetPlayerPed(src) ~= 0, 'unavailable'
    end
    local zone = started('mp_spawn') and exports.mp_spawn:GetZone(src) or nil
    if not zone or zone.noVehicles then
        return false, 'no_vehicles_here'
    end
    local ped = GetPlayerPed(src)
    if ped == 0 then
        return false, 'unavailable'
    end
    local lobby = MPConfig.Lobby
    if not lobby or not lobby.Center then
        return false, 'unavailable'
    end
    local coords = GetEntityCoords(ped)
    local reach = (lobby.HalfExtent or 72.0) + (cfg.CarBlockMargin or 60.0)
    if math.abs(coords.x - lobby.Center.x) < reach and math.abs(coords.y - lobby.Center.y) < reach then
        return false, 'no_vehicles_here'
    end
    return true
end

MP.callback.register('mp_shop:cars', { rate = { 5, 1 } }, function(src)
    local list = {}
    for _, key in ipairs(carKeys) do
        local item = cars[key]
        list[#list + 1] = {
            key = key,
            label = item.label,
            description = item.description,
            labelAr = item.labelAr,
            descriptionAr = item.descriptionAr,
            price = item.price,
            owned = ShopOwns(src, key),
        }
    end
    return true, list
end)

MP.callback.register('mp_shop:spawnCar', {
    rate = { 3, 0.5 },
    schema = { S.object({ key = S.enum(carKeys) }) },
}, function(src, data)
    local item = cars[data.key]
    if not ShopOwns(src, item.key) then
        return false, 'not_owned'
    end
    local ok, reason = allowed(src)
    if not ok then
        return false, reason
    end
    local now = os.time()
    if now - (lastSpawn[src] or 0) < (cfg.CarSpawnCooldown or 10) then
        return false, 'cooldown'
    end
    local ped = GetPlayerPed(src)
    if ped == 0 or GetEntityHealth(ped) <= 100 then
        return false, 'dead'
    end
    lastSpawn[src] = now
    despawn(src)
    local coords, heading = GetEntityCoords(ped), GetEntityHeading(ped)
    local vehicle = CreateVehicleServerSetter(
        joaat(item.model),
        item.kind or 'automobile',
        coords.x,
        coords.y,
        coords.z + 0.5,
        heading
    )
    local deadline = GetGameTimer() + 2000
    while not DoesEntityExist(vehicle) do
        if GetGameTimer() > deadline then
            return false, 'spawn_failed'
        end
        Wait(5)
    end
    if not GetPlayerName(src) or not allowed(src) then
        DeleteEntity(vehicle)
        return false, 'unavailable'
    end
    SetEntityRoutingBucket(vehicle, GetPlayerRoutingBucket(src))
    carOf[src] = { entity = vehicle, key = item.key }
    TriggerClientEvent('mp_shop:seat', src, NetworkGetNetworkIdFromEntity(vehicle))
    return true
end)

MP.callback.register('mp_shop:storeCar', { rate = { 3, 0.5 } }, function(src)
    despawn(src)
    return true
end)

CreateThread(function()
    while true do
        Wait(5000)
        for src, entry in pairs(carOf) do
            if
                not GetPlayerName(src)
                or not DoesEntityExist(entry.entity)
                or not allowed(src)
                or GetEntityRoutingBucket(entry.entity) ~= GetPlayerRoutingBucket(src)
            then
                despawn(src)
            end
        end
    end
end)

AddEventHandler('mp_spawn:zoneChanged', function(src)
    despawn(src)
end)
AddEventHandler('mp:playerUnloaded', function(src)
    despawn(src)
    lastSpawn[src] = nil
end)

AddEventHandler('onResourceStop', function(resource)
    if resource ~= GetCurrentResourceName() then
        return
    end
    for src in pairs(carOf) do
        despawn(src)
    end
end)
