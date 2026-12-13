local config = MPConfig.Appearance
local M = AppearanceModel
local ui = MPUI
local util = MP.util

local editor = nil
local TRANSITION_MS = 450

local propIndex = {}
for i, propId in ipairs(config.PropIds) do
    propIndex[tostring(propId)] = i
end

local function ok(data)
    return { ok = true, data = data }
end
local function fail(code)
    return { ok = false, error = code }
end

local function int(v, min, max)
    v = util.toInteger(v)
    if v == nil or v < min or v > max then
        return nil
    end
    return v
end

local function num(v, min, max)
    if not util.isFiniteNumber(v) then
        return nil
    end
    return util.clamp(v + 0.0, min, max)
end

local function view(state)
    local out = {
        model = state.model,
        headBlend = state.headBlend,
        faceFeatures = state.faceFeatures,
        hair = state.hair,
        eyeColor = state.eyeColor,
        components = {},
        props = {},
        overlays = {},
    }
    for i, part in ipairs(state.components) do
        out.components[tostring(i - 1)] = { d = part.drawable, t = part.texture }
    end
    for i, propId in ipairs(config.PropIds) do
        local part = state.props[i]
        out.props[tostring(propId)] = { d = part.drawable, t = part.texture }
    end
    for i, overlay in ipairs(state.headOverlays) do
        out.overlays[tostring(i - 1)] = {
            style = overlay.index == M.NO_OVERLAY and -1 or overlay.index,
            opacity = overlay.opacity,
            color = overlay.color,
            secondColor = overlay.secondColor,
        }
    end
    return out
end

