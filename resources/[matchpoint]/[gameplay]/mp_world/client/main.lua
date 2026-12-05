local cfg = MPConfig.World

local lobby = MPConfig.Lobby
local ATTACK_CONTROLS = { 24, 69, 92, 106, 140, 141, 142, 257, 263, 264, 331 }

local WEAPON_CONTROLS =
    { 12, 13, 14, 15, 16, 17, 37, 99, 100, 115, 116, 157, 158, 159, 160, 161, 162, 163, 164, 165, 261, 262 }

local function applyStatic()
    local player = PlayerId()
    if cfg.MaxWantedLevel then
        SetMaxWantedLevel(cfg.MaxWantedLevel)
    end
    if cfg.DisableDispatch then
        for service = 1, 15 do
            EnableDispatchService(service, false)
        end
        SetCreateRandomCops(false)
        SetCreateRandomCopsNotOnScenarios(false)
        SetCreateRandomCopsOnScenarios(false)
    end
    if cfg.DisableScenarios then
        SetGarbageTrucks(false)
        SetRandomBoats(false)
    end
    if cfg.DisableRandomTrains then
        SetRandomTrains(false)
    end
    if cfg.DisableAmbientSirens then
        DistantCopCarSirens(false)
    end
    if cfg.DisableHealthRegen then
        SetPlayerHealthRechargeMultiplier(player, 0.0)
    end
end

CreateThread(function()
    local tick = 0
    while true do
        if tick % 5 == 0 then
            applyStatic()
        end
        tick = tick + 1
        local ped = PlayerPedId()
        if cfg.MaxWantedLevel == 0 and GetPlayerWantedLevel(PlayerId()) > 0 then
            ClearPlayerWantedLevel(PlayerId())
        end
        if cfg.DisableWeaponPickups then
            SetPedDropsWeaponsWhenDead(ped, false)
        end
        if cfg.DisableIdleCamera then
            InvalidateIdleCam()
            InvalidateVehicleIdleCam()
        end
        Wait(2000)
    end
end)

local inLobby = false
local inRing = false
local ring = lobby.FightRing
local UNARMED = GetHashKey('WEAPON_UNARMED')

local function insideRing(coords)
    if not ring or not ring.Enabled then
        return false
    end
    local dz = coords.z - lobby.Center.z
    return math.abs(coords.x - (lobby.Center.x + ring.Offset[1])) <= ring.HalfSize
        and math.abs(coords.y - (lobby.Center.y + ring.Offset[2])) <= ring.HalfSize
        and dz >= ring.MinZ
        and dz <= ring.MaxZ
end

CreateThread(function()
    while lobby.BlockCombat do
        local ped = PlayerPedId()
        local coords = GetEntityCoords(ped)
        inLobby = math.abs(coords.x - lobby.Center.x) <= lobby.HalfExtent
            and math.abs(coords.y - lobby.Center.y) <= lobby.HalfExtent
        local nowRing = inLobby and insideRing(coords) and not IsEntityDead(ped)
        if nowRing then
            if GetSelectedPedWeapon(ped) ~= UNARMED then
                SetCurrentPedWeapon(ped, UNARMED, true)
            end
        elseif inRing and not IsEntityDead(ped) then
            SetEntityHealth(ped, GetEntityMaxHealth(ped))
        end
        inRing = nowRing
        Wait(inLobby and 150 or 400)
    end
end)

