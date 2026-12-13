local config = MPConfig.Appearance
local M = AppearanceModel

local SHOT_TIMEOUT_MS = 6000
local STREAM_TIMEOUT_FRAMES = 240
local SETTLE_MS = 180
local LIFT = 320.0
local WALL_DISTANCE = 2.2
local WALL_SIZE = 7.0
local WALL_COLOR = { 0, 255, 0 }

local HEAD, NECK, CHEST, PELVIS, LEFT_HAND, RIGHT_HAND = 31086, 39317, 24818, 11816, 18905, 57005

local VIEWS = {
    head = { bone = HEAD, target = { 0.0, 0.0, 0.03 }, cam = { 0.0, 0.8, 0.02 }, fov = 30.0 },
    chest = { bone = CHEST, target = { 0.0, 0.0, -0.12 }, cam = { 0.0, 2.3, 0.0 }, fov = 30.0, hideHead = true },
    back = { bone = CHEST, target = { 0.0, 0.0, -0.12 }, cam = { 0.0, -2.3, 0.0 }, fov = 30.0, hideHead = true },
    neck = { bone = NECK, target = { 0.0, 0.0, -0.1 }, cam = { 0.0, 1.25, 0.0 }, fov = 30.0, hideHead = true, minSize = 60 },
    legs = { bone = PELVIS, target = { 0.0, 0.0, -0.45 }, cam = { 0.0, 2.3, 0.0 }, fov = 30.0 },
    feet = { bone = PELVIS, target = { 0.0, 0.0, -0.9 }, cam = { 0.45, 1.05, 0.22 }, fov = 30.0 },
    leftHand = { bone = LEFT_HAND, target = { 0.0, 0.0, 0.04 }, cam = { 0.55, 0.3, 0.1 }, fov = 30.0 },
    rightHand = { bone = RIGHT_HAND, target = { 0.0, 0.0, 0.04 }, cam = { -0.55, 0.3, 0.1 }, fov = 30.0 },
}

local TARGETS = {
    masks = { kind = 'c', id = 1, view = 'head' },
    hair = { kind = 'c', id = 2, view = 'head' },
    arms = { kind = 'c', id = 3, view = 'chest' },
    pants = { kind = 'c', id = 4, view = 'legs' },
    bags = { kind = 'c', id = 5, view = 'back' },
    shoes = { kind = 'c', id = 6, view = 'feet' },
    chains = { kind = 'c', id = 7, view = 'neck' },
    undershirts = { kind = 'c', id = 8, view = 'chest' },
    vests = { kind = 'c', id = 9, view = 'chest' },
    tops = { kind = 'c', id = 11, view = 'chest' },
    hats = { kind = 'p', id = 0, view = 'head' },
    glasses = { kind = 'p', id = 1, view = 'head' },
    ears = { kind = 'p', id = 2, view = 'head' },
    watches = { kind = 'p', id = 6, view = 'leftHand' },
    bracelets = { kind = 'p', id = 7, view = 'rightHand' },
}

local ORDER = {
    'tops',
    'undershirts',
    'arms',
    'pants',
    'shoes',
    'vests',
    'bags',
    'masks',
    'chains',
    'hair',
    'hats',
    'glasses',
    'ears',
    'watches',
    'bracelets',
}

local MODEL_CODES = { mp_m_freemode_01 = 'm', mp_f_freemode_01 = 'f' }

local session = nil
local pending = nil

local function message(kind, data)
    data = data or {}
    data.app = 'capture'
    data.type = kind
    SendNUIMessage(data)
end

local function basis(heading)
    local h = math.rad(heading)
    local sin, cos = math.sin(h), math.cos(h)
    return vector3(cos, sin, 0.0), vector3(-sin, cos, 0.0)
end

local function offset(base, right, forward, o)
    return base + right * o[1] + forward * o[2] + vector3(0.0, 0.0, o[3])
end

local function aim(view)
    local ped = PlayerPedId()
    local right, forward = basis(session.heading)
    local base = GetPedBoneCoords(ped, view.bone, 0.0, 0.0, 0.0)
    local target = offset(base, right, forward, view.target)
    local eye = offset(target, right, forward, view.cam)

    if session.cam and DoesCamExist(session.cam) then
        DestroyCam(session.cam, false)
    end
    session.cam = CreateCamWithParams('DEFAULT_SCRIPTED_CAMERA', eye.x, eye.y, eye.z, 0.0, 0.0, 0.0, view.fov, false, 0)
    PointCamAtCoord(session.cam, target.x, target.y, target.z)
    SetCamActive(session.cam, true)
    RenderScriptCams(true, false, 0, true, true)

    local dir = target - eye
    dir = dir / #dir
    local side = vector3(-dir.y, dir.x, 0.0)
    side = side / #side
    local up = vector3(
        dir.y * side.z - dir.z * side.y,
        dir.z * side.x - dir.x * side.z,
        dir.x * side.y - dir.y * side.x
    )
    local center = target + dir * WALL_DISTANCE
    session.wall = {
        center - side * WALL_SIZE - up * WALL_SIZE,
        center + side * WALL_SIZE - up * WALL_SIZE,
        center + side * WALL_SIZE + up * WALL_SIZE,
        center - side * WALL_SIZE + up * WALL_SIZE,
    }
