Appearance = {}

local config = MPConfig.Appearance
local M = AppearanceModel
local setHairTint = SetPedHairTint or SetPedHairColor

local function clampIndex(value, count)
    if count <= 0 then
        return 0
    end
    if value < 0 then
        return 0
    end
    if value >= count then
        return count - 1
    end
    return value
end

function Appearance.applyHeadBlend(ped, hb)
    SetPedHeadBlendData(
        ped,
        hb.shapeFirst,
        hb.shapeSecond,
        0,
        hb.skinFirst,
        hb.skinSecond,
        0,
        hb.shapeMix + 0.0,
        hb.skinMix + 0.0,
        0.0,
        false
    )
end

function Appearance.applyFaceFeature(ped, index, value)
    SetPedFaceFeature(ped, index - 1, value + 0.0)
end

function Appearance.applyOverlay(ped, index, overlay)
    local overlayId = index - 1
    local count = GetPedHeadOverlayNum(overlayId)
    local value = overlay.index
    if value ~= M.NO_OVERLAY and value >= count then
        value = M.NO_OVERLAY
    end
    SetPedHeadOverlay(ped, overlayId, value, overlay.opacity + 0.0)
    local colorType = M.OVERLAY_COLOR_TYPE[overlayId]
    if colorType then
        SetPedHeadOverlayColor(ped, overlayId, colorType, overlay.color, overlay.secondColor)
    end
end

function Appearance.applyHair(ped, hair)
    local cid = M.HAIR_COMPONENT
    local drawable = clampIndex(hair.style, GetNumberOfPedDrawableVariations(ped, cid))
    local texture = clampIndex(hair.texture, GetNumberOfPedTextureVariations(ped, cid, drawable))
    SetPedComponentVariation(ped, cid, drawable, texture, 0)
    setHairTint(ped, hair.color, hair.highlight)
end

function Appearance.applyComponent(ped, index, component)
    local cid = index - 1
    if cid == M.HAIR_COMPONENT then
        return
    end
    local drawable = clampIndex(component.drawable, GetNumberOfPedDrawableVariations(ped, cid))
    local texture = clampIndex(component.texture, GetNumberOfPedTextureVariations(ped, cid, drawable))
    SetPedComponentVariation(ped, cid, drawable, texture, 0)
end

function Appearance.applyProp(ped, index, prop)
    local propId = config.PropIds[index]
    if prop.drawable < 0 then
        ClearPedProp(ped, propId)
        return
    end
    local count = GetNumberOfPedPropDrawableVariations(ped, propId)
    if count <= 0 then
        ClearPedProp(ped, propId)
        return
    end
    local drawable = clampIndex(prop.drawable, count)
    local texture = clampIndex(prop.texture, GetNumberOfPedPropTextureVariations(ped, propId, drawable))
    SetPedPropIndex(ped, propId, drawable, texture, true)
end

function Appearance.apply(ped, data)
    if not data then
        return
    end
    Appearance.applyHeadBlend(ped, data.headBlend)
    for i = 1, M.FACE_FEATURES do
        Appearance.applyFaceFeature(ped, i, data.faceFeatures[i])
    end
    for i = 1, M.OVERLAYS do
        Appearance.applyOverlay(ped, i, data.headOverlays[i])
    end
    Appearance.applyHair(ped, data.hair)
    SetPedEyeColor(ped, data.eyeColor)
    for i = 1, M.COMPONENTS do
        Appearance.applyComponent(ped, i, data.components[i])
    end
    for i = 1, #config.PropIds do
        Appearance.applyProp(ped, i, data.props[i])
    end
end

function Appearance.setModel(model)
    local hash = MP.loadModel(model)
    if not hash then
        return false
    end
    if GetEntityModel(PlayerPedId()) ~= hash then
        SetPlayerModel(PlayerId(), hash)
    end
    SetModelAsNoLongerNeeded(hash)
    local ped = PlayerPedId()
    SetPedDefaultComponentVariation(ped)
    return ped
end

function Appearance.load(data)
    data = data or M.default(config.DefaultModel, config)
    local ped = Appearance.setModel(data.model)
    if not ped then
        data = M.default(config.DefaultModel, config)
        ped = Appearance.setModel(data.model)
        if not ped then
            return false
        end
    end
    Appearance.apply(ped, data)
    Appearance.current = M.copy(data)
    return true
end

function Appearance.limits(ped, data)
    local out = {
        components = {},
        props = {},
        overlays = {},
        hair = {},
        hairColors = GetNumHairColors(),
        makeupColors = GetNumMakeupColors(),
    }
    for i = 1, M.COMPONENTS do
        local cid = i - 1
        local drawable = cid == M.HAIR_COMPONENT and data.hair.style or data.components[i].drawable
        out.components[i] = {
            drawables = GetNumberOfPedDrawableVariations(ped, cid),
            textures = GetNumberOfPedTextureVariations(ped, cid, drawable),
        }
    end
    out.hair = out.components[M.HAIR_COMPONENT + 1]
    for i, propId in ipairs(config.PropIds) do
        local drawable = data.props[i].drawable
        out.props[i] = {
            drawables = GetNumberOfPedPropDrawableVariations(ped, propId),
            textures = drawable >= 0 and GetNumberOfPedPropTextureVariations(ped, propId, drawable) or 0,
        }
    end
    for i = 1, M.OVERLAYS do
        out.overlays[i] = GetPedHeadOverlayNum(i - 1)
    end
    return out
end

exports('Apply', function(ped, data)
    Appearance.apply(ped, data)
end)
exports('Load', function(data)
    return Appearance.load(data)
end)
exports('GetCurrent', function()
    return Appearance.current and M.copy(Appearance.current) or nil
end)