CreateThread(function()
    local player = PlayerId()
    local disableControl, disableFiring, hideHud = DisableControlAction, DisablePlayerFiring, HideHudComponentThisFrame
    local ignoreWheel, blockWheel = HudWeaponWheelIgnoreSelection, BlockWeaponWheelThisFrame
    local pedDensity, scenarioDensity = SetPedDensityMultiplierThisFrame, SetScenarioPedDensityMultiplierThisFrame
    local vehicleDensity, randomDensity, parkedDensity =
        SetVehicleDensityMultiplierThisFrame,
        SetRandomVehicleDensityMultiplierThisFrame,
        SetParkedVehicleDensityMultiplierThisFrame
    local vehicleRewards = DisablePlayerVehicleRewards

    local weaponControls = cfg.DisableWeaponHotkeys and WEAPON_CONTROLS or {}
    local weaponCount, attackCount = #weaponControls, #ATTACK_CONTROLS
    local hud = cfg.HideHudComponents or {}
    local hudCount = #hud
    local wheel, rewards = cfg.DisableWeaponWheel, cfg.DisableVehicleRewards
    local noStealth = (MPConfig.Crouch or {}).Enabled ~= false and (MPConfig.Crouch or {}).DisableStealth ~= false
    local ped, scenario, vehicle, parked =
        cfg.PedDensity, cfg.ScenarioPedDensity, cfg.VehicleDensity, cfg.ParkedVehicleDensity
    local empty = ped == 0.0 and scenario == 0.0 and vehicle == 0.0 and parked == 0.0
    local setPedBudget, setVehicleBudget = SetPedPopulationBudget, SetVehiclePopulationBudget
    if empty then
        SetNumberOfParkedVehicles(0)
        SetDistantCarsEnabled(false)
        SetFarDrawVehicles(false)
    end

    while true do
        if inLobby then
            if inRing then
                disableControl(0, 25, true)
            else
                disableFiring(player, true)
                for i = 1, attackCount do
                    disableControl(0, ATTACK_CONTROLS[i], true)
                end
            end
        end
        if wheel then
            ignoreWheel()
            blockWheel()
        end
        for i = 1, weaponCount do
            disableControl(0, weaponControls[i], true)
        end
        if noStealth then
            disableControl(0, 36, true)
        end
        for i = 1, hudCount do
            hideHud(hud[i])
        end
        pedDensity(ped)
        scenarioDensity(scenario, scenario)
        vehicleDensity(vehicle)
        randomDensity(vehicle)
        parkedDensity(parked)
        if empty then
            setPedBudget(0)
            setVehicleBudget(0)
        end
        if rewards then
            vehicleRewards(player)
        end
        Wait(0)
    end
end)

local weatherCfg = MPConfig.Weather
local appliedWeather = nil
local personal = nil
local SNOW = { XMAS = true, SNOW = true, BLIZZARD = true, SNOWLIGHT = true }
local SKY_KEYS = { skyCustom = true, skyWeather = true, skyTime = true, skyFreeze = true }

local validWeather = {}
for _, name in ipairs(weatherCfg.Types) do
    validWeather[name] = true
end

local function applyWeather(name, instant)
    if name == appliedWeather then
        return
    end
    local snowy = SNOW[name] == true
    SetForceVehicleTrails(snowy)
    SetForcePedFootstepsTracks(snowy)
    ClearOverrideWeather()
    ClearWeatherTypePersist()
    if instant or appliedWeather == nil then
        SetWeatherTypeNowPersist(name)
        SetWeatherTypeNow(name)
        SetWeatherTypePersist(name)
    else
        SetWeatherTypeOvertimePersist(name, weatherCfg.TransitionSeconds)
    end
    appliedWeather = name
end

local function worldMinutes(world)
    if world.freeze then
        return world.base
    end
    local elapsed = math.max(0, GetCloudTimeAsInt() - world.stamp)
    return (world.base + elapsed * (world.rate or weatherCfg.MinutesPerSecond)) % 1440
end

local function readPersonal(keepClock)
    local previous = personal
    personal = nil
    if GetResourceState('mp_base') ~= 'started' then
        return
    end
    local base = exports.mp_base
    if base:GetSetting('skyCustom') ~= true then
        return
    end
    local weather = base:GetSetting('skyWeather')
    local minutes = math.floor(tonumber(base:GetSetting('skyTime')) or 720)
    personal = {
        weather = validWeather[weather] and weather or weatherCfg.Default.weather,
        base = math.max(0, math.min(1439, minutes)),
        stamp = keepClock and previous and previous.stamp or GetCloudTimeAsInt(),
        freeze = base:GetSetting('skyFreeze') ~= false,
    }
end

local function refreshSky(instant)
    local world = personal or GlobalState['mp:world']
    if type(world) ~= 'table' or not world.base then
        return
    end
    local minutes = worldMinutes(world)
    NetworkOverrideClockTime(math.floor(minutes / 60), math.floor(minutes % 60), math.floor((minutes * 60) % 60))
    if world.weather then
        applyWeather(world.weather, instant)
    end
    SetRainLevel(-1.0)
end

AddStateBagChangeHandler('mp:world', 'global', function(_, _, value)
    if not personal and type(value) == 'table' and value.weather then
        applyWeather(value.weather, false)
    end
end)

AddEventHandler('mp:client:settingChanged', function(key)
    if not SKY_KEYS[key] then
        return
    end
    readPersonal(key == 'skyWeather')
    refreshSky(true)
end)

AddEventHandler('mp:client:session', function()
    readPersonal(true)
    refreshSky(true)
end)

exports('HasPersonalSky', function()
    return personal ~= nil
end)

CreateThread(function()
    readPersonal(false)
    while true do
        refreshSky(false)
        Wait(1000)
    end
end)
