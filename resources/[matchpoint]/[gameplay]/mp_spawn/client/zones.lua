local zones = (MPConfig.Spawn.Zones or {}).List or {}

local generation = 0
local targets = {}

local function clearTargets()
    for _, entry in ipairs(targets) do
        if entry.ped and DoesEntityExist(entry.ped) then
            DeleteEntity(entry.ped)
        end
    end
    targets = {}
end

local function spawnTarget(entry, hash)
    local spot = entry.spot
    local found, ground = GetGroundZFor_3dCoord(spot.x, spot.y, spot.z + 2.0, false)
    local ped = CreatePed(4, hash, spot.x, spot.y, found and ground or spot.z, spot.heading or 0.0, false, false)
    if ped == 0 then
        return
    end
    SetBlockingOfNonTemporaryEvents(ped, true)
    SetPedFleeAttributes(ped, 0, false)
    SetPedCanRagdollFromPlayerImpact(ped, false)
    SetPedDropsWeaponsWhenDead(ped, false)
    TaskStandStill(ped, -1)
    SetPedKeepTask(ped, true)
    entry.ped = ped
    entry.deadAt = nil
end

local function runTargets(def, mine)
    local hash = MP.loadModel(def.model, 8000)
    if not hash or mine ~= generation then
        return
    end
    for _, spot in ipairs(def.list or {}) do
        local entry = { spot = spot }
        targets[#targets + 1] = entry
        spawnTarget(entry, hash)
    end
    while mine == generation do
        local now = GetGameTimer()
        for _, entry in ipairs(targets) do
            if not entry.ped or not DoesEntityExist(entry.ped) then
                spawnTarget(entry, hash)
            elseif IsEntityDead(entry.ped) then
                entry.deadAt = entry.deadAt or now
                if now - entry.deadAt >= (def.respawn or 1500) then
                    DeleteEntity(entry.ped)
                    spawnTarget(entry, hash)
                end
            end
        end
        Wait(250)
    end
    SetModelAsNoLongerNeeded(hash)
end

local function setZone(key)
    generation = generation + 1
    clearTargets()
    local def = type(key) == 'string' and zones[key] or nil
    if not def or type(def.targets) ~= 'table' then
        return
    end
    local mine = generation
    CreateThread(function()
        runTargets(def.targets, mine)
        if mine == generation then
            clearTargets()
        end
    end)
end

RegisterNetEvent('mp_spawn:zone', setZone)
AddEventHandler('mp_ranked:matchStarted', function()
    setZone(nil)
end)

AddEventHandler('onResourceStop', function(resource)
    if resource == GetCurrentResourceName() then
        clearTargets()
    end
end)
