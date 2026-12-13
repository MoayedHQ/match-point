local cfg = MPConfig.Menu
local ui = MPUI

local isOpen = false
local opening = false

local MESSAGES = {
    in_match = 'Not available during a match.',
    searching = 'Cancel the search first.',
    jailed = 'Not available while jailed.',
    editing = 'Close the editor first.',
    dead = 'Not available while dead.',
    not_spawned = 'You have not spawned yet.',
}

local function started(name)
    return GetResourceState(name) == 'started'
end

local function blocked()
    if IsPauseMenuActive() or IsEntityDead(PlayerPedId()) then
        return true
    end
    if started('mp_ranked') and exports.mp_ranked:InMatch() == true then
        return true
    end
    if started('mp_jail') and exports.mp_jail:IsInJailScene() == true then
        return true
    end
    if started('mp_appearance') and exports.mp_appearance:IsEditorOpen() == true then
        return true
    end
    return false
end

exports('IsOpen', function()
    return isOpen
end)

local function close()
    if not isOpen then
        return
    end
    isOpen = false
    ui:Close('menu')
end

local function settingValue(entry)
    local value = exports.mp_base:GetSetting(entry.key)
    if entry.type == 'percent' then
        return tonumber(value) or entry.max
    end
    if entry.type == 'choice' then
        return type(value) == 'string' and value or entry.options[1].value
    end
    return value == true
end

local STUDIO = {
    crosshairStyle = true,
    crosshairColor = true,
    crosshairSize = true,
    crosshairThickness = true,
    crosshairOpacity = true,
    crosshairOutline = true,
    recoil = true,
    skyCustom = true,
    skyWeather = true,
    skyTime = true,
    skyFreeze = true,
}

local function studioValue(key, value)
    local spec = MPConfig.Settings[key]
    if spec.type == 'bool' then
        if type(value) ~= 'boolean' then
            return nil
        end
        return value
    end
    if spec.type == 'int' then
        local number = math.tointeger(tonumber(value))
        if not number or number < spec.min or number > spec.max then
            return nil
        end
        return number
    end
    for _, allowed in ipairs(spec.values) do
        if allowed == value then
            return allowed
        end
    end
    return nil
end

local function stored(key)
    local value = exports.mp_base:GetSetting(key)
    if value == nil or studioValue(key, value) == nil then
        return MPConfig.Settings[key].default
    end
    return value
end

