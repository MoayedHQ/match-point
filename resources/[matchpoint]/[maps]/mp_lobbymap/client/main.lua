local cfg = MPConfig.Lobby

local function nearLobby(pos, margin)
    return math.abs(pos.x - cfg.Center.x) < cfg.HalfExtent + margin
        and math.abs(pos.y - cfg.Center.y) < cfg.HalfExtent + margin
        and math.abs(pos.z - cfg.Center.z) < 120.0
end

local function rescue(ped)
    local p = cfg.RescuePoint
    DoScreenFadeOut(150)
    local deadline = GetGameTimer() + 1000
    while not IsScreenFadedOut() and GetGameTimer() < deadline do
        Wait(0)
    end
    SetEntityVelocity(ped, 0.0, 0.0, 0.0)
    SetEntityCoordsNoOffset(ped, p.x, p.y, p.z, false, false, false)
    SetEntityHeading(ped, p.heading or 0.0)
    RequestCollisionAtCoord(p.x, p.y, p.z)
    DoScreenFadeIn(300)
end

CreateThread(function()
    while true do
        local ped = PlayerPedId()
        local pos = GetEntityCoords(ped)
        local inside = math.abs(pos.x - cfg.Center.x) < cfg.HalfExtent
            and math.abs(pos.y - cfg.Center.y) < cfg.HalfExtent
        if
            inside
            and pos.z < cfg.FallZ
            and pos.z > cfg.FallZ - 400.0
            and not IsEntityDead(ped)
            and not IsEntityPositionFrozen(ped)
            and IsEntityVisible(ped)
        then
            rescue(ped)
            Wait(1500)
        end
        Wait(inside and 250 or 1500)
    end
end)

local BOARD_KEY = 'mp:ranked:top50'
local screens = cfg.Screens
local displays = {}
local items = {}
local plaques = {}
local topCount = 0

local function triangle(txd, a, ua, va, b, ub, vb, c, uc, vc)
    return {
        a[1],
        a[2],
        a[3],
        b[1],
        b[2],
        b[3],
        c[1],
        c[2],
        c[3],
        255,
        255,
        255,
        255,
        txd,
        'screen',
        ua,
        va,
        1.0,
        ub,
        vb,
        1.0,
        uc,
        vc,
        1.0,
    }
end

local function viewCone()
    local origin = GetFinalRenderedCamCoord()
    local rot = GetFinalRenderedCamRot(2)
    local pitch, yaw = math.rad(rot.x), math.rad(rot.z)
    local forward = vector3(-math.sin(yaw) * math.cos(pitch), math.cos(yaw) * math.cos(pitch), math.sin(pitch))
    local aspect = GetAspectRatio(false)
    local spread = math.atan(math.tan(math.rad(GetFinalRenderedCamFov()) * 0.5) * math.sqrt(1.0 + aspect * aspect))
    return origin, forward, spread
end

local function inView(origin, forward, spread, center, radius, reach)
    local delta = center - origin
    local range = #delta
    if range > reach then
        return false, range
    end
    if range <= radius + 4.0 then
        return true, range
    end
    local ahead = (delta.x * forward.x + delta.y * forward.y + delta.z * forward.z) / range
    return math.acos(math.max(-1.0, math.min(1.0, ahead))) <= spread + 0.15 + math.asin(math.min(1.0, radius / range)),
        range
end