local function options(ped)
    local out =
        { components = {}, props = {}, overlays = {}, hairRgb = {}, makeupRgb = {}, eyeColors = 32, parents = 46 }
    for cid = 0, M.COMPONENTS - 1 do
        out.components[tostring(cid)] = GetNumberOfPedDrawableVariations(ped, cid)
    end
    for _, propId in ipairs(config.PropIds) do
        out.props[tostring(propId)] = GetNumberOfPedPropDrawableVariations(ped, propId)
    end

    for i = 0, M.OVERLAYS - 1 do
        out.overlays[tostring(i)] = GetPedHeadOverlayNum(i)
    end

    for i = 0, math.min(GetNumHairColors(), 64) - 1 do
        local r, g, b = GetPedHairRgbColor(i)
        out.hairRgb[#out.hairRgb + 1] = ('#%02x%02x%02x'):format(r, g, b)
    end

    for i = 0, math.min(GetNumMakeupColors(), 64) - 1 do
        local r, g, b = GetPedMakeupRgbColor(i)
        out.makeupRgb[#out.makeupRgb + 1] = ('#%02x%02x%02x'):format(r, g, b)
    end

    out.hairStyles = out.components['2']
    return out
end

local function around(x, y, z)
    local h = math.rad(editor.heading)
    local sin, cos = math.sin(h), math.cos(h)
    local c = editor.anchor
    return vector3(c.x + cos * x - sin * y, c.y + sin * x + cos * y, c.z + z)
end

local function offsetFrom(base, x, y, z)
    local h = math.rad(editor.heading)
    local sin, cos = math.sin(h), math.cos(h)
    return vector3(base.x + cos * x - sin * y, base.y + sin * x + cos * y, base.z + z)
end

local BONE_TAGS = {
    SKEL_R_Hand = 57005,
    SKEL_L_Hand = 18905,
    SKEL_R_Forearm = 43810,
    SKEL_L_Forearm = 61163,
    SKEL_Head = 31086,
    SKEL_Neck_1 = 39317,
    SKEL_Spine3 = 24818,
    SKEL_L_Foot = 14201,
    SKEL_R_Foot = 52301,
}

local function boneWorld(ped, name)
    local tag = type(name) == 'number' and name or BONE_TAGS[name]
    if not tag then
        return nil
    end
    local idx = GetPedBoneIndex(ped, tag)
    if not idx or idx == -1 then
        return nil
    end
    return GetPedBoneCoords(ped, tag, 0.0, 0.0, 0.0)
end

local function buildCamera()
    local preset = config.Camera[editor.preset] or config.Camera.full
    local scale = 1.0 - editor.zoom
    local pos = around(preset.offset[1], preset.offset[2] * scale, preset.offset[3])
    local target = around(preset.point[1], preset.point[2], preset.point[3])
    local cam = CreateCamWithParams('DEFAULT_SCRIPTED_CAMERA', pos.x, pos.y, pos.z, 0.0, 0.0, 0.0, preset.fov, false, 0)
    PointCamAtCoord(cam, target.x, target.y, target.z)
    return cam
end

local function applyCamera(interpolate)
    local nextCam = buildCamera()
    if editor.cam and interpolate then
        SetCamActiveWithInterp(nextCam, editor.cam, TRANSITION_MS, 1, 1)
        local previous = editor.cam
        SetTimeout(TRANSITION_MS + 50, function()
            if DoesCamExist(previous) then
                DestroyCam(previous, false)
            end
        end)
    else
        if editor.cam then
            DestroyCam(editor.cam, false)
        end
        SetCamActive(nextCam, true)
    end
    editor.cam = nextCam
    RenderScriptCams(true, false, 0, true, true)
end

local function stopShowcase()
    if not editor or not editor.showcase then
        return
    end
    editor.showcase = nil
    local ped = PlayerPedId()
    ClearPedTasks(ped)
    applyCamera(true)
end

local function startShowcase(key)
    if not editor then
        return
    end

    local entry = config.Showcase and config.Showcase[key]
    if not entry then
        return stopShowcase()
    end

    if editor.showcase and editor.showcase.key == key then
        return
    end
    
    editor.showcase = { key = key, entry = entry }
    local ped = PlayerPedId()
    ClearPedTasks(ped)
    if entry.anim then
        local dict, name, flag = entry.anim[1], entry.anim[2], entry.anim[3] or 49
        RequestAnimDict(dict)
        local started = GetGameTimer()
        CreateThread(function()
            while not HasAnimDictLoaded(dict) and GetGameTimer() - started < 1000 do
                Wait(0)
            end
            if HasAnimDictLoaded(dict) and editor and editor.showcase and editor.showcase.key == key then
                TaskPlayAnim(ped, dict, name, 8.0, -8.0, -1, flag, 0.0, false, false, false)
            end
        end)
    end
end

local function driveShowcase(session)
    local ped = PlayerPedId()
    local entry = session.showcase.entry
    local base = boneWorld(ped, entry.bone) or session.anchor
    local scale = 1.0 - session.zoom
    local pos = offsetFrom(base, entry.cam[1], entry.cam[2] * scale, entry.cam[3])
    local pt = entry.point or { 0.0, 0.0, 0.0 }
    local tgt = offsetFrom(base, pt[1], pt[2], pt[3])
    if session.cam and DoesCamExist(session.cam) then
        local cur = GetCamCoord(session.cam)
        SetCamCoord(
            session.cam,
            cur.x + (pos.x - cur.x) * 0.2,
            cur.y + (pos.y - cur.y) * 0.2,
            cur.z + (pos.z - cur.z) * 0.2
        )
        PointCamAtCoord(session.cam, tgt.x, tgt.y, tgt.z)
        SetCamFov(session.cam, entry.fov or 30.0)
    end
end

local function hold(ped)
    FreezeEntityPosition(ped, true)
    SetEntityInvincible(ped, true)
    if editor.studio then
        SetEntityVisible(ped, false, false)
    end
end

local function enterStudio(ped)
    local studio = config.Studio
    if not studio then
        return
    end
    local hash = MP.loadModel(studio.Model)
    if not hash then
        return
    end
    local origin = GetEntityCoords(ped)
    local anchor = vector3(origin.x, origin.y, origin.z + studio.Lift)
    SetEntityCoordsNoOffset(ped, anchor.x, anchor.y, anchor.z, false, false, false)
    local object = CreateObjectNoOffset(hash, anchor.x, anchor.y, anchor.z - studio.FloorDrop, false, false, false)
    SetModelAsNoLongerNeeded(hash)
    if not DoesEntityExist(object) then
        SetEntityCoordsNoOffset(ped, origin.x, origin.y, origin.z, false, false, false)
        return
    end
    FreezeEntityPosition(object, true)
    SetEntityCollision(object, false, false)
    editor.origin, editor.anchor, editor.studio = origin, anchor, object
end

local function startStudio(session)
    if not session.studio then
        return
    end
    local lights = {}
    for i, light in ipairs(config.Studio.Lights) do
        local at = around(light.offset[1], light.offset[2], light.offset[3])
        lights[i] = { at.x, at.y, at.z, light.color[1], light.color[2], light.color[3], light.range, light.intensity }
    end
    local radius = config.Studio.HideRadius
    CreateThread(function()
        local me = PlayerId()
        while editor == session do
            local ped = PlayerPedId()
            SetEntityLocallyVisible(ped)
            for i = 1, #lights do
                local l = lights[i]
                DrawLightWithRange(l[1], l[2], l[3], l[4], l[5], l[6], l[7], l[8])
            end
            for _, player in ipairs(GetActivePlayers()) do
                if player ~= me then
                    local other = GetPlayerPed(player)
                    if other ~= 0 and #(GetEntityCoords(other) - session.anchor) < radius then
                        SetEntityLocallyInvisible(other)
                    end
                end
            end
            if session.showcase then
                driveShowcase(session)
            end
            Wait(0)
        end
    end)
end

local function teardown()
    if not editor then
        return
    end
    local ped = PlayerPedId()
    editor.showcase = nil
    ClearPedTasks(ped)
    RenderScriptCams(false, true, 400, true, true)
    if editor.cam and DoesCamExist(editor.cam) then
        DestroyCam(editor.cam, false)
    end
    if editor.studio then
        if DoesEntityExist(editor.studio) then
            DeleteEntity(editor.studio)
        end
        SetEntityCoordsNoOffset(ped, editor.origin.x, editor.origin.y, editor.origin.z, false, false, false)
        SetEntityVisible(ped, true, false)
    end
    FreezeEntityPosition(ped, false)
    SetEntityInvincible(ped, false)
    SetEntityHeading(ped, editor.heading)
    DisplayRadar(false)
    ui:Close('appearance')
    editor = nil
end

local function stateView()
    local ped = PlayerPedId()
    return {
        appearance = view(editor.state),
        options = options(ped),
        camera = editor.preset,
        models = config.Models,
        firstTime = editor.firstTime,
    }
end

local function reapply()
    Appearance.apply(PlayerPedId(), editor.state)
end

local handlers = {}

function handlers.state()
    return ok(stateView())
end

function handlers.textures(data)
    local ped = PlayerPedId()
    local id = int(data.id, 0, 20)
    local drawable = int(data.drawable, 0, 1023)
    if not id or not drawable then
        return fail('invalid_arguments')
    end
    local count
    if data.kind == 'prop' then
        count = GetNumberOfPedPropTextureVariations(ped, id, drawable)
    elseif data.kind == 'hair' then
        count = GetNumberOfPedTextureVariations(ped, 2, drawable)
    else
        count = GetNumberOfPedTextureVariations(ped, id, drawable)
    end
    return ok({ count = count })
end

local HEAD_BLEND = { shapeFirst = 45, shapeSecond = 45, skinFirst = 45, skinSecond = 45 }

function handlers.set(data)
    local state, ped = editor.state, PlayerPedId()
    local group, field, value = data.group, data.field, data.value

    if group == 'headBlend' then
        if HEAD_BLEND[field] then
            value = int(value, 0, HEAD_BLEND[field])
        elseif field == 'shapeMix' or field == 'skinMix' then
            value = num(value, 0, 1)
        else
            return fail('invalid_field')
        end
        if value == nil then
            return fail('invalid_value')
        end
        state.headBlend[field] = value
        Appearance.applyHeadBlend(ped, state.headBlend)
    elseif group == 'faceFeatures' then
        local index, v = int(data.id, 1, M.FACE_FEATURES), num(value, -1, 1)
        if not index or v == nil then
            return fail('invalid_value')
        end
        state.faceFeatures[index] = v
        Appearance.applyFaceFeature(ped, index, v)
    elseif group == 'overlays' then
        local index = int(tonumber(data.id), 0, M.OVERLAYS - 1)
        if not index then
            return fail('invalid_value')
        end
        local overlay = state.headOverlays[index + 1]
        if field == 'style' then
            local v = int(value, -1, GetPedHeadOverlayNum(index) - 1)
            if v == nil then
                return fail('invalid_value')
            end
            overlay.index = v < 0 and M.NO_OVERLAY or v
        elseif field == 'opacity' then
            local v = num(value, 0, 1)
            if v == nil then
                return fail('invalid_value')
            end
            overlay.opacity = v
        elseif field == 'color' then
            local v = int(value, 0, 63)
            if v == nil then
                return fail('invalid_value')
            end
            overlay.color = v
        else
            return fail('invalid_field')
        end
        Appearance.applyOverlay(ped, index + 1, overlay)
    elseif group == 'hair' then
        local limits =
            { style = GetNumberOfPedDrawableVariations(ped, 2) - 1, texture = 63, color = 63, highlight = 63 }
        if not limits[field] then
            return fail('invalid_field')
        end
        local v = int(value, 0, limits[field])
        if v == nil then
            return fail('invalid_value')
        end
        state.hair[field] = v
        if field == 'style' then
            state.hair.texture = 0
        end
        Appearance.applyHair(ped, state.hair)
    elseif group == 'eyeColor' then
        local v = int(value, 0, 31)
        if v == nil then
            return fail('invalid_value')
        end
        state.eyeColor = v
        SetPedEyeColor(ped, v)
    elseif group == 'components' then
        local cid = int(tonumber(data.id), 0, M.COMPONENTS - 1)
        if not cid or cid == M.HAIR_COMPONENT then
            return fail('invalid_value')
        end
        local part = state.components[cid + 1]
        if field == 'd' then
            local v = int(value, 0, GetNumberOfPedDrawableVariations(ped, cid) - 1)
            if v == nil then
                return fail('invalid_value')
            end
            part.drawable, part.texture = v, 0
        elseif field == 't' then
            local v = int(value, 0, GetNumberOfPedTextureVariations(ped, cid, part.drawable) - 1)
            if v == nil then
                return fail('invalid_value')
            end
            part.texture = v
        else
            return fail('invalid_field')
        end
        Appearance.applyComponent(ped, cid + 1, part)
    elseif group == 'props' then
        local index = propIndex[tostring(data.id)]
        if not index then
            return fail('invalid_value')
        end
        local propId = config.PropIds[index]
        local part = state.props[index]
        if field == 'd' then
            local v = int(value, -1, GetNumberOfPedPropDrawableVariations(ped, propId) - 1)
            if v == nil then
                return fail('invalid_value')
            end
            part.drawable, part.texture = v, 0
        elseif field == 't' then
            local v = int(value, 0, math.max(0, GetNumberOfPedPropTextureVariations(ped, propId, part.drawable) - 1))
            if v == nil then
                return fail('invalid_value')
            end
            part.texture = v
        else
            return fail('invalid_field')
        end
        Appearance.applyProp(ped, index, part)
    else
        return fail('invalid_group')
    end
    return ok({ appearance = view(state) })
end

function handlers.resetCategory(data)
    local defaults = M.default(editor.state.model, config)
    local state, group = editor.state, data.group
    if group == 'headBlend' or group == 'faceFeatures' or group == 'hair' or group == 'eyeColor' then
        state[group] = defaults[group]
    elseif group == 'overlays' then
        local index = int(tonumber(data.id), 0, M.OVERLAYS - 1)
        if index then
            state.headOverlays[index + 1] = defaults.headOverlays[index + 1]
        end
    elseif group == 'components' then
        local cid = int(tonumber(data.id), 0, M.COMPONENTS - 1)
        if cid then
            state.components[cid + 1] = defaults.components[cid + 1]
        end
    elseif group == 'props' then
        local index = propIndex[tostring(data.id)]
        if index then
            state.props[index] = defaults.props[index]
        end
    else
        return fail('invalid_group')
    end
    reapply()
    return ok({ appearance = view(state) })
end

function handlers.setModel(data)
    if type(data.model) ~= 'string' or not util.setOf(config.Models)[data.model] then
        return fail('invalid_model')
    end
    if data.model == editor.state.model then
        return ok(stateView())
    end
    local ped = Appearance.setModel(data.model)
    if not ped then
        return fail('model_load_failed')
    end
    hold(ped)
    editor.state = M.default(data.model, config)
    Appearance.apply(ped, editor.state)
    editor.showcase = nil
    applyCamera(false)
    return ok(stateView())
end

function handlers.camera(data)
    if type(data.preset) ~= 'string' or not config.Camera[data.preset] then
        return fail('invalid_camera')
    end
    local presetChanged = data.preset ~= editor.preset
    if presetChanged then
        editor.preset = data.preset
        editor.zoom = 0.0
    end
    local key = type(data.showcase) == 'string' and data.showcase or nil
    if key and config.Showcase and config.Showcase[key] then
        startShowcase(key)
    elseif editor.showcase then
        stopShowcase()
    elseif presetChanged then
        applyCamera(true)
    end
    return ok({ camera = editor.preset })
end

function handlers.zoom(data)
    local v = num(data.value, -0.4, 0.45)
    if v == nil then
        return fail('invalid_value')
    end
    editor.zoom = v
    if not editor.showcase then
        applyCamera(false)
    end
    return ok()
end

function handlers.rotate(data)
    local delta = num(data.delta, -360, 360)
    if delta == nil then
        return fail('invalid_value')
    end
    local ped = PlayerPedId()
    SetEntityHeading(ped, (GetEntityHeading(ped) + delta) % 360.0)
    return ok()
end

function handlers.resetCamera()
    editor.zoom = 0.0
    editor.preset = 'full'
    SetEntityHeading(PlayerPedId(), editor.heading)
    if editor.showcase then
        editor.showcase = nil
        ClearPedTasks(PlayerPedId())
    end
    applyCamera(true)
    return ok()
end

local THUMB_KEY = '^[mf]_[cp]%d%d?_%d%d?%d?%d?$'
local THUMB_TIMEOUT_MS = 10000
local thumbRequests = {}
local thumbNext = 0

function handlers.thumbs(data)
    if type(data.keys) ~= 'table' or #data.keys == 0 or #data.keys > 24 then
        return fail('invalid_arguments')
    end
    local keys = {}
    for i, key in ipairs(data.keys) do
        if type(key) ~= 'string' or not key:match(THUMB_KEY) then
            return fail('invalid_arguments')
        end
        keys[i] = key
    end
    thumbNext = thumbNext + 1
    local id = thumbNext
    local p = promise.new()
    thumbRequests[id] = p
    TriggerServerEvent('mp_appearance:thumbsRequest', id, keys)
    SetTimeout(THUMB_TIMEOUT_MS, function()
        if thumbRequests[id] then
            thumbRequests[id] = nil
            p:resolve(nil)
        end
    end)
    local result = Citizen.Await(p)
    if result == nil then
        return fail('unavailable')
    end
    return ok(result)
end

RegisterNetEvent('mp_appearance:thumbs', function(id, result)
    local p = thumbRequests[id]
    if not p then
        return
    end
    thumbRequests[id] = nil
    p:resolve(type(result) == 'table' and result or {})
end)

function handlers.save()
    local valid, normalized = M.validate(editor.state, config)
    if not valid then
        return fail(normalized)
    end
    local saved, err = MP.callback.await('mp_appearance:save', normalized)
    if not saved then
        return fail(err or 'save_failed')
    end
    Appearance.current = M.copy(normalized)
    teardown()
    return ok()
end

local function cancel()
    if editor.firstTime then
        return fail('first_time')
    end
    Appearance.load(editor.original)
    TriggerServerEvent('mp_appearance:cancel')
    teardown()
    return ok()
end

handlers.cancel = cancel
handlers.escape = cancel

local function open(opts)
    if editor or Appearance.capturing then
        return
    end
    local ped = PlayerPedId()
    local current = Appearance.current or M.default(config.DefaultModel, config)
    editor = {
        firstTime = opts.firstTime == true,
        original = M.copy(current),
        state = M.copy(current),
        heading = GetEntityHeading(ped),
        preset = 'full',
        zoom = 0.0,
    }
    ClearPedTasksImmediately(ped)
    editor.anchor = GetEntityCoords(ped)
    enterStudio(ped)
    hold(ped)
    DisplayRadar(false)
    applyCamera(false)
    startStudio(editor)
    ui:Open('appearance', { firstTime = editor.firstTime }, { focus = true, cursor = true })
end

local function registerApp()
    ui:Register('appearance', function(action, data)
        if not editor then
            return fail('editor_closed')
        end
        local handler = handlers[action]
        if not handler then
            return fail('unknown_action')
        end
        return handler(type(data) == 'table' and data or {})
    end)
end

registerApp()

RegisterNetEvent('mp_appearance:open', function(opts)
    open(type(opts) == 'table' and opts or {})
end)

exports('IsEditorOpen', function()
    return editor ~= nil or Appearance.capturing == true
end)

AddEventHandler('onResourceStop', function(resource)
    if resource == GetCurrentResourceName() and editor then
        teardown()
    end
end)
