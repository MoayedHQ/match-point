local ui = MPUI

local DRUNK_MS = 30000
local DRUNK_CLIPSET = 'move_m@drunk@verydrunk'
local DRUNK_DRIVING = { 1, 7, 8, 23, 4, 5 }
local ATTACK_ANIMALS = { 'a_c_chimp', 'a_c_rottweiler', 'a_c_coyote' }
local VEHICLE_CLASSES =
    { [8] = 'bike', [11] = 'trailer', [13] = 'bike', [14] = 'boat', [15] = 'heli', [16] = 'plane', [21] = 'train' }
local BOOST_CLASSES = {
    [0] = true,
    [1] = true,
    [2] = true,
    [3] = true,
    [4] = true,
    [5] = true,
    [6] = true,
    [7] = true,
    [9] = true,
    [11] = true,
    [12] = true,
    [17] = true,
    [18] = true,
    [19] = true,
    [20] = true,
    [22] = true,
}
local BOOST_SIGNATURE = 300.4012

local VEHICLE_OVERRIDES = {
    avisa = 'submarine',
    kosatka = 'submarine',
    submersible = 'submarine',
    submersible2 = 'submarine',
    blimp = 'heli',
    blimp2 = 'heli',
    blimp3 = 'heli',
    thruster = 'heli',
    policeb = 'bike',
    trailersmall2 = 'trailer',
}
for _, model in ipairs({
    'airtug',
    'caddy',
    'caddy2',
    'caddy3',
    'chimera',
    'docktug',
    'forklift',
    'mower',
    'ripley',
    'rrocket',
    'sadler',
    'sadler2',
    'scrap',
    'slamtruck',
    'stryder',
    'towtruck',
    'towtruck2',
    'tractor',
    'tractor2',
    'tractor3',
    'utillitruck',
    'utillitruck2',
    'utillitruck3',
}) do
    VEHICLE_OVERRIDES[model] = 'automobile'
end

function AdminClient.vehicleKind(model)
    local hash = GetHashKey(model)
    if not IsModelInCdimage(hash) or not IsModelAVehicle(hash) then
        return nil
    end
    return VEHICLE_OVERRIDES[model] or VEHICLE_CLASSES[GetVehicleClassFromName(hash)] or 'automobile'
end

local function findGround(entity, x, y)
    for height = 1000.0, 0.0, -25.0 do
        SetEntityCoordsNoOffset(entity, x, y, height, false, false, false)
        RequestCollisionAtCoord(x, y, height)
        Wait(20)
        local found, z = GetGroundZFor_3dCoord(x, y, height, false)
        if found then
            return z + 1.0
        end
    end
    return 1.0
end

function AdminClient.teleport(x, y, z)
    local ped = PlayerPedId()
    local vehicle = GetVehiclePedIsIn(ped, false)
    local entity = vehicle ~= 0 and GetPedInVehicleSeat(vehicle, -1) == ped and vehicle or ped
    DoScreenFadeOut(300)
    while not IsScreenFadedOut() do
        Wait(0)
    end
    FreezeEntityPosition(entity, true)
    if not z or z == 0.0 then
        z = findGround(entity, x, y)
    end
    SetEntityCoordsNoOffset(entity, x, y, z, false, false, false)
    RequestCollisionAtCoord(x, y, z)
    local deadline = GetGameTimer() + 5000
    while not HasCollisionLoadedAroundEntity(entity) and GetGameTimer() < deadline do
        RequestCollisionAtCoord(x, y, z)
        Wait(0)
    end
    if entity == ped and not AdminClient.isHeld() then
        FreezeEntityPosition(entity, false)
    elseif entity ~= ped then
        FreezeEntityPosition(entity, false)
        SetVehicleOnGroundProperly(entity)
    end
    SetGameplayCamRelativeHeading(0.0)
    DoScreenFadeIn(400)
end

