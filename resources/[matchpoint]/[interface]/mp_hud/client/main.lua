local cfg = MPConfig.Hud
local LABEL_PREFIX = 'mp:id:'
local UNARMED = GetHashKey('WEAPON_UNARMED')

local UIReady = false
local Visible = false
local LastHealth = -1
local LastArmour = -1
local LastWeapon = nil
local LastAmmo = -1
local LastReserve = -1
local IsTalking = false
local VoiceRange = 2
local LastLabel = nil

local weaponIcons = {}
for name, icon in pairs(cfg.WeaponIcons) do
    weaponIcons[GetHashKey(name)] = icon
end

local LocalIdentity = {
    displayName = GetPlayerName(PlayerId()),
    avatar = cfg.Avatar.Fallback,
    source = 'fallback',
}

local function isLoaded()
    return GetResourceState('mp_base') == 'started' and exports.mp_base:IsLoaded() == true
end

local function ownLabel()
    local entry = GlobalState[LABEL_PREFIX .. GetPlayerServerId(PlayerId())]
    if type(entry) == 'table' and entry.l then
        return tostring(entry.l)
    end
    local accountId = isLoaded() and exports.mp_base:GetAccountId() or nil
    return accountId and tostring(accountId) or tostring(GetPlayerServerId(PlayerId()))
end

local function editorOpen()
    return GetResourceState('mp_appearance') == 'started' and exports.mp_appearance:IsEditorOpen() == true
end

local function jailed()
    return GetResourceState('mp_jail') == 'started' and exports.mp_jail:IsInJailScene() == true
end

local function lobbyOpen()
    return GetResourceState('mp_ranked') == 'started' and exports.mp_ranked:IsLobbyOpen() == true
end

local function menuOpen()
    return GetResourceState('mp_menu') == 'started' and exports.mp_menu:IsOpen() == true
end

local function shopOpen()
    return GetResourceState('mp_shop') == 'started' and exports.mp_shop:IsOpen() == true
end

local function shouldShow()
    return cfg.Enabled
        and isLoaded()
        and not IsPauseMenuActive()
        and not IsScreenFadedOut()
        and not editorOpen()
        and not jailed()
        and not lobbyOpen()
        and not menuOpen()
        and not shopOpen()
end

local function UpdatePlayerHUD(force)
    if not UIReady or not cfg.Enabled or not cfg.PlayerHUD.Enabled then
        return
    end

    local ped = PlayerPedId()
    local maxHealth = GetEntityMaxHealth(ped)
    local currentHealth = GetEntityHealth(ped)

    if maxHealth <= 100 then
        maxHealth = 200
        if currentHealth > 200 then
            currentHealth = 200
        end
    end

    local healthPercent = math.floor(((currentHealth - 100) / (maxHealth - 100)) * 100)
    if healthPercent < 0 then
        healthPercent = 0
    end
    if healthPercent > 100 then
        healthPercent = 100
    end
    if IsEntityDead(ped) then
        healthPercent = 0
    end

    local armour = math.max(0, math.min(100, GetPedArmour(ped)))
    local label = ownLabel()
    if force or healthPercent ~= LastHealth or armour ~= LastArmour or label ~= LastLabel then
        LastHealth = healthPercent
        LastArmour = armour
        LastLabel = label
        SendNUIMessage({
            action = 'hud:update',
            data = {
                health = healthPercent,
                armour = armour,
                playerName = LocalIdentity.displayName,
                serverId = label,
                avatar = LocalIdentity.avatar,
                source = LocalIdentity.source,
            },
        })
    end
end