end

local function drawWall()
    local w = session.wall
    if not w then
        return
    end
    local r, g, b = WALL_COLOR[1], WALL_COLOR[2], WALL_COLOR[3]
    local a, b2, c, d = w[1], w[2], w[3], w[4]
    DrawPoly(a.x, a.y, a.z, b2.x, b2.y, b2.z, c.x, c.y, c.z, r, g, b, 255)
    DrawPoly(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z, r, g, b, 255)
    DrawPoly(c.x, c.y, c.z, b2.x, b2.y, b2.z, a.x, a.y, a.z, r, g, b, 255)
    DrawPoly(d.x, d.y, d.z, c.x, c.y, c.z, a.x, a.y, a.z, r, g, b, 255)
end

local function startScene(active)
    CreateThread(function()
        local lights = config.Studio and config.Studio.Lights or {}
        while session == active do
            local ped = PlayerPedId()
            local at = GetEntityCoords(ped)
            local right, forward = basis(active.heading)
            NetworkOverrideClockTime(12, 0, 0)
            HideHudAndRadarThisFrame()
            DisableAllControlActions(0)
            SetEntityHeading(ped, active.heading)
            drawWall()
            for i = 1, #lights do
                local light = lights[i]
                local p = offset(at, right, forward, light.offset)
                DrawLightWithRange(
                    p.x,
                    p.y,
                    p.z,
                    light.color[1],
                    light.color[2],
                    light.color[3],
                    light.range,
                    light.intensity
                )
            end
            Wait(0)
        end
    end)
end

local function hold(ped)
    FreezeEntityPosition(ped, true)
    SetEntityInvincible(ped, true)
    SetEntityCoordsNoOffset(ped, session.anchor.x, session.anchor.y, session.anchor.z, false, false, false)
    SetEntityHeading(ped, session.heading)
    ClearPedTasksImmediately(ped)
    SetBlockingOfNonTemporaryEvents(ped, true)
    TaskStandStill(ped, -1)
    SetPedCanHeadIk(ped, false)
end

local function waitStreamed(ped)
    Wait(SETTLE_MS)
    local frames = 0
    while not HaveAllStreamingRequestsCompleted(ped) and frames < STREAM_TIMEOUT_FRAMES do
        frames = frames + 1
        Wait(0)
    end
    Wait(SETTLE_MS)
end