RegisterNetEvent('mp_admin:teleport', function(x, y, z)
    if type(x) ~= 'number' or type(y) ~= 'number' then
        return
    end
    AdminClient.teleport(x, y, z)
end)

RegisterNetEvent('mp_admin:announcement', function(data)
    if type(data) == 'table' then
        ui:Send('alerts', 'announcement', data)
    end
end)

function AdminClient.alert(key, text, level)
    ui:Send('alerts', 'alert', { key = key, text = text or nil, level = level or 'info' })
end

RegisterNetEvent('mp_admin:clearArea', function(radius)
    local coords = GetEntityCoords(PlayerPedId())
    ClearAreaLeaveVehicleHealth(coords.x, coords.y, coords.z, radius + 0.0, false, false, false, false, false)
end)

local superjump = false

RegisterNetEvent('mp_admin:superjump', function(enabled)
    local value = enabled == true
    if value == superjump then
        return
    end
    superjump = value
    AdminClient.alert('superjump', value and 'Super Jump enabled')
    if not value then
        return
    end
    CreateThread(function()
        local player, checkAt, suspended = PlayerId(), 0, false
        while superjump do
            local now = GetGameTimer()
            if now >= checkAt then
                checkAt = now + 500
                suspended = AdminClient.matchActive()
                RestorePlayerStamina(player, 100.0)
            end
            if not suspended then
                SetPedMoveRateOverride(PlayerPedId(), 1.75)
                SetSuperJumpThisFrame(player)
            end
            Wait(0)
        end
    end)
end)

local function setHandling(vehicle, field, value)
    SetVehicleHandlingField(vehicle, 'CHandlingData', field, value + 0.0)
end
local function scaleHandling(vehicle, field, factor)
    setHandling(vehicle, field, GetVehicleHandlingFloat(vehicle, 'CHandlingData', field) * factor)
end

local function boost(vehicle)
    if
        math.abs(GetVehicleHandlingFloat(vehicle, 'CHandlingData', 'fInitialDriveMaxFlatVel') - BOOST_SIGNATURE) < 0.01
    then
        return MP.notify('This vehicle was already boosted.', 'error')
    end
    if not BOOST_CLASSES[GetVehicleClass(vehicle)] then
        return MP.notify('This vehicle class is not supported.', 'error')
    end
    setHandling(vehicle, 'fInitialDriveMaxFlatVel', BOOST_SIGNATURE)
    setHandling(vehicle, 'fHandBrakeForce', 10.0)
    setHandling(vehicle, 'fBrakeForce', 20.0)
    scaleHandling(vehicle, 'fTractionCurveMin', 2.1)
    scaleHandling(vehicle, 'fTractionCurveMax', 2.5)
    scaleHandling(vehicle, 'fInitialDriveForce', 2.0)
    scaleHandling(vehicle, 'fDriveInertia', 1.25)
    setHandling(vehicle, 'fInitialDragCoeff', 10.0)
    SetVehicleHandlingVector(vehicle, 'CHandlingData', 'vecInertiaMultiplier', vector3(0.1, 0.1, 0.1))
    setHandling(vehicle, 'fAntiRollBarForce', 0.0001)
    setHandling(vehicle, 'fTractionLossMult', 0.00001)
    setHandling(vehicle, 'fRollCentreHeightFront', 0.5)
    setHandling(vehicle, 'fRollCentreHeightRear', 0.5)
    SetVehicleCanBreak(vehicle, false)
    SetVehicleEngineCanDegrade(vehicle, false)
    SetVehicleModKit(vehicle, 0)
    for slot, level in pairs({ [11] = 3, [12] = 2, [13] = 2, [15] = 3, [16] = 4 }) do
        SetVehicleMod(vehicle, slot, level, false)
    end
    ToggleVehicleMod(vehicle, 18, true)
    SetVehicleCheatPowerIncrease(vehicle, 1.8)
    MP.notify('Vehicle boosted!', 'success')
end