local function UpdateWeaponHUD()
    if not UIReady or not cfg.Enabled or not cfg.WeaponHUD.Enabled then
        return
    end

    local ped = PlayerPedId()
    local weapon = GetSelectedPedWeapon(ped)
    local isArmed = IsPedArmed(ped, 7) or IsPedArmed(ped, 1) or weapon ~= UNARMED

    if not isArmed and cfg.WeaponHUD.HideWhenUnarmed then
        if LastWeapon ~= UNARMED then
            LastWeapon = UNARMED
            LastAmmo = -1
            LastReserve = -1
            SendNUIMessage({
                action = 'weapon:update',
                data = { visible = false, weapon = 'unarmed', ammo = 0, reserve = 0 },
            })
        end
        return
    end

    local weaponName = weaponIcons[weapon] or 'pistol'
    local _, ammoInClip = GetAmmoInClip(ped, weapon)
    local totalAmmo = GetAmmoInPedWeapon(ped, weapon)
    local reserveAmmo = totalAmmo - ammoInClip
    if reserveAmmo < 0 then
        reserveAmmo = 0
    end

    if weapon ~= LastWeapon or ammoInClip ~= LastAmmo or reserveAmmo ~= LastReserve then
        LastWeapon = weapon
        LastAmmo = ammoInClip
        LastReserve = reserveAmmo
        SendNUIMessage({
            action = 'weapon:update',
            data = { visible = true, weapon = weaponName, ammo = ammoInClip, reserve = reserveAmmo },
        })
    end
end

local GhostTalk = false

local function UpdateVoice()
    if not UIReady or not cfg.Enabled or not cfg.PlayerHUD.Enabled or not cfg.Voice.Enabled then
        return
    end
    local player = PlayerId()
    local talking = not GhostTalk and (NetworkIsPlayerTalking(player) or MumbleIsPlayerTalking(player))
    if talking ~= IsTalking then
        IsTalking = talking
        SendNUIMessage({ action = 'voice:update', data = { talking = IsTalking, range = VoiceRange } })
    end
end

local function setVisible(value)
    if value == Visible then
        return
    end
    Visible = value
    SendNUIMessage({ action = 'hud:visible', data = { visible = value } })
end

RegisterNUICallback('uiReady', function(_, cb)
    UIReady = true
    Visible = false
    LastHealth = -1
    LastWeapon = nil
    SendNUIMessage({
        action = 'config:update',
        data = {
            scale = cfg.Scale,
            healthConfig = cfg.Health,
            avatarConfig = cfg.Avatar,
            weaponImagePath = cfg.WeaponImagePath,
            useInventoryImages = false,
            vehicleConfig = cfg.VehicleHUD,
            WeaponHUD = cfg.WeaponHUD,
        },
    })
    if isLoaded() then
        TriggerServerEvent('mp_hud:requestIdentity')
    end
    UpdatePlayerHUD(true)
    UpdateWeaponHUD()
    UpdateVoice()
    SendNUIMessage({ action = 'voice:update', data = { talking = IsTalking, range = VoiceRange } })
    cb(1)
end)

AddEventHandler('mp:client:session', function(_, first)
    if first then
        LastHealth = -1
        LastWeapon = nil
        TriggerServerEvent('mp_hud:requestIdentity')
    end
end)

RegisterNetEvent('mp_hud:identity', function(identity)
    if type(identity) ~= 'table' then
        return
    end
    LocalIdentity.displayName = type(identity.displayName) == 'string' and identity.displayName
        or LocalIdentity.displayName
    LocalIdentity.avatar = type(identity.avatar) == 'string' and identity.avatar or cfg.Avatar.Fallback
    LocalIdentity.source = identity.source == 'discord' and 'discord' or 'fallback'
    UpdatePlayerHUD(true)
end)

AddStateBagChangeHandler(nil, 'global', function(_, key)
    if key == LABEL_PREFIX .. GetPlayerServerId(PlayerId()) then
        SetTimeout(0, function()
            UpdatePlayerHUD(true)
        end)
    end
end)

CreateThread(function()
    while true do
        Wait(cfg.UpdateRates.Visibility)
        if UIReady then
            setVisible(shouldShow())
        end
        DisplayRadar(false)
    end
end)

CreateThread(function()
    while true do
        Wait(cfg.UpdateRates.Health)
        if UIReady and Visible then
            UpdatePlayerHUD()
        end
    end
end)

CreateThread(function()
    while true do
        Wait(cfg.UpdateRates.Weapon)
        if UIReady and Visible then
            UpdateWeaponHUD()
        end
    end
end)

CreateThread(function()
    while true do
        Wait(cfg.UpdateRates.Voice)
        if UIReady and Visible then
            UpdateVoice()
        end
    end
end)

local function SetVoiceRange(mode)
    mode = math.tointeger(tonumber(mode))
    if not mode or mode == VoiceRange then
        return
    end
    VoiceRange = mode
    if UIReady then
        SendNUIMessage({ action = 'voice:update', data = { talking = IsTalking, range = VoiceRange } })
    end
