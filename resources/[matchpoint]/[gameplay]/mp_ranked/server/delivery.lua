local cfg = MPConfig.Ranked
local rules = cfg.Delivery or {}
local arenas = Ranked.arenas

local D = { rules = rules, arenas = {} }

local function centroid(points)
    local x, y, z = 0.0, 0.0, 0.0
    for _, p in ipairs(points) do
        x, y, z = x + p.x, y + p.y, z + p.z
    end
    local n = #points
    return { x = x / n, y = y / n, z = z / n - 1.0 }
end

for _, arena in ipairs(arenas) do
    local def = arena.delivery
    if def and def.spots and #def.spots > 0 and #arena.teamA > 0 and #arena.teamB > 0 then
        def.baseA = def.baseA or centroid(arena.teamA)
        def.baseB = def.baseB or centroid(arena.teamB)
        D.arenas[#D.arenas + 1] = arena
    end
end

local function near(a, b, radius)
    local dx, dy = a.x - b.x, a.y - b.y
    return dx * dx + dy * dy <= radius * radius and math.abs(a.z - b.z) <= 2.5
end

local function inside(arena, pos)
    local c = arena.center
    return math.abs(pos.x - c.x) <= arena.halfX + 2.0
        and math.abs(pos.y - c.y) <= arena.halfY + 2.0
        and pos.z >= c.z - 2.0
        and pos.z <= c.z + 12.0
end

local function place(o, state, at)
    o.state, o.x, o.y, o.z = state, at.x, at.y, at.z
    o.carrier, o.last, o.held, o.steal, o.idle, o.contested = nil, nil, 0, 0, 0, false
end

local function positions(match)
    local list = {}
    for src, p in pairs(match.players) do
        if p.alive and not p.left then
            local ped = GetPlayerPed(src)
            if ped ~= 0 and DoesEntityExist(ped) then
                local c = GetEntityCoords(ped)
                list[#list + 1] = { src = src, team = p.team, x = c.x, y = c.y, z = c.z - 1.0 }
            end
        end
    end
    return list
end

local function closest(list, o, radius, team)
    local best, bestDist = nil, nil
    for _, e in ipairs(list) do
        if (not team or e.team == team) and near(e, o, radius) then
            local dist = (e.x - o.x) ^ 2 + (e.y - o.y) ^ 2
            if not bestDist or dist < bestDist then
                best, bestDist = e, dist
            end
        end
    end
    return best
end

local function take(o, e)
    o.state, o.carrier, o.team = 'carried', e.src, e.team
    o.last = { x = e.x, y = e.y, z = e.z }
    o.x, o.y, o.z = e.x, e.y, e.z
    o.held, o.steal, o.idle, o.contested = 0, 0, 0, false
end

function D.start(match)
    local def = match.arena.delivery
    local spot = def.spots[((match.round - 1) % #def.spots) + 1]
    local o = { home = spot, team = nil }
    place(o, 'center', spot)
    match.obj = o
    match.overtime = nil
    match.objSign = nil
end

function D.drop(match)
    local o = match.obj
    if not o or o.state ~= 'carried' then
        return
    end
    local at = o.last
    if at and inside(match.arena, at) then
        place(o, 'dropped', at)
    else
        o.team = nil
        place(o, 'center', o.home)
    end
end

function D.tick(match, dt)
    local o = match.obj
    local def = match.arena.delivery
    local list = positions(match)
    if o.state == 'carried' then
        local holder
        for _, e in ipairs(list) do
            if e.src == o.carrier then
                holder = e
                break
            end
        end
        if not holder then
            D.drop(match)
        else
            o.last = { x = holder.x, y = holder.y, z = holder.z }
            o.x, o.y, o.z = holder.x, holder.y, holder.z
            if not inside(match.arena, holder) then
                D.drop(match)
            else
                local base = o.team == 'A' and def.baseA or def.baseB
                if near(holder, base, rules.BaseRadius) then
                    local team = o.team
                    place(o, 'planted', base)
                    o.team = team
                end
            end
        end
    elseif o.state == 'center' or o.state == 'dropped' then
        local e = closest(list, o, rules.PickupRadius)
        if e then
            take(o, e)
        elseif o.state == 'dropped' then
            o.idle = o.idle + dt
            if o.idle >= rules.ReturnSeconds * 1000 then
                o.team = nil
                place(o, 'center', o.home)
            end
        end
    elseif o.state == 'planted' then
        local enemy = o.team == 'A' and 'B' or 'A'
        local thief = closest(list, o, rules.PickupRadius, enemy)
        local contested = closest(list, o, rules.BaseRadius, enemy) ~= nil
        o.contested = contested
        if thief then
            o.steal = o.steal + dt
            if o.steal >= rules.StealSeconds * 1000 then
                take(o, thief)
                if match.overtime then
                    return nil, true
                end
            end
        else
            o.steal = 0
        end
        if o.state == 'planted' and not contested then
            o.held = o.held + dt
            if o.held >= rules.HoldSeconds * 1000 then
                return o.team
            end
        end
    end
    return nil
end

function D.sign(match)
    local o = match.obj
    return ('%s|%s|%s|%s|%s|%s'):format(
        o.state,
        tostring(o.carrier),
        tostring(o.team),
        tostring(o.contested),
        tostring(o.steal > 0),
        tostring(match.overtime)
    )
end

function D.view(match)
    local o = match.obj
    if not o then
        return nil
    end
    local holder = o.carrier and match.players[o.carrier] or nil
    return {
        state = o.state,
        x = o.x,
        y = o.y,
        z = o.z,
        carrier = holder and o.carrier or nil,
        name = holder and holder.name or nil,
        team = o.team,
        held = math.floor(o.held),
        total = rules.HoldSeconds * 1000,
        contested = o.contested or nil,
        steal = o.steal > 0 and math.floor(o.steal) or nil,
        stealTotal = rules.StealSeconds * 1000,
        returnIn = o.state == 'dropped' and math.max(0, rules.ReturnSeconds * 1000 - math.floor(o.idle)) or nil,
        overtime = match.overtime or nil,
    }
end

function D.static(match)
    local def = match.arena.delivery
    return {
        baseA = def.baseA,
        baseB = def.baseB,
        baseRadius = rules.BaseRadius,
        pickupRadius = rules.PickupRadius,
        model = rules.Model,
        holdSeconds = rules.HoldSeconds,
    }
end

Ranked.delivery = D