local function buildView(view)
    local cross, sky, recoil = MPConfig.Crosshair, MPConfig.Sky, MPConfig.Settings.recoil
    view.crosshair = {
        styles = cross.Styles,
        colors = cross.Colors,
        sizes = cross.Size,
        thicknesses = cross.Thickness,
        opacities = cross.Opacity,
        style = stored('crosshairStyle'),
        color = stored('crosshairColor'),
        size = stored('crosshairSize'),
        thickness = stored('crosshairThickness'),
        opacity = stored('crosshairOpacity'),
        outline = stored('crosshairOutline'),
        recoils = { min = recoil.min, max = recoil.max, step = 5, default = recoil.default },
        recoil = stored('recoil'),
    }
    if MPConfig.Menu.SkyTab ~= false then
        view.sky = {
            weathers = sky.Weathers,
            presets = sky.Presets,
            step = sky.Step,
            custom = stored('skyCustom'),
            weather = stored('skyWeather'),
            time = stored('skyTime'),
            freeze = stored('skyFreeze'),
        }
    end
    view.travel = {}
    for _, entry in ipairs(cfg.Travel) do
        local zone = entry.zone and ((MPConfig.Spawn.Zones or {}).List or {})[entry.zone] or nil
        view.travel[#view.travel + 1] = {
            key = entry.key,
            label = entry.label,
            description = entry.description,
            icon = entry.icon,
            room = zone ~= nil and zone.bucket == 'choose',
            maxRoom = (MPConfig.Spawn.Zones or {}).MaxUserBucket,
        }
    end
    view.keys = {}
    for _, entry in ipairs(cfg.Keys) do
        if not entry.staff or view.staff then
            view.keys[#view.keys + 1] = { key = entry.key, label = entry.label }
        end
    end
    view.settings = {}
    for _, entry in ipairs(cfg.Settings) do
        view.settings[#view.settings + 1] = {
            key = entry.key,
            label = entry.label,
            description = entry.description,
            type = (entry.type == 'percent' or entry.type == 'choice') and entry.type or 'bool',
            min = entry.min,
            max = entry.max,
            step = entry.step,
            options = entry.options,
            value = settingValue(entry),
        }
    end
    return view
end

local function open(page)
    if isOpen or opening or blocked() or ui:HasFocus() then
        return
    end
    opening = true
    local ok, view = MP.callback.await('mp_menu:open')
    opening = false
    if not ok or blocked() or ui:HasFocus() then
        return
    end
    isOpen = true
    view = buildView(view)
    view.page = page
    ui:Open('menu', view, { focus = true, cursor = true })
end

local handlers = {}

function handlers.lobby()
    if not started('mp_ranked') then
        return { false, 'unavailable' }
    end
    close()
    exports.mp_ranked:OpenLobby()
    return { true }
end

function handlers.shop()
    if not started('mp_shop') then
        return { false, 'unavailable' }
    end
    close()
    exports.mp_shop:Open()
    return { true }
end

function handlers.coinboard()
    if not started('mp_shop') then
        return { false, 'unavailable' }
    end
    return { MP.callback.await('mp_shop:top') }
end

function handlers.admin()
    close()
    ExecuteCommand('admin')
    return { true }
end

function handlers.wardrobe()
    close()
    local ok, reason = MP.callback.await('mp_menu:wardrobe')
    if not ok then
        MP.notify(MESSAGES[reason] or 'Wardrobe unavailable right now.', 'error')
    end
    return { true }
end

function handlers.travel(data)
    local result =
        { MP.callback.await('mp_menu:travel', { key = data.key, bucket = math.tointeger(tonumber(data.bucket)) }) }
    if result[1] then
        close()
    end
    return result
end

function handlers.setting(data)
    if type(data.key) == 'string' and STUDIO[data.key] then
        local value = studioValue(data.key, data.value)
        if value == nil then
            return { false, 'invalid_value' }
        end
        exports.mp_base:SetSetting(data.key, value)
        return { true }
    end
    for _, entry in ipairs(cfg.Settings) do
        if entry.key == data.key then
            if entry.type == 'percent' then
                local value = math.tointeger(tonumber(data.value))
                if not value or value < entry.min or value > entry.max then
                    return { false, 'invalid_value' }
                end
                exports.mp_base:SetSetting(entry.key, value)
            elseif entry.type == 'choice' then
                local chosen = nil
                for _, option in ipairs(entry.options) do
                    if option.value == data.value then
                        chosen = option.value
                    end
                end
                if not chosen then
                    return { false, 'invalid_value' }
                end
                exports.mp_base:SetSetting(entry.key, chosen)
            else
                exports.mp_base:SetSetting(entry.key, data.value == true)
            end
            return { true }
        end
    end
    return { false, 'unknown_setting' }
end

function handlers.cars()
    if not started('mp_shop') then
        return { false, 'unavailable' }
    end
    return { MP.callback.await('mp_shop:cars') }
end

function handlers.spawnCar(data)
    if not started('mp_shop') or type(data.key) ~= 'string' then
        return { false, 'unavailable' }
    end
    local result = { MP.callback.await('mp_shop:spawnCar', { key = data.key }) }
    if result[1] then
        close()
    end
    return result
end

function handlers.storeCar()
    if not started('mp_shop') then
        return { false, 'unavailable' }
    end
    return { MP.callback.await('mp_shop:storeCar') }
end

function handlers.dashboard()
    if not started('mp_ranked') then
        return { false, 'unavailable' }
    end
    return { MP.callback.await('mp_ranked:dashboard') }
end

function handlers.leave()
    return { MP.callback.await('mp_menu:leave') }
end

function handlers.close()
    close()
    return { true }
end

handlers.escape = handlers.close

local function registerApp()
    ui:Register('menu', function(action, data)
        local handler = handlers[action]
        if not handler then
            return { false, 'unknown_action' }
        end
        return handler(type(data) == 'table' and data or {})
    end)
end

registerApp()

AddEventHandler('mp_ranked:matchStarted', close)

RegisterNetEvent('mp_menu:hint', function()
    MP.notify(('Press %s to open the main menu'):format(cfg.Key), 'info', 7000)
end)

RegisterCommand('+mp_menu', function()
    if isOpen then
        close()
    else
        open()
    end
end, false)
RegisterCommand('-mp_menu', function() end, false)
RegisterKeyMapping('+mp_menu', 'Open main menu', 'keyboard', cfg.Key)

local pause = cfg.Pause or {}
local pauseOpen = false
local pauseCam = nil
local pauseFrozen = nil
local pausePosed = false
local POSE_DICT = 'anim@heists@heist_corona@single_team'
local POSE_NAME = 'single_team_loop_boss'

CreateThread(function()
    RequestAnimDict(POSE_DICT)
end)

local function canPose(ped)
    return GetVehiclePedIsIn(ped, false) == 0
        and not IsPedFalling(ped)
        and not IsPedRagdoll(ped)
        and not IsPedInParachuteFreeFall(ped)
        and not IsPedSwimming(ped)
        and not IsEntityDead(ped)
end
local frontendAt = 0
local focusAt = 0
local focusCheckAt = 0

local CONTROL_PAUSE = 199
local CONTROL_PAUSE_ALT = 200
local REOPEN_GUARD_MS = 450

local function pauseCameraStop()
    if not pauseCam then
        return
    end

    if pauseFrozen then
        if DoesEntityExist(pauseFrozen) then
            FreezeEntityPosition(pauseFrozen, false)
        end
        pauseFrozen = nil
    end

    if pausePosed then
        local ped = PlayerPedId()
        if IsEntityPlayingAnim(ped, POSE_DICT, POSE_NAME, 3) then
            SetEntityAnimSpeed(ped, POSE_DICT, POSE_NAME, 1.0)
            StopAnimTask(ped, POSE_DICT, POSE_NAME, 2.0)
        end
        pausePosed = false
    end

    RenderScriptCams(false, false, 0, true, true)
    DestroyCam(pauseCam, false)
    pauseCam = nil
end

local function pauseCameraAllowed()
    local camera = pause.Camera

    if not camera or not camera.Enabled then
        return false
    end

    if pauseCam then
        return true
    end

    return not IsEntityDead(PlayerPedId()) and GetRenderingCam() == -1
end

local function pauseCameraUpdate()
    if not pauseCameraAllowed() then
        pauseCameraStop()
        return
    end

    local camera = pause.Camera
    local ped = PlayerPedId()

    if pauseCam then
        if not pausePosed and not HasAnimDictLoaded(POSE_DICT) then
            RequestAnimDict(POSE_DICT)
        end

        if not pausePosed and canPose(ped) and HasAnimDictLoaded(POSE_DICT) then
            TaskPlayAnim(ped, POSE_DICT, POSE_NAME, 1000.0, 8.0, -1, 1, 0.0, false, false, false)
            pausePosed = true
        end

        if not pauseFrozen and canPose(ped) then
            FreezeEntityPosition(ped, true)
            pauseFrozen = ped
        end

        if pauseFrozen and pausePosed and IsEntityPlayingAnim(ped, POSE_DICT, POSE_NAME, 3) then
            SetEntityAnimSpeed(ped, POSE_DICT, POSE_NAME, 0.0)
        end

        if camera.Blur then
            SetUseHiDof()
        end
        return
    end

    local vehicle = GetVehiclePedIsIn(ped, false)
    local subject = vehicle ~= 0 and vehicle or ped
    local distance = vehicle ~= 0 and camera.VehicleDistance or camera.Distance

    local forward = GetEntityForwardVector(subject)
    local aim = vehicle ~= 0 and GetEntityCoords(vehicle) + vector3(0.0, 0.0, 0.4) or GetPedBoneCoords(ped, 31086, 0.0, 0.0, 0.0)
    local spot = aim + forward * distance + vector3(0.0, 0.0, camera.Height)

    local probe = StartExpensiveSynchronousShapeTestLosProbe(aim.x, aim.y, aim.z, spot.x, spot.y, spot.z, 1, subject, 0)
    local _, hit, hitAt = GetShapeTestResult(probe)

    if hit == 1 then
        spot = aim + (hitAt - aim) * 0.85
    end


    pauseCam = CreateCam('DEFAULT_SCRIPTED_CAMERA', true)
    SetCamFov(pauseCam, camera.Fov)

    if camera.Blur then
        SetCamUseShallowDofMode(pauseCam, true)
        SetCamNearDof(pauseCam, 0.4)
        SetCamFarDof(pauseCam, distance + 1.6)
        SetCamDofStrength(pauseCam, 1.0)
    end

    SetCamCoord(pauseCam, spot.x, spot.y, spot.z)
    PointCamAtCoord(pauseCam, aim.x, aim.y, aim.z)
    RenderScriptCams(true, false, 0, true, true)
end

local function closePause()
    if not pauseOpen then
        return
    end

    pauseOpen = false
    focusAt = GetGameTimer()
    ui:Close('pause')
    pauseCameraStop()
end

local function openPause()
    if pauseOpen or isOpen or ui:HasFocus() then
        return
    end

    pauseOpen = true

    ui:Open('pause', {
        name = GetPlayerName(PlayerId()),
        id = GetPlayerServerId(PlayerId()),
        server = MPConfig.Core.ServerName,
        menuKey = cfg.Key,
        lobby = started('mp_ranked'),
        shop = started('mp_shop'),
    }, { focus = true, cursor = true })
end

local function openFrontend(version, deeper)
    closePause()
    ActivateFrontendMenu(GetHashKey(version), false, -1)

    if not deeper then
        return
    end

    local giveUpAt = GetGameTimer() + 1500

    while not IsPauseMenuActive() and GetGameTimer() < giveUpAt do
        Wait(0)
    end

    Wait(100)
    PauseMenuceptionGoDeeper(0)
end

local pauseHandlers = {}

function pauseHandlers.resume()
    closePause()
    return { true }
end

pauseHandlers.close = pauseHandlers.resume
pauseHandlers.escape = pauseHandlers.resume

function pauseHandlers.menu()
    closePause()
    open()
    return { true }
end

function pauseHandlers.lobby()
    if not started('mp_ranked') then
        return { false, 'unavailable' }
    end

    closePause()
    exports.mp_ranked:OpenLobby()
    return { true }
end

function pauseHandlers.shop()
    if not started('mp_shop') then
        return { false, 'unavailable' }
    end

    closePause()
    exports.mp_shop:Open()
    return { true }
end

function pauseHandlers.map()
    openFrontend('FE_MENU_VERSION_MP_PAUSE', true)
    return { true }
end

function pauseHandlers.graphics()
    openFrontend('FE_MENU_VERSION_LANDING_MENU', false)
    return { true }
end

function pauseHandlers.settingsView()
    local ok, view = MP.callback.await('mp_menu:open')
    if not ok or type(view) ~= 'table' then
        return { false, 'unavailable' }
    end
    view = buildView(view)
    return {
        true,
        {
            settings = view.settings,
            keys = view.keys,
            crosshair = view.crosshair,
            sky = view.sky,
        },
    }
end

function pauseHandlers.setting(data)
    return handlers.setting(data)
end

function pauseHandlers.leave()
    return { MP.callback.await('mp_menu:leave') }
end

ui:Register('pause', function(action, data)
    local handler = pauseHandlers[action]

    if not handler then
        return { false, 'unknown_action' }
    end

    return handler(type(data) == 'table' and data or {})
end)

exports('IsPauseOpen', function()
    return pauseOpen
end)

if pause.Enabled then
    CreateThread(function()
        while true do
            Wait(0)

            local now = GetGameTimer()

            if IsPauseMenuActive() then
                frontendAt = now
            else
                DisableControlAction(0, CONTROL_PAUSE, true)
                DisableControlAction(0, CONTROL_PAUSE_ALT, true)

                if pauseOpen then
                    pauseCameraUpdate()
                    HideHudAndRadarThisFrame()
                else
                    if now >= focusCheckAt then
                        focusCheckAt = now + 150

                        if ui:HasFocus() then
                            focusAt = now
                        end
                    end

                    local pressed = IsDisabledControlJustReleased(0, CONTROL_PAUSE)
                        or IsDisabledControlJustReleased(0, CONTROL_PAUSE_ALT)
                    local settled = now - frontendAt > REOPEN_GUARD_MS and now - focusAt > REOPEN_GUARD_MS

                    if pressed and settled then
                        openPause()
                    end
                end
            end
        end
    end)
end

AddEventHandler('onResourceStop', function(resource)
    if resource ~= GetCurrentResourceName() then
        return
    end

    if isOpen then
        ui:Close('menu')
    end

    if pauseOpen then
        ui:Close('pause')
    end

    pauseCameraStop()
end)
