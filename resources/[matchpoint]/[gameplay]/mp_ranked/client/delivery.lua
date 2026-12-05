local ui = MPUI
local rules = MPConfig.Ranked.Delivery or {}
local carry = rules.Carry or { bone = 57005, offset = { 0.10, 0.0, 0.0 }, rotation = { 0.0, 280.0, 53.0 } }
local lift = rules.GroundLift or 0.15

local static, obj, team = nil, nil, nil
local prop, heldBy = nil, nil
local session = 0

local OWN = { 242, 212, 12 }
local ENEMY = { 255, 74, 28 }
local NEUTRAL = { 236, 236, 236 }
local CARRIER = { 40, 140, 255 }

local function removeProp()
    if prop and DoesEntityExist(prop) then
        DeleteEntity(prop)
    end
    prop, heldBy = nil, nil
end

local function clear()
    static, obj = nil, nil
    Ranked.objective, Ranked.deliveryBase = nil, nil
    session = session + 1
    removeProp()
end

local function colorOf(side)
    if not side then
        return NEUTRAL
    end
    return side == team and OWN or ENEMY
end

local function ring(at, radius, color, alpha, height)
    DrawMarker(
        1,
        at.x,
        at.y,
        at.z + 0.02,
        0.0,
        0.0,
        0.0,
        0.0,
        0.0,
        0.0,
        radius * 2.0,
        radius * 2.0,
        height,
        color[1],
        color[2],
        color[3],
        alpha,
        false,
        false,
        2,
        false,
        nil,
        nil,
        false
    )
end

local function ensureProp(hash, x, y, z)
    if prop and DoesEntityExist(prop) then
        return prop
    end
    prop = CreateObjectNoOffset(hash, x, y, z, false, false, false)
    heldBy = nil
    if not DoesEntityExist(prop) then
        prop = nil
        return nil
    end
    SetEntityCollision(prop, false, false)
    FreezeEntityPosition(prop, true)
    return prop
end

local function carrierPed(o)
    if not o.carrier then
        return 0
    end
    local player = GetPlayerFromServerId(o.carrier)
    if player == -1 then
        return 0
    end
    local ped = GetPlayerPed(player)
    return DoesEntityExist(ped) and ped or 0
end

local function drawObject(hash, o)
    local color = colorOf(o.team)
    if o.state == 'carried' then
        local ped = carrierPed(o)
        if ped == 0 then
            removeProp()
            return
        end
        local at = GetEntityCoords(ped)
        local entity = ensureProp(hash, at.x, at.y, at.z)
        if entity and heldBy ~= ped then
            AttachEntityToEntity(
                entity,
                ped,
                GetPedBoneIndex(ped, carry.bone),
                carry.offset[1],
                carry.offset[2],
                carry.offset[3],
                carry.rotation[1],
                carry.rotation[2],
                carry.rotation[3],
                true,
                true,
                false,
                true,
                1,
                true
            )
            heldBy = ped
        end
        DrawMarker(
            2,
            at.x,
            at.y,
            at.z + 1.35,
            0.0,
            0.0,
            0.0,
            180.0,
            0.0,
            0.0,
            0.4,
            0.4,
            0.4,
            CARRIER[1],
            CARRIER[2],
            CARRIER[3],
            235,
            true,
            true,
            2,
            false,
            nil,
            nil,
            false
        )
        DrawLightWithRange(at.x, at.y, at.z + 1.2, CARRIER[1], CARRIER[2], CARRIER[3], 2.5, 2.0)
        return
    end
    local entity = ensureProp(hash, o.x, o.y, o.z + lift)
    if entity then
        if heldBy then
            DetachEntity(entity, false, false)
            FreezeEntityPosition(entity, true)
            heldBy = nil
        end
        SetEntityCoordsNoOffset(entity, o.x, o.y, o.z + lift, false, false, false)
        SetEntityHeading(entity, (GetGameTimer() / 20.0) % 360.0)
    end
    ring(o, static.pickupRadius, color, 150, 0.2)
    DrawMarker(
        1,
        o.x,
        o.y,
        o.z,
        0.0,
        0.0,
        0.0,
        0.0,
        0.0,
        0.0,
        0.22,
        0.22,
        7.0,
        color[1],
        color[2],
        color[3],
        110,
        false,
        false,
        2,
        false,
        nil,
        nil,
        false
    )
    DrawLightWithRange(o.x, o.y, o.z + 0.8, color[1], color[2], color[3], 4.0, 3.0)
end

local function run()
    session = session + 1
    local mine = session
    CreateThread(function()
        local hash = MP.loadModel(static and static.model)
        while session == mine and static do
            ring(static.baseA, static.baseRadius, colorOf('A'), 70, 0.3)
            ring(static.baseB, static.baseRadius, colorOf('B'), 70, 0.3)
            if obj and hash then
                drawObject(hash, obj)
            else
                removeProp()
            end
            Wait(0)
        end
        if hash then
            SetModelAsNoLongerNeeded(hash)
        end
        if session == mine then
            removeProp()
        end
    end)
end

RegisterNetEvent('mp_ranked:match', function(view)
    if type(view) ~= 'table' then
        return
    end
    if type(view.delivery) ~= 'table' or view.phase == 'finished' then
        if static then
            clear()
        end
        return
    end
    team = view.team
    obj = type(view.objective) == 'table' and view.objective or nil
    local fresh = static == nil
    static = view.delivery
    Ranked.objective, Ranked.deliveryBase = obj, static.baseB
    if fresh then
        run()
    end
end)

RegisterNetEvent('mp_ranked:objective', function(data)
    if not static or type(data) ~= 'table' then
        return
    end
    obj = data
    Ranked.objective = data
    if Ranked.matchUi then
        ui:Send('match', 'objective', data)
    end
end)

RegisterNetEvent('mp_ranked:cancelled', clear)
RegisterNetEvent('mp_ranked:result', clear)

AddEventHandler('onResourceStop', function(resource)
    if resource == GetCurrentResourceName() then
        removeProp()
    end
end)