local function headMask(ped)
    local neck = GetPedBoneCoords(ped, NECK, 0.0, 0.0, 0.0)
    local head = GetPedBoneCoords(ped, HEAD, 0.0, 0.0, 0.0)
    local path = {
        { neck + vector3(0.0, 0.0, 0.03), 0.082 },
        { head, 0.125 },
        { head + vector3(0.0, 0.0, 0.07), 0.155 },
        { head + vector3(0.0, 0.0, 0.18), 0.155 },
    }
    local _, neckX, neckY = GetScreenCoordFromWorldCoord(neck.x, neck.y, neck.z)
    local _, _, lowerY = GetScreenCoordFromWorldCoord(neck.x, neck.y, neck.z - 0.1)
    local scale = math.abs(lowerY - neckY) / 0.1
    local circles = {}
    if scale <= 0.0 or scale > 5.0 then
        return circles
    end
    for i = 1, #path - 1 do
        local a, b = path[i], path[i + 1]
        for step = 0, 5 do
            local t = step / 5
            local at = a[1] + (b[1] - a[1]) * t
            local radius = a[2] + (b[2] - a[2]) * t
            local onScreen, x, y = GetScreenCoordFromWorldCoord(at.x, at.y, at.z)
            if not onScreen then
                x, y = neckX, neckY - (at.z - neck.z) * scale
            end
            circles[#circles + 1] = { x = x, y = y, r = radius * scale }
        end
    end
    return circles
end

local function shoot(key, mask, minSize)
    local p = promise.new()
    pending = { key = key, promise = p }
    message('shot', { key = key, mask = mask, minSize = minSize })
    SetTimeout(SHOT_TIMEOUT_MS, function()
        if pending and pending.promise == p then
            pending = nil
            p:resolve(false)
        end
    end)
    return Citizen.Await(p)
end

local function hideBody(ped)
    for cid = 0, M.COMPONENTS - 1 do
        SetPedComponentVariation(ped, cid, -1, 0, 0)
    end
    ClearAllPedProps(ped)
end

local function wear(ped, target, drawable)
    if target.kind == 'c' then
        SetPedComponentVariation(ped, target.id, drawable, 0, 0)
    else
        SetPedPropIndex(ped, target.id, drawable, 0, true)
    end
end

local function count(ped, target)
    if target.kind == 'c' then
        return GetNumberOfPedDrawableVariations(ped, target.id)
    end
    return GetNumberOfPedPropDrawableVariations(ped, target.id)
end

local function captureTarget(modelCode, state, name)
    local target = TARGETS[name]
    local ped = PlayerPedId()
    local total = count(ped, target)
    local first = session.from or 0
    local last = math.min(session.to or (total - 1), total - 1)

    local view = VIEWS[target.view]
    aim(view)
    hideBody(ped)
    Wait(300)
    local mask = view.hideHead and headMask(ped) or nil

    for drawable = first, last do
        if session.stop then
            return
        end
        wear(ped, target, drawable)
        waitStreamed(ped)
        local key = ('%s_%s%d_%d'):format(modelCode, target.kind, target.id, drawable)
        message('progress', {
            label = ('%s %s'):format(modelCode == 'm' and 'Male' or 'Female', name),
            done = drawable - first + 1,
            total = last - first + 1,
        })
        local image = shoot(key, mask, view.minSize)
        if image then
            TriggerLatentServerEvent('mp_appearance:captureSave', 400000, key, image)
            session.saved = session.saved + 1
        else
            session.failed = session.failed + 1
        end
    end
end

local function finish()
    local active = session
    local ped = PlayerPedId()
    RenderScriptCams(false, false, 0, true, true)
    if active.cam and DoesCamExist(active.cam) then
        DestroyCam(active.cam, false)
    end
    NetworkClearClockTimeOverride()
    session = nil
    Appearance.capturing = false
    Appearance.load(active.original)
    ped = PlayerPedId()
    SetEntityCoordsNoOffset(ped, active.origin.x, active.origin.y, active.origin.z, false, false, false)
    SetEntityHeading(ped, active.heading)
    SetBlockingOfNonTemporaryEvents(ped, false)
    SetPedCanHeadIk(ped, true)
    ClearPedTasksImmediately(ped)
    FreezeEntityPosition(ped, false)
    SetEntityInvincible(ped, false)
    message('done', { saved = active.saved, failed = active.failed })
    TriggerServerEvent('mp_appearance:captureDone')
    print(('[mp_appearance] capture finished: %d saved, %d failed'):format(active.saved, active.failed))
end

local function run(job)
    local ped = PlayerPedId()
    local origin = GetEntityCoords(ped)
    session = {
        original = M.copy(Appearance.current or M.default(config.DefaultModel, config)),
        origin = origin,
        anchor = vector3(origin.x, origin.y, origin.z + LIFT),
        heading = GetEntityHeading(ped),
        from = job.from,
        to = job.to,
        saved = 0,
        failed = 0,
    }
    local active = session
    Appearance.capturing = true
    startScene(active)

    local ok, err = pcall(function()
        for _, model in ipairs(job.models) do
            if active.stop then
                break
            end
            local hash = MP.loadModel(model)
            if hash then
                SetPlayerModel(PlayerId(), hash)
                SetModelAsNoLongerNeeded(hash)
                local modelPed = PlayerPedId()
                SetPedDefaultComponentVariation(modelPed)
                local state = nil
                hold(modelPed)
                Wait(1200)
                for _, name in ipairs(job.targets) do
                    if active.stop then
                        break
                    end
                    captureTarget(MODEL_CODES[model], state, name)
                end
            end
        end
    end)
    if not ok then
        print(('[mp_appearance] capture error: %s'):format(tostring(err)))
    end
    finish()
end

RegisterNUICallback('capture', function(body, cb)
    cb({ ok = true })
    if not pending or type(body) ~= 'table' or body.key ~= pending.key then
        return
    end
    local p = pending.promise
    pending = nil
    p:resolve(type(body.image) == 'string' and body.image or false)
end)

RegisterNetEvent('mp_appearance:capture', function(job)
    if type(job) ~= 'table' then
        return
    end
    if job.stop then
        if session then
            session.stop = true
        end
        return
    end
    if session or exports.mp_appearance:IsEditorOpen() then
        return
    end

    local targets = {}
    for _, name in ipairs(type(job.targets) == 'table' and job.targets or {}) do
        if TARGETS[name] then
            targets[#targets + 1] = name
        end
    end
    if #targets == 0 then
        targets = ORDER
    end

    local models = {}
    for _, model in ipairs(type(job.models) == 'table' and job.models or {}) do
        if MODEL_CODES[model] then
            models[#models + 1] = model
        end
    end
    if #models == 0 then
        local current = Appearance.current and Appearance.current.model or config.DefaultModel
        models = { MODEL_CODES[current] and current or config.DefaultModel }
    end

    CreateThread(function()
        run({
            targets = targets,
            models = models,
            from = type(job.from) == 'number' and math.tointeger(job.from) or nil,
            to = type(job.to) == 'number' and math.tointeger(job.to) or nil,
        })
    end)
end)

exports('IsCapturing', function()
    return session ~= nil
end)

AddEventHandler('onResourceStop', function(resource)
    if resource == GetCurrentResourceName() and session then
        session.stop = true
        RenderScriptCams(false, false, 0, true, true)
        NetworkClearClockTimeOverride()
        FreezeEntityPosition(PlayerPedId(), false)
    end
end)
