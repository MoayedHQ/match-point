local cfg = MPConfig.Spawn

local busy = false
local alive = false
local deadSince = nil
local nextRequest = 0

local initialConnect = not NetworkIsSessionStarted() or GetIsLoadingScreenActive()
if initialConnect then
    DoScreenFadeOut(0)
end

local function waitForCollision(ped, x, y, z)
    RequestCollisionAtCoord(x, y, z)
    local deadline = GetGameTimer() + cfg.CollisionTimeout
    while not HasCollisionLoadedAroundEntity(ped) and GetGameTimer() < deadline do
        RequestCollisionAtCoord(x, y, z)
        Wait(0)
    end
end

local function placeAt(point)
    local ped = PlayerPedId()
    FreezeEntityPosition(ped, true)
    SetEntityCoordsNoOffset(ped, point.x, point.y, point.z, false, false, false)
    NetworkResurrectLocalPlayer(point.x, point.y, point.z, point.heading or 0.0, true, false)
    ped = PlayerPedId()
    SetEntityHeading(ped, point.heading or 0.0)
    ClearPedTasksImmediately(ped)
    ClearPlayerWantedLevel(PlayerId())
    waitForCollision(ped, point.x, point.y, point.z)
    SetEntityHealth(ped, GetEntityMaxHealth(ped))
    ClearPedBloodDamage(ped)
    SetEntityVisible(ped, true, false)
    SetPlayerInvincible(PlayerId(), false)
    FreezeEntityPosition(ped, false)
    return ped
end

local function fadeOut(ms)
    if IsScreenFadedOut() then
        return
    end
    DoScreenFadeOut(ms)
    while not IsScreenFadedOut() do
        Wait(0)
    end
end

RegisterNetEvent('mp_spawn:spawn', function(data)
    if type(data) ~= 'table' or type(data.point) ~= 'table' then
        return
    end
    busy = true
    alive = false
    fadeOut(0)

    if GetResourceState('mp_appearance') == 'started' then
        exports.mp_appearance:Load(data.appearance)
    else
        local hash = MP.loadModel('mp_m_freemode_01')
        if hash then
            SetPlayerModel(PlayerId(), hash)
            SetModelAsNoLongerNeeded(hash)
            SetPedDefaultComponentVariation(PlayerPedId())
        end
    end

    local ped = placeAt(data.point)
    RemoveAllPedWeapons(ped, true)
    ShutdownLoadingScreen()
    ShutdownLoadingScreenNui()

    TriggerServerEvent('mp_spawn:spawned')
    if data.customize then
        Wait(600)
    end
    DoScreenFadeIn(500)
    deadSince = nil
    alive = true
    busy = false
end)

RegisterNetEvent('mp_spawn:respawn', function(point)
    if type(point) ~= 'table' or busy then
        return
    end
    busy = true
    fadeOut(300)
    placeAt(point)
    deadSince = nil
    DoScreenFadeIn(400)
    busy = false
end)

RegisterNetEvent('mp_spawn:revive', function()
    if busy then
        return
    end
    local ped = PlayerPedId()
    if IsEntityDead(ped) then
        local coords = GetEntityCoords(ped)
        NetworkResurrectLocalPlayer(coords.x, coords.y, coords.z, GetEntityHeading(ped), true, false)
        ped = PlayerPedId()
    end
    ClearPedTasksImmediately(ped)
    SetEntityHealth(ped, GetEntityMaxHealth(ped))
    ClearPedBloodDamage(ped)
    deadSince = nil
end)

local function inRankedMatch()
    return GetResourceState('mp_ranked') == 'started' and exports.mp_ranked:InMatch() == true
end

CreateThread(function()
    while true do
        if not alive or busy or inRankedMatch() then
            Wait(500)
        else
            local ped = PlayerPedId()
            if IsEntityDead(ped) then
                local now = GetGameTimer()
                deadSince = deadSince or now
                local left = cfg.RespawnDelay - (now - deadSince)
                if left > 0 then
                    MP.drawText2D(('Respawning in %d'):format(math.ceil(left / 1000)), 0.5, 0.86, 0.5)
                    Wait(0)
                else
                    if now >= nextRequest then
                        nextRequest = now + 3000
                        TriggerServerEvent('mp_spawn:respawn')
                    end
                    Wait(100)
                end
            else
                deadSince = nil
                Wait(250)
            end
        end
    end
end)

if not initialConnect then
    alive = true
end
