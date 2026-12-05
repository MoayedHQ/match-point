local cfg = MPConfig.Ranked
local function started(name)
    return GetResourceState(name) == 'started'
end

local TOP_KEY = 'mp:ranked:top3'
local podiumPeds = {}
local podiumData = nil

local function clearPodiums()
    for _, entry in pairs(podiumPeds) do
        if DoesEntityExist(entry.ped) then
            DeleteEntity(entry.ped)
        end
    end
    podiumPeds = {}
end

local function standHeight(spot)
    RequestCollisionAtCoord(spot.x, spot.y, spot.z)
    local found, ground = false, 0.0
    for _ = 1, 10 do
        found, ground = GetGroundZFor_3dCoord(spot.x, spot.y, spot.z + 1.5, false)
        if found and math.abs(ground - spot.z) < 2.0 then
            break
        end
        found = false
        Wait(50)
    end
    return (found and ground or spot.z) + 1.0
end

local function loadDict(dict)
    if not dict or not DoesAnimDictExist(dict) then
        return false
    end
    RequestAnimDict(dict)
    local deadline = GetGameTimer() + 3000
    while not HasAnimDictLoaded(dict) and GetGameTimer() < deadline do
        Wait(0)
    end
    return HasAnimDictLoaded(dict)
end

local function nextAnim(ped, entry, index)
    local list = cfg.PodiumAnims or {}
    if #list == 0 then
        return
    end
    local pick = list[((index - 1) % #list) + 1]
    if not loadDict(pick[1]) or not DoesEntityExist(ped) then
        entry.nextAt = GetGameTimer() + 5000
        return
    end
    entry.nextAt = math.huge
    entry.anim = pick
    TaskPlayAnim(ped, pick[1], pick[2], 4.0, -4.0, -1, 1, 0.0, false, false, false)
end

local function createPodium(index, entry)
    local spot = cfg.Podiums[index]
    if not spot or type(entry.appearance) ~= 'table' then
        return
    end
    local hash = MP.loadModel(entry.appearance.model or 'mp_m_freemode_01')
    if not hash then
        return
    end
    local z = standHeight(spot)
    local ped = CreatePed(4, hash, spot.x, spot.y, z, spot.heading, false, false)
    SetModelAsNoLongerNeeded(hash)
    if ped == 0 then
        return
    end
    SetEntityCoordsNoOffset(ped, spot.x, spot.y, z, false, false, false)
    SetEntityHeading(ped, spot.heading)
    SetEntityInvincible(ped, true)
    SetEntityProofs(ped, true, true, true, true, true, true, true, true)
    SetPedCanBeTargetted(ped, false)
    SetBlockingOfNonTemporaryEvents(ped, true)
    SetPedCanRagdoll(ped, false)
    SetPedCanPlayAmbientAnims(ped, false)
    SetPedConfigFlag(ped, 185, true)
    SetPedConfigFlag(ped, 108, true)
    if started('mp_appearance') then
        exports.mp_appearance:Apply(ped, entry.appearance)
    end
    FreezeEntityPosition(ped, true)
    SetEntityCollision(ped, false, false)
    podiumPeds[index] = { ped = ped, spot = spot, at = vector3(spot.x, spot.y, z), nextAt = 0 }
    TriggerEvent('mp_lobbymap:plaqueAnchor', index, vector3(spot.x, spot.y, z + 0.9))
end

local function refreshPodiums()
    clearPodiums()
    for index, entry in ipairs(podiumData or {}) do
        createPodium(index, entry)
    end
end

AddStateBagChangeHandler(TOP_KEY, 'global', function(_, _, value)
    podiumData = type(value) == 'table' and value or {}
    clearPodiums()
end)

local function holdPodiumPeds()
    for index, entry in pairs(podiumPeds) do
        local s = entry.spot
        local ped = entry.ped
        if DoesEntityExist(ped) then
            if #(GetEntityCoords(ped) - entry.at) > 0.15 then
                SetEntityCoordsNoOffset(ped, entry.at.x, entry.at.y, entry.at.z, false, false, false)
                SetEntityHeading(ped, s.heading)
            end
            if GetGameTimer() >= entry.nextAt then
                nextAnim(ped, entry, index)
            elseif entry.anim and not IsEntityPlayingAnim(ped, entry.anim[1], entry.anim[2], 3) then
                TaskPlayAnim(ped, entry.anim[1], entry.anim[2], 4.0, -4.0, -1, 1, 0.0, false, false, false)
            end
        end
    end
end

CreateThread(function()
    podiumData = GlobalState[TOP_KEY] or {}
    local center = vector3(cfg.Podiums[1].x, cfg.Podiums[1].y, cfg.Podiums[1].z)
    while true do
        local near = #(GetEntityCoords(PlayerPedId()) - center) < cfg.PodiumDrawDistance
        if near then
            if next(podiumPeds) == nil and #podiumData > 0 then
                refreshPodiums()
            end
            holdPodiumPeds()
            Wait(1000)
        else
            if next(podiumPeds) ~= nil then
                clearPodiums()
            end
            Wait(1500)
        end
    end
end)

Ranked.clearPodiums = clearPodiums
