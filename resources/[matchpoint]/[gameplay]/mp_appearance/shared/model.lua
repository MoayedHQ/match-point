AppearanceModel = {}

local S = MP.schema
local util = MP.util

AppearanceModel.VERSION = 1
AppearanceModel.COMPONENTS = 12
AppearanceModel.FACE_FEATURES = 20
AppearanceModel.OVERLAYS = 13
AppearanceModel.HAIR_COMPONENT = 2
AppearanceModel.NO_OVERLAY = 255
AppearanceModel.OVERLAY_COLOR_TYPE = { [1] = 1, [2] = 1, [5] = 2, [8] = 2, [10] = 1 }

local function fixed(item, n)
    return S.array(item, n, n)
end

local specCache = {}

local function buildSpec(config)
    if specCache[config] then
        return specCache[config]
    end
    local spec = S.object({
        version = S.int(1, AppearanceModel.VERSION),
        model = S.enum(config.Models),
        headBlend = S.object({
            shapeFirst = S.int(0, 45),
            shapeSecond = S.int(0, 45),
            skinFirst = S.int(0, 45),
            skinSecond = S.int(0, 45),
            shapeMix = S.number(0, 1),
            skinMix = S.number(0, 1),
        }),
        faceFeatures = fixed(S.number(-1, 1), AppearanceModel.FACE_FEATURES),
        headOverlays = fixed(
            S.object({
                index = S.int(0, 255),
                opacity = S.number(0, 1),
                color = S.int(0, 63),
                secondColor = S.int(0, 63),
            }),
            AppearanceModel.OVERLAYS
        ),
        hair = S.object({
            style = S.int(0, 1023),
            texture = S.int(0, 63),
            color = S.int(0, 63),
            highlight = S.int(0, 63),
        }),
        eyeColor = S.int(0, 31),
        components = fixed(S.object({ drawable = S.int(0, 1023), texture = S.int(0, 63) }), AppearanceModel.COMPONENTS),
        props = fixed(S.object({ drawable = S.int(-1, 1023), texture = S.int(0, 63) }), #config.PropIds),
    })
    specCache[config] = spec
    return spec
end

local function blacklisted(list, value)
    if not list then
        return false
    end
    for i = 1, #list do
        if list[i] == value then
            return true
        end
    end
    return false
end

function AppearanceModel.validate(data, config)
    config = config or MPConfig.Appearance
    local ok, normalized = S.check(buildSpec(config), data, 'appearance')
    if not ok then
        return false, normalized
    end

    for i, overlay in ipairs(normalized.headOverlays) do
        if overlay.index > 99 and overlay.index ~= AppearanceModel.NO_OVERLAY then
            return false, ('appearance.headOverlays[%d]: invalid index'):format(i)
        end
    end

    local blacklist = config.Blacklist and config.Blacklist[normalized.model]
    if blacklist then
        for i, component in ipairs(normalized.components) do
            if blacklisted(blacklist.components and blacklist.components[i - 1], component.drawable) then
                return false, ('component %d drawable %d is restricted'):format(i - 1, component.drawable)
            end
        end
        if
            blacklisted(
                blacklist.components and blacklist.components[AppearanceModel.HAIR_COMPONENT],
                normalized.hair.style
            )
        then
            return false, 'hair style is restricted'
        end
        for i, prop in ipairs(normalized.props) do
            local propId = config.PropIds[i]
            if prop.drawable >= 0 and blacklisted(blacklist.props and blacklist.props[propId], prop.drawable) then
                return false, ('prop %d drawable %d is restricted'):format(propId, prop.drawable)
            end
        end
    end
    return true, normalized
end

function AppearanceModel.default(model, config)
    config = config or MPConfig.Appearance
    model = model or config.DefaultModel
    local data = {
        version = AppearanceModel.VERSION,
        model = model,
        headBlend = { shapeFirst = 0, shapeSecond = 0, skinFirst = 0, skinSecond = 0, shapeMix = 0.5, skinMix = 0.5 },
        faceFeatures = {},
        headOverlays = {},
        hair = { style = 0, texture = 0, color = 0, highlight = 0 },
        eyeColor = 0,
        components = {},
        props = {},
    }
    for i = 1, AppearanceModel.FACE_FEATURES do
        data.faceFeatures[i] = 0.0
    end
    for i = 1, AppearanceModel.OVERLAYS do
        data.headOverlays[i] = { index = AppearanceModel.NO_OVERLAY, opacity = 1.0, color = 0, secondColor = 0 }
    end
    for i = 1, AppearanceModel.COMPONENTS do
        data.components[i] = { drawable = 0, texture = 0 }
    end
    for i = 1, #config.PropIds do
        data.props[i] = { drawable = -1, texture = 0 }
    end
    local outfit = config.DefaultOutfits and config.DefaultOutfits[model]
    if outfit and outfit.components then
        for componentId, value in pairs(outfit.components) do
            data.components[componentId + 1] = { drawable = value[1], texture = value[2] }
        end
    end
    return data
end

function AppearanceModel.decode(raw, config)
    if type(raw) ~= 'string' then
        return nil
    end
    local ok, decoded = pcall(json.decode, raw)
    if not ok or type(decoded) ~= 'table' then
        return nil
    end
    local valid, normalized = AppearanceModel.validate(decoded, config)
    if not valid then
        return nil
    end
    return normalized
end

AppearanceModel.copy = util.deepCopy