end

RegisterNetEvent('pma-voice:setTalkingMode', SetVoiceRange)

AddStateBagChangeHandler('proximity', ('player:%d'):format(GetPlayerServerId(PlayerId())), function(_, _, value)
    if type(value) == 'table' then
        SetVoiceRange(value.index)
    end
end)

CreateThread(function()
    local proximity = LocalPlayer.state.proximity
    if type(proximity) == 'table' then
        SetVoiceRange(proximity.index)
    end
end)

CreateThread(function()
    while true do
        Wait(3000)
        if UIReady and Visible then
            SendNUIMessage({
                action = 'stats:update',
                data = {
                    online = GlobalState['mp:online'] or 0,
                    time = ('%02d:%02d'):format(GetClockHours(), GetClockMinutes()),
                },
            })
        end
    end
end)

local LastInVehicle = false
local LastSpeed = -1
local LastFuel = -1
local LastGear = nil

CreateThread(function()
    while true do
        local sleep = 350
        if UIReady and Visible and cfg.VehicleHUD.Enabled then
            local ped = PlayerPedId()
            local inVeh = IsPedInAnyVehicle(ped, false)

            if inVeh then
                sleep = 65
                local veh = GetVehiclePedIsIn(ped, false)

                local speedMultiplier = cfg.VehicleHUD.SpeedUnit == 'MPH' and 2.236936 or 3.6
                local speed = math.floor(GetEntitySpeed(veh) * speedMultiplier)

                local fuel = 100
                if Entity(veh).state.fuel ~= nil then
                    fuel = math.floor(Entity(veh).state.fuel)
                else
                    fuel = math.floor(GetVehicleFuelLevel(veh))
                end

                local gear = GetVehicleCurrentGear(veh)
                if gear == 0 and speed > 1 then
                    gear = 'R'
                elseif gear == 0 then
                    gear = 'N'
                end

                if not LastInVehicle or speed ~= LastSpeed or fuel ~= LastFuel or gear ~= LastGear then
                    LastInVehicle = true
                    LastSpeed = speed
                    LastFuel = fuel
                    LastGear = gear
                    SendNUIMessage({
                        action = 'vehicle:update',
                        data = {
                            inVehicle = true,
                            speed = speed,
                            speedUnit = cfg.VehicleHUD.SpeedUnit,
                            fuel = fuel,
                            gear = gear,
                        },
                    })
                end
            elseif LastInVehicle then
                LastInVehicle = false
                LastSpeed = -1
                LastFuel = -1
                LastGear = nil
                SendNUIMessage({
                    action = 'vehicle:update',
                    data = { inVehicle = false, speed = 0, speedUnit = cfg.VehicleHUD.SpeedUnit, fuel = 0 },
                })
            end
        end
        Wait(sleep)
    end
end)

local function voiceReady()
    return GetResourceState('pma-voice') == 'started'
end

local function setGhostTalk(value)
    if value == GhostTalk then
        return
    end
    GhostTalk = value
    if voiceReady() then
        if value then
            exports['pma-voice']:overrideProximityRange(0.01, true)
        else
            exports['pma-voice']:clearProximityOverride()
        end
    end
end

CreateThread(function()
    if not (cfg.Voice and cfg.Voice.MuteUnfocused) then
        return
    end
    local lastPress = 0
    local lastTalk = 0
    while true do
        Wait(100)
        local now = GetGameTimer()
        local pressed = IsControlPressed(0, 249) or IsDisabledControlPressed(0, 249)
        local talking = MumbleIsPlayerTalking(PlayerId())
        if pressed then
            lastPress = now
        end
        if talking then
            lastTalk = now
        end
        if GhostTalk then
            if pressed or now - lastTalk > 400 then
                setGhostTalk(false)
            end
        elseif talking and now - lastPress > 600 and not IsNuiFocused() and LocalPlayer.state.radioActive ~= true then
            setGhostTalk(true)
        end
    end
end)

AddEventHandler('onResourceStop', function(resource)
    if resource == GetCurrentResourceName() and GhostTalk and voiceReady() then
        exports['pma-voice']:clearProximityOverride()
    end
end)
