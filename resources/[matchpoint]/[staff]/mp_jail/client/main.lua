local scene = MPConfig.JailScene
local ui = MPUI

local state = nil
local cam = nil

local ALLOWED_CONTROLS = { 1, 2, 199, 200, 245, 249 }

local function catmull(p0, p1, p2, p3, t)
    local t2, t3 = t * t, t * t * t
    return 0.5
        * (
            (2.0 * p1)
            + (p2 - p0) * t
            + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
            + (3.0 * p1 - p0 - 3.0 * p2 + p3) * t3
        )
end

local path = nil

local function buildPath()
    local route = scene.Route or {}
    if #route < 2 then
        return nil
    end
    local points = {}
    for i, stop in ipairs(route) do
        points[i] = vector3(stop.x, stop.y, stop.z)
    end
    local first, last = points[1], points[#points]
    local ext = {}
    ext[1] = first - (points[2] - first)
    for i = 1, #points do
        ext[#ext + 1] = points[i]
    end
    ext[#ext + 1] = last + (last - points[#points - 1])
    local samples, total = {}, 0.0
    local prev = nil
    for i = 2, #ext - 2 do
        local p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        local steps = math.max(8, math.floor(#(p2 - p1) / 20.0))
        for k = 0, steps - 1 do
            local pos = catmull(p0, p1, p2, p3, k / steps)
            if prev then
                total = total + #(pos - prev)
            end
            samples[#samples + 1] = { pos = pos, at = total }
            prev = pos
        end
    end
    total = total + #(last - prev)
    samples[#samples + 1] = { pos = last, at = total }
    return { samples = samples, length = total, stops = points }
end

local function sample(distance)
    local samples = path.samples
    distance = math.max(0.0, math.min(path.length, distance))
    local lo, hi = 1, #samples
    while hi - lo > 1 do
        local mid = (lo + hi) // 2
        if samples[mid].at <= distance then
            lo = mid
        else
            hi = mid
        end
    end
    local a, b = samples[lo], samples[hi]
    local span = b.at - a.at
    local t = span > 0 and (distance - a.at) / span or 0.0
    return a.pos + (b.pos - a.pos) * t
end

local function speedAt(pos)
    local nearest = math.huge
    for i = 1, #path.stops do
        local d = #(pos.xy - path.stops[i].xy)
        if d < nearest then
            nearest = d
        end
    end
    local slow, fast = scene.SlowSpeed or 22.0, scene.Speed or 46.0
    local radius = scene.SlowRadius or 260.0
    if nearest >= radius then
        return fast
    end
    local t = nearest / radius
    return slow + (fast - slow) * t * t * (3.0 - 2.0 * t)
end

local function place(distance, velocity)
    local pos = sample(distance)
    local ahead = sample(distance + (scene.LookAhead or 260.0))
    if #(ahead - pos) < 1.0 then
        ahead = pos + vector3(0.0, 1.0, 0.0)
    end
    local look = vector3(ahead.x, ahead.y, ahead.z - (scene.LookDrop or 120.0))
    SetCamCoord(cam, pos.x, pos.y, pos.z)
    PointCamAtCoord(cam, look.x, look.y, look.z)
    SetFocusPosAndVel(pos.x, pos.y, pos.z, velocity.x, velocity.y, velocity.z)
    return pos
end

local function preload(distance)
    local pos = sample(distance)
    SetFocusPosAndVel(pos.x, pos.y, pos.z, 0.0, 0.0, 0.0)
    NewLoadSceneStartSphere(pos.x, pos.y, pos.z - 100.0, 600.0, 0)
    local deadline = GetGameTimer() + math.floor((scene.StartLoadSeconds or 5.0) * 1000)
    while cam and not IsNewLoadSceneLoaded() and GetGameTimer() < deadline do
        Wait(50)
    end
    NewLoadSceneStop()
end

local function hold()
    local ped = PlayerPedId()
    SetEntityVisible(ped, false, false)
    HideHudAndRadarThisFrame()
    DisableAllControlActions(0)
    for i = 1, #ALLOWED_CONTROLS do
        EnableControlAction(0, ALLOWED_CONTROLS[i], true)
    end
end

local function stopScene()
    ui:Close('jail')
    if not cam then
        return
    end
    RenderScriptCams(false, true, 900, true, true)
    DestroyCam(cam, false)
    cam = nil
    NewLoadSceneStop()
    ClearTimecycleModifier()
    ClearFocus()
    SetEntityVisible(PlayerPedId(), true, false)
    DisplayRadar(false)
    if IsScreenFadedOut() or IsScreenFadingOut() then
        DoScreenFadeIn(400)
    end
end

local function startScene()
    if cam then
        return
    end
    DoScreenFadeOut(400)
    while not IsScreenFadedOut() do
        Wait(0)
    end
    if not state then
        DoScreenFadeIn(400)
        return
    end
    local start = (scene.Route or {})[1] or { x = 0.0, y = 0.0, z = 300.0 }
    local mine = CreateCamWithParams(
        'DEFAULT_SCRIPTED_CAMERA',
        start.x,
        start.y,
        start.z,
        0.0,
        0.0,
        0.0,
        scene.Fov or 50.0,
        false,
        0
    )
    cam = mine
    SetCamActive(cam, true)
    RenderScriptCams(true, false, 0, true, true)
    DisplayRadar(false)
    if scene.TimecycleModifier then
        SetTimecycleModifier(scene.TimecycleModifier)
        SetTimecycleModifierStrength(scene.TimecycleStrength or 0.35)
    end

    CreateThread(function()
        while cam == mine do
            hold()
            Wait(0)
        end
    end)

    CreateThread(function()
        path = path or buildPath()
        if not path then
            return
        end
        local fade = scene.FadeMs or 700
        while cam == mine do
            if not IsScreenFadedOut() then
                DoScreenFadeOut(fade)
                Wait(fade + 50)
            end
            if cam ~= mine then
                return
            end
            local distance = 0.0
            place(distance, vector3(0.0, 0.0, 0.0))
            preload(distance)
            if cam ~= mine then
                return
            end
            DoScreenFadeIn(fade + 300)
            local last = GetGameTimer()
            local previous = sample(distance)
            while cam == mine and distance < path.length do
                local now = GetGameTimer()
                local dt = math.min(0.1, (now - last) / 1000.0)
                last = now
                distance = distance + speedAt(previous) * dt
                local pos = sample(distance)
                local velocity = dt > 0 and (pos - previous) / dt or vector3(0.0, 0.0, 0.0)
                place(distance, velocity)
                previous = pos
                Wait(0)
            end
        end
    end)
end

RegisterNetEvent('mp_jail:state', function(data)
    if type(data) == 'table' and tonumber(data.remaining) then
        local first = state == nil
        state = {
            remaining = math.max(0, math.floor(tonumber(data.remaining))),
            total = math.max(1, math.floor(tonumber(data.total) or tonumber(data.remaining))),
            reason = tostring(data.reason or ''),
        }
        if first then
            CreateThread(startScene)
            ui:Open('jail', state, { focus = false })
        else
            ui:Send('jail', 'sync', state)
        end
    else
        state = nil
        stopScene()
    end
end)

exports('IsInJailScene', function()
    return state ~= nil
end)

AddEventHandler('onResourceStop', function(resource)
    if resource == GetCurrentResourceName() then
        stopScene()
    end
end)
