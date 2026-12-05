local cfg = MPConfig.Ranked
local ui = MPUI

local spectate = nil

local function spectatePed(entry)
    local player = GetPlayerFromServerId(entry.src)
    return player ~= -1 and GetPlayerPed(player) or 0
end

local function usablePed(ped)
    return ped ~= 0 and DoesEntityExist(ped) and not IsEntityDead(ped)
end

local function stopSpectate()
    local s = spectate
    if not s then
        return
    end
    spectate = nil
    if s.cam then
        RenderScriptCams(false, false, 0, true, false)
        DestroyCam(s.cam, false)
        ClearFocus()
        ui:Send('match', 'spectate', {})
    end
end

local function pickTarget(s, step)
    local count = #s.list
    for offset = 1, count do
        local index = (s.index - 1 + offset * step) % count + 1
        local ped = spectatePed(s.list[index])
        if usablePed(ped) then
            s.index = index
            s.ped = ped
            if not s.yaw then
                s.yaw = GetEntityHeading(ped)
            end
            SetFocusEntity(ped)
            ui:Send('match', 'spectate', { name = s.list[index].name, count = count })
            return
        end
    end
    s.ped = nil
end

local function spectateFrame(s)
    DisableControlAction(0, 1, true)
    DisableControlAction(0, 2, true)
    DisableControlAction(0, 24, true)
    DisableControlAction(0, 25, true)
    if not s.ped or not usablePed(s.ped) then
        pickTarget(s, 1)
    elseif IsDisabledControlJustPressed(0, 24) then
        pickTarget(s, 1)
    elseif IsDisabledControlJustPressed(0, 25) then
        pickTarget(s, -1)
    end
    if not s.ped then
        return
    end

    s.yaw = (s.yaw - GetDisabledControlNormal(0, 1) * 8.0) % 360.0
    s.pitch = math.max(-55.0, math.min(25.0, s.pitch - GetDisabledControlNormal(0, 2) * 6.0))
    local yaw, pitch = math.rad(s.yaw), math.rad(s.pitch)
    local dx, dy, dz = -math.sin(yaw) * math.cos(pitch), math.cos(yaw) * math.cos(pitch), math.sin(pitch)
    local coords = GetEntityCoords(s.ped)
    local px, py, pz = coords.x, coords.y, coords.z + 0.55
    local distance = cfg.SpectateDistance or 3.4
    local now = GetGameTimer()
    if now >= (s.probeAt or 0) then
        s.probeAt = now + 60
        local probe = StartExpensiveSynchronousShapeTestLosProbe(
            px,
            py,
            pz,
            px - dx * distance,
            py - dy * distance,
            pz - dz * distance,
            17,
            s.ped,
            4
        )
        local _, hit, stop = GetShapeTestResult(probe)
        s.reach = (hit == 1 or hit == true) and math.max(0.5, #(stop - vector3(px, py, pz)) - 0.25) or distance
    end
    distance = s.reach or distance
    SetCamCoord(s.cam, px - dx * distance, py - dy * distance, pz - dz * distance)
    SetCamRot(s.cam, s.pitch, 0.0, s.yaw, 2)
end

local function updateSpectate(list)
    if spectate then
        local current = spectate.list[spectate.index]
        spectate.list = list
        spectate.index = 0
        if current then
            for i, entry in ipairs(list) do
                if entry.src == current.src then
                    spectate.index = i
                end
            end
        end
        if spectate.index == 0 then
            spectate.ped = nil
        end
        return
    end
    local s = { list = list, index = 0, pitch = -12.0 }
    spectate = s
    CreateThread(function()
        Wait(cfg.SpectateDelay or 1500)
        if spectate ~= s then
            return
        end
        s.cam = CreateCam('DEFAULT_SCRIPTED_CAMERA', true)
        SetCamFov(s.cam, 60.0)
        pickTarget(s, 1)
        SetCamActive(s.cam, true)
        RenderScriptCams(true, false, 0, true, false)
        while spectate == s do
            spectateFrame(s)
            Wait(0)
        end
    end)
end

Ranked.stopSpectate = stopSpectate
Ranked.updateSpectate = updateSpectate