RegisterNetEvent('mp_admin:vehicle', function(action)
    local vehicle = GetVehiclePedIsIn(PlayerPedId(), false)
    if vehicle == 0 then
        return
    end
    if action == 'fix' then
        SetVehicleUndriveable(vehicle, false)
        SetVehicleFixed(vehicle)
        SetVehicleEngineOn(vehicle, true, false, false)
        SetVehicleDirtLevel(vehicle, 0.0)
        SetVehicleOnGroundProperly(vehicle)
    elseif action == 'boost' then
        boost(vehicle)
    end
end)

RegisterNetEvent('mp_admin:seat', function(netId, seat)
    local deadline = GetGameTimer() + 3000
    while not NetworkDoesEntityExistWithNetworkId(netId) do
        if GetGameTimer() > deadline then
            return
        end
        Wait(5)
    end
    local vehicle = NetToVeh(netId)
    SetPedIntoVehicle(PlayerPedId(), vehicle, seat)
    if seat == -1 then
        SetVehicleEngineOn(vehicle, true, true, false)
        SetVehicleOnGroundProperly(vehicle)
    end
end)

local effects = {}
local drunkUntil = 0

function effects.drunk()
    local now = GetGameTimer()
    local running = now < drunkUntil
    drunkUntil = now + DRUNK_MS
    if running then
        return
    end
    RequestAnimSet(DRUNK_CLIPSET)
    local deadline = now + 5000
    while not HasAnimSetLoaded(DRUNK_CLIPSET) and GetGameTimer() < deadline do
        Wait(5)
    end
    SetPedMovementClipset(PlayerPedId(), DRUNK_CLIPSET, 1.0)
    ShakeGameplayCam('DRUNK_SHAKE', 3.0)
    SetPedIsDrunk(PlayerPedId(), true)
    SetTransitionTimecycleModifier('spectator5', 10.0)
    while GetGameTimer() < drunkUntil do
        local ped = PlayerPedId()
        local vehicle = GetVehiclePedIsIn(ped, false)
        if vehicle ~= 0 and GetPedInVehicleSeat(vehicle, -1) == ped then
            TaskVehicleTempAction(ped, vehicle, DRUNK_DRIVING[math.random(#DRUNK_DRIVING)], 500)
        end
        Wait(2500)
    end
    local ped = PlayerPedId()
    SetTransitionTimecycleModifier('default', 10.0)
    StopGameplayCamShaking(true)
    SetPedIsDrunk(ped, false)
    ResetPedMovementClipset(ped, 1.0)
    RemoveAnimSet(DRUNK_CLIPSET)
end

function effects.fire()
    StartEntityFire(PlayerPedId())
end

function effects.wildAttack()
    local ped = PlayerPedId()
    local hash = MP.loadModel(ATTACK_ANIMALS[math.random(#ATTACK_ANIMALS)])
    if not hash then
        return
    end
    local spot = GetOffsetFromEntityInWorldCoords(ped, 2.0, -15.0, 0.0)
    local found, ground = GetGroundZFor_3dCoord(spot.x, spot.y, spot.z + 2.0, false)
    local animal = CreatePed(28, hash, spot.x, spot.y, found and ground or spot.z, GetEntityHeading(ped), true, false)
    SetModelAsNoLongerNeeded(hash)
    SetPedFleeAttributes(animal, 0, false)
    SetPedCombatAttributes(animal, 46, true)
    SetBlockingOfNonTemporaryEvents(animal, true)
    TaskCombatPed(animal, ped, 0, 16)
    SetEntityAsNoLongerNeeded(animal)
end

RegisterNetEvent('mp_admin:troll', function(effect)
    if effects[effect] then
        effects[effect]()
    end
end)

AddEventHandler('onResourceStop', function(resource)
    if resource ~= GetCurrentResourceName() then
        return
    end
    for _, key in ipairs({ 'noclip', 'godmode', 'superjump', 'frozen' }) do
        AdminClient.alert(key)
    end
end)
