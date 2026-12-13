local cfg = MPConfig.Spawn

local busy = false
local busySince = 0
local BUSY_STALE_MS = 15000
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
    local deadline = GetGameTimer() + ms + 1000
    while not IsScreenFadedOut() and GetGameTimer() < deadline do
        Wait(0)
    end
end

local TRANSFER_DISTANCE = 150.0
local TRANSFER_MIN_MS = 1400
local TRANSFER_TIMEOUT_MS = 15000
local TRANSFER_SCENE_RADIUS = 140.0
local TRANSFER_SETTLE_MS = 250

local language = 'en'

local function transferMessage(kind, data)
    data = data or {}
    data.app = 'transfer'
    data.type = kind
    SendNUIMessage(data)
end

local function groundReady(point)
    local found = GetGroundZFor_3dCoord(point.x, point.y, point.z + 1.0, false)
    return found
end

local function loadWorldAt(ped, point, deadline)
    SetFocusPosAndVel(point.x, point.y, point.z, 0.0, 0.0, 0.0)
    NewLoadSceneStop()
    local scene = NewLoadSceneStartSphere(point.x, point.y, point.z, TRANSFER_SCENE_RADIUS, 0)
    transferMessage('progress', { value = 0.3, stage = 'Loading map' })
    while scene and IsNewLoadSceneActive() and not IsNewLoadSceneLoaded() and GetGameTimer() < deadline do
        RequestCollisionAtCoord(point.x, point.y, point.z)
        Wait(0)
    end
    NewLoadSceneStop()
    transferMessage('progress', { value = 0.6, stage = 'Loading world' })
    while not HasCollisionLoadedAroundEntity(ped) and GetGameTimer() < deadline do
        RequestCollisionAtCoord(point.x, point.y, point.z)
        Wait(0)
    end
    transferMessage('progress', { value = 0.8, stage = 'Checking the ground' })
    local settledAt = nil
    while GetGameTimer() < deadline do
        RequestCollisionAtCoord(point.x, point.y, point.z)
        if HasCollisionLoadedAroundEntity(ped) and groundReady(point) then
            settledAt = settledAt or GetGameTimer()
            if GetGameTimer() - settledAt >= TRANSFER_SETTLE_MS then
                break
            end
        else
            settledAt = nil
        end
        Wait(0)
    end
    ClearFocus()
    return settledAt ~= nil
end

local function transferTo(point, label)
    local started = GetGameTimer()
    TriggerEvent('mp_spawn:transfer', true)
    transferMessage('show', { label = label, lang = language, brand = MPConfig.Core.ServerName or '' })
    Wait(200)
    DoScreenFadeOut(0)
    transferMessage('progress', { value = 0.1, stage = 'Loading map' })
    local ped = PlayerPedId()
    FreezeEntityPosition(ped, true)
    SetEntityCoordsNoOffset(ped, point.x, point.y, point.z, false, false, false)
    NetworkResurrectLocalPlayer(point.x, point.y, point.z, point.heading or 0.0, true, false)
    ped = PlayerPedId()
    FreezeEntityPosition(ped, true)
    SetEntityHeading(ped, point.heading or 0.0)
    ClearPedTasksImmediately(ped)
    ClearPlayerWantedLevel(PlayerId())
    local ready = loadWorldAt(ped, point, started + TRANSFER_TIMEOUT_MS)
    if not ready then
        print(('[mp_spawn] world was not fully loaded after %dms, entering anyway'):format(TRANSFER_TIMEOUT_MS))
    end
    SetEntityCoordsNoOffset(ped, point.x, point.y, point.z, false, false, false)
    SetEntityHeading(ped, point.heading or 0.0)
    SetEntityHealth(ped, GetEntityMaxHealth(ped))
    ClearPedBloodDamage(ped)
    SetEntityVisible(ped, true, false)
    SetPlayerInvincible(PlayerId(), false)
    transferMessage('progress', { value = 1.0, stage = 'Entering' })
    local left = TRANSFER_MIN_MS - (GetGameTimer() - started)
    Wait(math.max(left, 300))
    FreezeEntityPosition(ped, false)
    DoScreenFadeIn(0)
    transferMessage('hide')
    TriggerEvent('mp_spawn:transfer', false)
end

local function isFar(point)
    local at = GetEntityCoords(PlayerPedId())
    return #(vector3(at.x, at.y, at.z) - vector3(point.x, point.y, point.z)) > TRANSFER_DISTANCE
end

RegisterNetEvent('mp_spawn:spawn', function(data)
    if type(data) ~= 'table' or type(data.point) ~= 'table' then
        return
    end
    busy = true
    busySince = GetGameTimer()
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

local pendingPoint = nil

RegisterNetEvent('mp_spawn:respawn', function(point)
    if type(point) ~= 'table' or type(point.x) ~= 'number' or type(point.y) ~= 'number' or type(point.z) ~= 'number' then
        return
    end
    if busy and GetGameTimer() - busySince < BUSY_STALE_MS then
        pendingPoint = point
        return
    end
    busy = true
    busySince = GetGameTimer()
    local target = point
    while target do
        pendingPoint = nil
        local ok, err = pcall(function()
            if isFar(target) then
                transferTo(target, type(target.label) == 'string' and target.label or nil)
            else
                fadeOut(300)
                placeAt(target)
            end
        end)
        if not ok then
            print(('[mp_spawn] respawn failed: %s'):format(tostring(err)))
            transferMessage('hide')
            TriggerEvent('mp_spawn:transfer', false)
        end
        target = pendingPoint
    end
    deadSince = nil
    DoScreenFadeIn(400)
    busy = false
end)

exports('Transfer', function(point, label)
    if type(point) ~= 'table' or type(point.x) ~= 'number' or type(point.y) ~= 'number' or type(point.z) ~= 'number' then
        return false
    end
    if busy and GetGameTimer() - busySince < BUSY_STALE_MS then
        return false
    end
    busy = true
    busySince = GetGameTimer()
    local ok, err = pcall(transferTo, point, type(label) == 'string' and label or nil)
    if not ok then
        print(('[mp_spawn] transfer failed: %s'):format(tostring(err)))
        transferMessage('hide')
        TriggerEvent('mp_spawn:transfer', false)
        DoScreenFadeIn(300)
    end
    deadSince = nil
    busy = false
    return ok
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

local function sendLanguage(value)
    language = value == 'ar' and 'ar' or 'en'
    transferMessage('language', { value = language })
end

AddEventHandler('mp:client:session', function(session)
    sendLanguage(type(session) == 'table' and type(session.settings) == 'table' and session.settings.language or nil)
end)

AddEventHandler('mp:client:settingChanged', function(key, value)
    if key == 'language' then
        sendLanguage(value)
    end
end)

CreateThread(function()
    local ok, value = pcall(function()
        return exports.mp_base:GetSetting('language')
    end)
    if ok and value ~= nil then
        sendLanguage(value)
    end
end)