local function visibleScreens(out, list, limit, origin, forward, spread)
    for i = 1, math.min(limit, #list) do
        local item = list[i]
        if inView(origin, forward, spread, item.center, item.radius, item.reach) then
            for _, shape in ipairs(item.shapes) do
                out[#out + 1] = shape
            end
        end
    end
    return out
end

local function topList()
    local out = {}
    local value = GlobalState[BOARD_KEY]
    for i, entry in ipairs(type(value) == 'table' and value or {}) do
        if i > 50 then
            break
        end
        out[i] = {
            name = entry.name,
            rating = entry.rating,
            tier = entry.tier,
            color = entry.color,
            wins = entry.wins,
            losses = entry.losses,
            kills = entry.kills,
            deaths = entry.deaths,
            avatar = entry.avatar,
        }
    end
    return out
end

local function pushTop()
    local list = topList()
    topCount = math.min(#list, 3)
    local payload = json.encode({ top = list })
    for _, display in pairs(displays) do
        if IsDuiAvailable(display.dui) then
            SendDuiMessage(display.dui, payload)
        end
    end
end

local function buildQuad(txd, pos, right, size, v0, v1, absolute)
    local x, y, z = pos[1], pos[2], pos[3]
    if not absolute then
        x, y, z = cfg.Center.x + x, cfg.Center.y + y, cfg.Center.z + z
    end
    local dx, dy = right[1] * size[1] * 0.5, right[2] * size[1] * 0.5
    local top, bottom = z + size[2] * 0.5, z - size[2] * 0.5
    local tl, tr = { x - dx, y - dy, top }, { x + dx, y + dy, top }
    local br, bl = { x + dx, y + dy, bottom }, { x - dx, y - dy, bottom }
    return {
        center = vector3(x, y, z),
        radius = math.max(size[1], size[2]) * 0.6,
        reach = size[1] < 2.0 and screens.PlaqueDistance or screens.DrawDistance,
        shapes = {
            triangle(txd, tl, 0.0, v0, tr, 1.0, v0, br, 1.0, v1),
            triangle(txd, tl, 0.0, v0, br, 1.0, v1, tr, 1.0, v0),
            triangle(txd, tl, 0.0, v0, br, 1.0, v1, bl, 0.0, v1),
            triangle(txd, tl, 0.0, v0, bl, 0.0, v1, br, 1.0, v1),
        },
    }
end

local ready = false
local anchors = {}

local function buildPlaque(index)
    local plaque = screens.Plaque
    local anchor = anchors[index]
    local pos = anchor and { anchor.x, anchor.y, anchor.z + plaque.Size[2] * 0.5 + (plaque.Lift or 0.0) }
        or plaque.List[index]
    if not pos or not displays.Plaques then
        return
    end
    plaques[index] =
        buildQuad(displays.Plaques.txd, pos, { 1.0, 0.0 }, plaque.Size, (index - 1) / 3, index / 3, anchor ~= nil)
end

AddEventHandler('mp_lobbymap:plaqueAnchor', function(index, pos)
    if type(index) ~= 'number' or index < 1 or index > 3 then
        return
    end
    anchors[index] = pos
    buildPlaque(index)
end)
local starting = false

local function ensureDisplays()
    for _, key in ipairs({ 'Wide', 'Tall', 'Plaques' }) do
        local size = screens[key]
        local url = ('nui://%s/web/screens.html?view=%s'):format(GetCurrentResourceName(), key:lower())
        local dui = CreateDui(url, size.Width, size.Height)
        local txd = 'mp_screen_' .. key:lower()
        local runtime = CreateRuntimeTxd(txd)
        CreateRuntimeTextureFromDuiHandle(runtime, 'screen', GetDuiHandle(dui))
        displays[key] = { dui = dui, txd = txd }
    end
    for i, s in ipairs(screens.List) do
        items[i] = buildQuad(displays[s.view].txd, s.pos, s.right, s.size, 0.0, 1.0)
    end
    for i = 1, #screens.Plaque.List do
        buildPlaque(i)
    end
    local deadline = GetGameTimer() + 8000
    while GetGameTimer() < deadline do
        if
            IsDuiAvailable(displays.Wide.dui)
            and IsDuiAvailable(displays.Tall.dui)
            and IsDuiAvailable(displays.Plaques.dui)
        then
            break
        end
        Wait(100)
    end
    Wait(500)
    ready = true
    pushTop()
end

AddStateBagChangeHandler(BOARD_KEY, 'global', function()
    SetTimeout(0, pushTop)
end)

CreateThread(function()
    local drawPoly, unpack = DrawTexturedPoly, table.unpack
    while true do
        local pos = GetEntityCoords(PlayerPedId())
        if nearLobby(pos, screens.DrawDistance) then
            if not starting then
                starting = true
                CreateThread(ensureDisplays)
            end
            local origin, forward, spread = viewCone()
            local shapes = {}
            if ready then
                visibleScreens(shapes, items, #items, origin, forward, spread)
                visibleScreens(shapes, plaques, topCount, origin, forward, spread)
            end
            local shapeCount = #shapes
            if shapeCount == 0 then
                Wait(150)
            else
                local stopAt = GetGameTimer() + 250
                repeat
                    for i = 1, shapeCount do
                        drawPoly(unpack(shapes[i], 1, 24))
                    end
                    Wait(0)
                until GetGameTimer() >= stopAt
            end
        else
            Wait(1500)
        end
    end
end)

AddEventHandler('onResourceStop', function(resource)
    if resource ~= GetCurrentResourceName() then
        return
    end
    for _, display in pairs(displays) do
        DestroyDui(display.dui)
    end
end)
