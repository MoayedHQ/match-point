local cfg = MPConfig.Recoil
if type(cfg) ~= 'table' or not cfg.Enabled then
    return
end

local kicks = {}
for name, value in pairs(cfg.Groups or {}) do
    kicks[GetHashKey(name)] = value
end

local scale = 1.0
local baseShake = {}
local shakenWeapon, shakenScale = nil, nil

local function readScale()
    local value = nil
    if GetResourceState('mp_base') == 'started' then
        value = exports.mp_base:GetSetting('recoil')
    end
    value = tonumber(value)
    scale = value and math.max(0.0, math.min(1.0, value / 100.0)) or 1.0
end

local function applyShake(weapon)
    if shakenWeapon == weapon and shakenScale == scale then
        return
    end
    if baseShake[weapon] == nil then
        baseShake[weapon] = GetWeaponRecoilShakeAmplitude(weapon)
    end
    SetWeaponRecoilShakeAmplitude(weapon, baseShake[weapon] * scale)
    shakenWeapon, shakenScale = weapon, scale
end

AddEventHandler('mp:client:settingChanged', function(key)
    if key == 'recoil' then
        readScale()
    end
end)
AddEventHandler('mp:client:session', readScale)
CreateThread(readScale)

CreateThread(function()
    while true do
        local ped = PlayerPedId()
        if IsPedArmed(ped, 4) then
            local weapon = GetSelectedPedWeapon(ped)
            applyShake(weapon)
            if scale > 0.0 and IsPedShooting(ped) then
                local kick = (kicks[GetWeapontypeGroup(weapon)] or cfg.DefaultKick) * scale
                if GetFollowPedCamViewMode() == 4 then
                    kick = kick * (cfg.FirstPersonScale or 1.0)
                end
                SetGameplayCamRelativePitch(GetGameplayCamRelativePitch() + kick, 1.0)
            end
            Wait(0)
        else
            Wait(300)
        end
    end
end)

AddEventHandler('onResourceStop', function(resource)
    if resource ~= GetCurrentResourceName() then
        return
    end
    for weapon, amplitude in pairs(baseShake) do
        SetWeaponRecoilShakeAmplitude(weapon, amplitude)
    end
end)
