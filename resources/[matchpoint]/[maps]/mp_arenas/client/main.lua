local arenas = MPConfig.Arenas
local LIGHT = { r = 255, g = 176, b = 96, range = 34.0, intensity = 3.6, spacing = 22.0 }
local night = MPConfig.Lobby.Night

local function currentArena(pos)
    for _, arena in ipairs(arenas) do
        local c = arena.center
        if
            math.abs(pos.x - c.x) < arena.halfX + 40.0
            and math.abs(pos.y - c.y) < arena.halfY + 40.0
            and pos.z > c.z - 400.0
            and pos.z < c.z + 80.0
        then
            return arena
        end
    end
    return nil
end

local function isNight()
    local hour = GetClockHours()
    return hour >= night.StartHour or hour < night.EndHour
end

local function place(point)
    local ped = PlayerPedId()
    DoScreenFadeOut(200)
    while not IsScreenFadedOut() do
        Wait(0)
    end
    FreezeEntityPosition(ped, true)
    SetEntityCoordsNoOffset(ped, point.x, point.y, point.z, false, false, false)
    SetEntityHeading(ped, point.heading or 0.0)
    RequestCollisionAtCoord(point.x, point.y, point.z)
    local deadline = GetGameTimer() + 15000
    while not HasCollisionLoadedAroundEntity(ped) and GetGameTimer() < deadline do
        RequestCollisionAtCoord(point.x, point.y, point.z)
        Wait(0)
    end
    SetEntityVelocity(ped, 0.0, 0.0, 0.0)
    FreezeEntityPosition(ped, false)
    DoScreenFadeIn(300)
end

RegisterNetEvent('mp_arenas:goto', function(point)
    if type(point) ~= 'table' or type(point.x) ~= 'number' or type(point.y) ~= 'number' or type(point.z) ~= 'number' then
        return
    end
    if GetResourceState('mp_spawn') == 'started' then
        local arena = currentArena(vector3(point.x, point.y, point.z))
        if exports.mp_spawn:Transfer(point, arena and arena.name or 'Lobby') then
            return
        end
    end
    place(point)
end)

local function spreadLights(arena)
    local list = {}
    for _, offset in ipairs(arena.lights) do
        local spot = vector3(arena.center.x + offset[1], arena.center.y + offset[2], arena.center.z + offset[3])
        local covered = false
        for _, other in ipairs(list) do
            if #(spot - other) < LIGHT.spacing then
                covered = true
            end
        end
        if not covered then
            list[#list + 1] = spot
        end
    end
    return list
end

local lightsByArena = {}
for _, arena in ipairs(arenas) do
    lightsByArena[arena.key] = spreadLights(arena)
end

local activeLights = nil

local function runLights(lights)
    if activeLights == lights then
        return
    end
    activeLights = lights
    if not lights then
        return
    end
    CreateThread(function()
        local draw, count = DrawLightWithRange, #lights
        local r, g, b, range, intensity = LIGHT.r, LIGHT.g, LIGHT.b, LIGHT.range, LIGHT.intensity
        while activeLights == lights do
            for i = 1, count do
                draw(lights[i], r, g, b, range, intensity)
            end
            Wait(0)
        end
    end)
end

CreateThread(function()
    while true do
        local ped = PlayerPedId()
        local pos = GetEntityCoords(ped)
        local arena = currentArena(pos)
        if
            arena
            and pos.z < arena.center.z - 8.0
            and not IsEntityDead(ped)
            and not IsEntityPositionFrozen(ped)
            and IsEntityVisible(ped)
        then
            place(arena.teamA[1])
        end
        runLights(arena and isNight() and lightsByArena[arena.key] or nil)
        Wait(arena and 400 or 1500)
    end
end)
