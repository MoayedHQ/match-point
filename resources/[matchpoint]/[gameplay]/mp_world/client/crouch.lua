local cfg = MPConfig.Crouch or {}
if cfg.Enabled == false then
    return
end

local CLIPSET = 'move_ped_crouched'
local STRAFE = 'move_ped_crouched_strafing'
local cooldown = cfg.CooldownMs or 500
local crouched = false
local lastToggle = 0

local function loadClipset(name)
    if HasAnimSetLoaded(name) then
        return true
    end
    RequestAnimSet(name)
    local deadline = GetGameTimer() + 2000
    while not HasAnimSetLoaded(name) do
        if GetGameTimer() > deadline then
            return false
        end
        Wait(10)
    end
    return true
end

local function blocked(ped)
    return IsEntityDead(ped)
        or IsPedInAnyVehicle(ped, true)
        or IsPedFalling(ped)
        or IsPedRagdoll(ped)
        or IsPedSwimming(ped)
        or IsPedSwimmingUnderWater(ped)
        or IsPedClimbing(ped)
        or IsPedJumping(ped)
        or IsPauseMenuActive()
end

local function stand()
    if not crouched then
        return
    end
    crouched = false
    local ped = PlayerPedId()
    ResetPedMovementClipset(ped, 0.5)
    ResetPedStrafeClipset(ped)
    RemoveAnimSet(CLIPSET)
    RemoveAnimSet(STRAFE)
end

local function watch()
    CreateThread(function()
        while crouched do
            local ped = PlayerPedId()
            if blocked(ped) then
                stand()
                break
            end
            if GetPedStealthMovement(ped) then
                SetPedStealthMovement(ped, false, 'DEFAULT_ACTION')
            end
            Wait(250)
        end
    end)
end

local function crouch()
    local ped = PlayerPedId()
    if blocked(ped) then
        return
    end
    if not loadClipset(CLIPSET) or not loadClipset(STRAFE) then
        return
    end
    SetPedStealthMovement(ped, false, 'DEFAULT_ACTION')
    SetPedMovementClipset(ped, CLIPSET, 0.5)
    SetPedStrafeClipset(ped, STRAFE)
    crouched = true
    watch()
end

RegisterCommand('+mp_crouch', function()
    local now = GetGameTimer()
    if now - lastToggle < cooldown then
        return
    end
    lastToggle = now
    if crouched then
        stand()
    else
        crouch()
    end
end, false)
RegisterCommand('-mp_crouch', function() end, false)
RegisterKeyMapping('+mp_crouch', 'Crouch', 'keyboard', cfg.Key or 'LCONTROL')

AddEventHandler('onResourceStop', function(resource)
    if resource == GetCurrentResourceName() then
        stand()
    end
end)

exports('IsCrouching', function()
    return crouched
end)
