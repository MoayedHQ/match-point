local cfg = MPConfig.Shop
local WEAPONS = {}
for _, name in ipairs(cfg.SkinWeapons or {}) do
    WEAPONS[#WEAPONS + 1] = { hash = GetHashKey(name), name = name:upper(), mk2 = name:upper():sub(-4) == '_MK2' }
end

local effects = {}
for _, item in ipairs(cfg.Items) do
    if item.effect then
        effects[item.key] = item.effect
    end
end

local tint = 0
local tintMk2 = 0
local only = nil
local running = false

local function applyTint()
    local ped = PlayerPedId()
    for _, weapon in ipairs(WEAPONS) do
        if HasPedGotWeapon(ped, weapon.hash, false) then
            local wanted = (only == nil or only == weapon.name) and (weapon.mk2 and tintMk2 or tint) or 0
            if GetPedWeaponTintIndex(ped, weapon.hash) ~= wanted then
                SetPedWeaponTintIndex(ped, weapon.hash, wanted)
            end
        end
    end
end

RegisterNetEvent('mp_shop:cosmetics', function(data)
    if type(data) ~= 'table' then
        return
    end
    tint = tonumber(data.tint) or 0
    tintMk2 = tonumber(data.tintMk2) or tint
    only = type(data.weapon) == 'string' and data.weapon:upper() or nil
    applyTint()
    if (tint == 0 and tintMk2 == 0) or running then
        return
    end
    running = true
    CreateThread(function()
        while tint ~= 0 or tintMk2 ~= 0 do
            applyTint()
            Wait(1000)
        end
        running = false
    end)
end)

RegisterNetEvent('mp_shop:effect', function(data)
    local effect = type(data) == 'table' and effects[data.key]
    if not effect then
        return
    end
    RequestNamedPtfxAsset(effect.dict)
    local deadline = GetGameTimer() + 1500
    while not HasNamedPtfxAssetLoaded(effect.dict) do
        if GetGameTimer() > deadline then
            return
        end
        Wait(0)
    end
    UseParticleFxAsset(effect.dict)
    StartParticleFxNonLoopedAtCoord(
        effect.name,
        data.x,
        data.y,
        data.z,
        0.0,
        0.0,
        0.0,
        effect.scale,
        false,
        false,
        false
    )
    RemoveNamedPtfxAsset(effect.dict)
end)
