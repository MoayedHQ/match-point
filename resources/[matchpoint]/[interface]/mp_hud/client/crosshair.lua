local cfg = MPConfig.Crosshair

local styles, colors = {}, {}
for _, entry in ipairs(cfg.Styles) do
    styles[entry.key] = entry
end
for _, entry in ipairs(cfg.Colors) do
    colors[entry.key] = entry.hex
end

local KEYS = {
    crosshairStyle = true,
    crosshairColor = true,
    crosshairSize = true,
    crosshairThickness = true,
    crosshairOpacity = true,
    crosshairOutline = true,
}

local current = { custom = false }
local shown = false

local function setting(key)
    if GetResourceState('mp_base') ~= 'started' then
        return nil
    end
    return exports.mp_base:GetSetting(key)
end

local function ranged(key, spec)
    local value = tonumber(setting(key))
    if not value then
        return spec.default
    end
    return math.max(spec.min, math.min(spec.max, value))
end

local function push()
    SendNUIMessage({
        action = 'crosshair:update',
        data = {
            visible = shown and current.custom,
            stroke = current.stroke,
            fill = current.fill,
            color = current.color,
            size = current.size,
            thickness = current.thickness,
            opacity = current.opacity,
            outline = current.outline,
        },
    })
end

local function read()
    local style = styles[setting('crosshairStyle')] or styles.default
    current = {
        custom = style.stroke ~= nil or style.fill ~= nil,
        stroke = style.stroke,
        fill = style.fill,
        color = colors[setting('crosshairColor')] or colors.white,
        size = ranged('crosshairSize', cfg.Size),
        thickness = ranged('crosshairThickness', cfg.Thickness),
        opacity = ranged('crosshairOpacity', cfg.Opacity),
        outline = setting('crosshairOutline') == true,
    }
    push()
end

AddEventHandler('mp:client:settingChanged', function(key)
    if KEYS[key] then
        read()
    end
end)
AddEventHandler('mp:client:session', read)

RegisterNUICallback('crosshairReady', function(_, cb)
    read()
    cb(1)
end)

CreateThread(function()
    while true do
        local active = false
        if current.custom then
            local ped = PlayerPedId()
            active = IsPedArmed(ped, 4) and not IsPedInAnyVehicle(ped, false) and not IsEntityDead(ped)
        end
        if active ~= shown then
            shown = active
            push()
        end
        if active then
            HideHudComponentThisFrame(14)
            Wait(0)
        else
            Wait(250)
        end
    end
end)
