local base = exports.mp_base
local S = MP.schema
local util = MP.util

local MESSAGE_MAX = 500
local NOTE_MAX = 2000
local VEHICLE_KINDS = { 'automobile', 'bike', 'boat', 'heli', 'plane', 'submarine', 'trailer', 'train' }

local returnPoint = {}

local function started(name)
    return GetResourceState(name) == 'started'
end

local function audit(src, action, target, details)
    base:Audit(src, action, base:GetAccountId(target or src), details)
end

local function hostileTarget(src, accountId)
    local target = accountId and base:GetSource(accountId)
    if not target then
        return nil, 'player is not online'
    end
    if target ~= src then
        local allowed, why = base:CanTargetAccount(src, accountId)
        if not allowed then
            return nil, why
        end
    end
    return target
end

function Admin.rememberPosition(src)
    local ped = GetPlayerPed(src)
    if ped == 0 then
        return
    end
    local coords = GetEntityCoords(ped)
    returnPoint[src] = { x = coords.x, y = coords.y, z = coords.z, bucket = GetPlayerRoutingBucket(src) }
end

local function troll(effect)
    return {
        permission = 'player.troll',
        run = function(src, data)
            local target, why = hostileTarget(src, data.account)
            if not target then
                return false, why
            end
            TriggerClientEvent('mp_admin:troll', target, effect)
            audit(src, 'admin.troll', target, { effect = effect })
            return true, { message = 'Command sent!' }
        end,
    }
end

local function vehicleOf(src)
    local ped = GetPlayerPed(src)
    local vehicle = ped ~= 0 and GetVehiclePedIsIn(ped, false) or 0
    return vehicle ~= 0 and DoesEntityExist(vehicle) and vehicle or nil
end

local function vehicleEffect(name, message)
    return {
        permission = 'admin.vehicle',
        run = function(src)
            if not vehicleOf(src) then
                return false, 'You are not currently in a vehicle!'
            end
            TriggerClientEvent('mp_admin:vehicle', src, name)
            audit(src, 'admin.vehicle', nil, { action = name })
            return true, { message = message }
        end,
    }
end

local actions = {}

actions.mode = {
    permission = 'admin.menu',
    run = function(src, data)
        if not data.mode then
            return false, 'invalid_request'
        end
        return Admin.setMode(src, data.mode)
    end,
}

actions.teleport = {
    permission = 'player.teleport',
    run = function(src, data)
        if not data.x or not data.y then
            return false, 'invalid_request'
        end
        if Admin.inMatch(src) then
            return false, 'Not available during a match.'
        end
        Admin.rememberPosition(src)
        TriggerClientEvent('mp_admin:teleport', src, data.x + 0.0, data.y + 0.0, (data.z or 0) + 0.0)
        audit(src, 'admin.teleport', nil, { x = data.x, y = data.y, z = data.z })
        return true, { message = 'Sent you into the wormhole!' }
    end,
}

actions.teleportBack = {
    permission = 'player.teleport',
    run = function(src)
        local point = returnPoint[src]
        if not point then
            return false, "You don't have a last location to go back to!"
        end
        if Admin.inMatch(src) then
            return false, 'Not available during a match.'
        end
        Admin.rememberPosition(src)
        if point.bucket ~= GetPlayerRoutingBucket(src) then
            SetPlayerRoutingBucket(src, point.bucket)
        end
        TriggerClientEvent('mp_admin:teleport', src, point.x, point.y, point.z)
        audit(src, 'admin.teleport', nil, { x = point.x, y = point.y, z = point.z })
        return true, { message = 'Sent you into the wormhole!' }
    end,
}

actions.healAll = {
    permission = 'player.heal',
    run = function(src)
        local count = 0
        for _, player in ipairs(base:GetLoadedPlayers()) do
            if not Admin.inMatch(player.src) then
                Admin.heal(player.src)
                count = count + 1
            end
        end
        audit(src, 'admin.healAll', nil, { players = count })
        return true, { message = ('Healed and revived %d players outside matches.'):format(count) }
    end,
}

actions.announce = {
    permission = 'server.announce',
    run = function(src, data)
        local text = util.sanitizeText(data.text or '', MESSAGE_MAX)
        if not text or text == '' then
            return false, 'You cannot have an empty input.'
        end
        local author = base:GetActor(src).name
        TriggerClientEvent('mp_admin:announcement', -1, { kind = 'announcement', author = author, text = text })
        base:LogChat({
            kind = 'system',
            accountId = base:GetAccountId(src),
            name = util.sanitizeText('(Broadcast) ' .. author, 64),
            text = text,
        })
        audit(src, 'server.announce', nil, { text = text })
        return true, { message = 'Sending the announcement.' }
    end,
}

actions.message = {
    permission = 'player.message',
    run = function(src, data)
        local target = data.account and base:GetSource(data.account)
        if not target then
            return false, 'player is not online'
        end
        local text = util.sanitizeText(data.text or '', MESSAGE_MAX)
        if not text or text == '' then
            return false, 'You cannot have an empty input.'
        end
        TriggerClientEvent(
            'mp_admin:announcement',
            target,
            { kind = 'message', author = base:GetActor(src).name, text = text }
        )
        audit(src, 'admin.message', target, { text = text })
        return true, { message = 'Your DM has been sent!' }
    end,
}

actions.note = {
    permission = 'player.search',
    run = function(src, data)
        if not data.account then
            return false, 'invalid_request'
        end
        local allowed, why = base:CanTargetAccount(src, data.account)
        if not allowed and base:GetAccountId(src) ~= data.account then
            return false, why or 'forbidden'
        end
        local note = util.trim(((data.text or ''):gsub('[\0-\8\11-\31\127]', '')))
        if utf8.len(note) > NOTE_MAX then
            return false, 'The note is too long.'
        end
        local saved
        if note == '' then
            saved = DB.update('DELETE FROM mp_player_notes WHERE account_id = ?', { data.account })
        else
            saved = DB.update(
                [[
            INSERT INTO mp_player_notes (account_id, note, author_name) VALUES (?, ?, ?)
            ON DUPLICATE KEY UPDATE note = VALUES(note), author_name = VALUES(author_name)
        ]],
                { data.account, note, base:GetActor(src).name }
            )
        end
        if saved == nil then
            return false, 'database unavailable'
        end
        base:Audit(src, 'admin.note', data.account, { note = util.sanitizeText(note, 200) })
        return true, { message = 'Player note changed.' }
    end,
}

actions.clearArea = {
    permission = 'admin.clearArea',
    run = function(src, data)
        if not data.radius then
            return false, 'Invalid radius input. Try again.'
        end
        TriggerClientEvent('mp_admin:clearArea', src, data.radius + 0.0)
        audit(src, 'admin.clearArea', nil, { radius = data.radius })
        return true, { message = ('Clearing area with radius of %dm'):format(data.radius) }
    end,
}

actions.drunk = troll('drunk')
actions.fire = troll('fire')
actions.wildAttack = troll('wildAttack')

actions.vehicleFix = vehicleEffect('fix', 'Vehicle fixed!')
actions.vehicleBoost = vehicleEffect('boost', nil)

actions.vehicleDelete = {
    permission = 'admin.vehicle',
    run = function(src)
        local vehicle = vehicleOf(src)
        if not vehicle then
            return false, 'You are not currently in a vehicle!'
        end
        DeleteEntity(vehicle)
        audit(src, 'admin.vehicle', nil, { action = 'delete' })
        return true, { message = 'Vehicle deleted!' }
    end,
}

actions.vehicleSpawn = {
    permission = 'admin.vehicle',
    run = function(src, data)
        if not data.model or not data.kind then
            return false, 'invalid_request'
        end
        local ped = GetPlayerPed(src)
        if ped == 0 then
            return false, 'no ped'
        end
        local coords, heading = GetEntityCoords(ped), GetEntityHeading(ped)
        local seats, velocity = { [-1] = ped }, nil
        local old = vehicleOf(src)
        if old then
            velocity = GetEntityVelocity(old)
            seats = {}
            for seat = -1, 6 do
                local occupant = GetPedInVehicleSeat(old, seat)
                if occupant and occupant > 0 then
                    seats[seat] = occupant
                end
            end
            DeleteEntity(old)
        end
        local vehicle = CreateVehicleServerSetter(joaat(data.model), data.kind, coords.x, coords.y, coords.z, heading)
        local deadline = GetGameTimer() + 2000
        while not DoesEntityExist(vehicle) do
            if GetGameTimer() > deadline then
                return false, 'The vehicle could not be spawned.'
            end
            Wait(5)
        end
        SetEntityRoutingBucket(vehicle, GetPlayerRoutingBucket(src))
        if velocity then
            SetEntityVelocity(vehicle, velocity.x, velocity.y, velocity.z)
        end
        local owners = {}
        for _, player in ipairs(base:GetLoadedPlayers()) do
            owners[GetPlayerPed(player.src)] = player.src
        end
        local netId = NetworkGetNetworkIdFromEntity(vehicle)
        for seat, occupant in pairs(seats) do
            if owners[occupant] then
                TriggerClientEvent('mp_admin:seat', owners[occupant], netId, seat)
            end
        end
        audit(src, 'admin.vehicle', nil, { action = 'spawn', model = data.model })
        return true, { message = 'Vehicle spawned!' }
    end,
}

local BLIPS_STRIKE_SECONDS = 60
local BLIPS_OFF_GRACE = 15
local blipsOn = {}
local blipsOffAt = {}
local blipsWarnedAt = {}

local function setBlips(src, value)
    if value then
        blipsOn[src] = true
        blipsOffAt[src] = nil
    elseif blipsOn[src] then
        blipsOn[src] = nil
        blipsOffAt[src] = os.time()
    end
    TriggerClientEvent('mp_admin:blips', src, value == true)
end

local function reportBlips(src, strike)
    if GetResourceState('mp_anticheat') ~= 'started' then
        return
    end
    pcall(function()
        exports.mp_anticheat:Report(src, 'ranked_staff_blips', { strike = strike }, strike == 'kick' and 5 or 3)
    end)
end

local function rankedStrike(src)
    setBlips(src, false)
    local now = os.time()
    if blipsWarnedAt[src] and now - blipsWarnedAt[src] < BLIPS_STRIKE_SECONDS then
        blipsWarnedAt[src] = nil
        reportBlips(src, 'kick')
        audit(src, 'admin.blips.kick', nil, {})
        DropPlayer(src, 'You were removed for using staff blips during a ranked match after a warning.')
        return false, 'Kicked for staff blips in ranked.'
    end
    blipsWarnedAt[src] = now
    reportBlips(src, 'warning')
    MP.reply(
        src,
        'Staff blips are not allowed during ranked matches. They were turned off. Turning them on again now will kick you.',
        'error'
    )
    return false, 'Staff blips are not allowed during ranked matches. Warning issued.'
end

actions.blips = {
    permission = 'admin.blips',
    run = function(src)
        if blipsOn[src] then
            setBlips(src, false)
            audit(src, 'admin.blips', nil, { enabled = false })
            return true, { message = 'Player blips disabled.' }
        end
        if Admin.inMatch(src) then
            return rankedStrike(src)
        end
        setBlips(src, true)
        audit(src, 'admin.blips', nil, { enabled = true })
        return true, { message = 'Player blips enabled.' }
    end,
}

local idsOn = {}

local function setIds(src, value)
    idsOn[src] = value == true or nil
    TriggerClientEvent('mp_admin:ids', src, value == true)
end

actions.ids = {
    permission = 'identity.overhead.staff',
    run = function(src)
        if idsOn[src] then
            setIds(src, false)
            audit(src, 'admin.ids', nil, { enabled = false })
            return true, { message = 'Player IDs hidden.' }
        end
        if Admin.inMatch(src) then
            return false, 'Player IDs are not allowed during ranked matches.'
        end
        setIds(src, true)
        audit(src, 'admin.ids', nil, { enabled = true })
        return true, { message = 'Player IDs shown.' }
    end,
}

CreateThread(function()
    while true do
        Wait(3000)
        for src in pairs(idsOn) do
            if not GetPlayerName(src) then
                idsOn[src] = nil
            elseif Admin.inMatch(src) or not base:HasPermission(src, 'identity.overhead.staff') then
                setIds(src, false)
            end
        end
        for src in pairs(blipsOn) do
            if not GetPlayerName(src) then
                blipsOn[src] = nil
            elseif Admin.inMatch(src) then
                rankedStrike(src)
            elseif not base:HasPermission(src, 'admin.blips') then
                setBlips(src, false)
            end
        end
    end
end)

AddEventHandler('playerDropped', function()
    local src = math.tointeger(tonumber(source))
    if not src then
        return
    end
    blipsOn[src] = nil
    blipsOffAt[src] = nil
    blipsWarnedAt[src] = nil
    idsOn[src] = nil
end)

exports('BlipsEnabled', function(src)
    if blipsOn[src] then
        return true
    end
    local offAt = blipsOffAt[src]
    return offAt ~= nil and os.time() - offAt <= BLIPS_OFF_GRACE
end)

MP.callback.register('mp_admin:menu', {
    permission = 'admin.menu',
    rate = { 8, 2 },
    schema = {
        S.object({
            action = S.enum(util.keys(actions)),
            account = S.optional(S.int(1, 2147483647)),
            mode = S.optional(S.enum({ 'noclip', 'godmode', 'superjump', 'normal' })),
            text = S.optional(S.string(0, NOTE_MAX)),
            x = S.optional(S.number(-20000, 20000)),
            y = S.optional(S.number(-20000, 20000)),
            z = S.optional(S.number(-20000, 20000)),
            radius = S.optional(S.int(0, 300)),
            model = S.optional(S.string(1, 64, { pattern = '^[%w_%-]+$' })),
            kind = S.optional(S.enum(VEHICLE_KINDS)),
        }),
    },
}, function(src, data)
    local action = actions[data.action]
    if not base:HasPermission(src, action.permission) then
        return false, 'You do not have this permission.'
    end
    return action.run(src, data)
end)

MP.net.on(
    'mp_admin:spectateCycle',
    { permission = 'player.spectate', rate = { 5, 2 }, schema = { S.bool() } },
    function(src, forward)
        local current = Admin.spectateTarget(src)
        if not current then
            return
        end
        local list, index = {}, nil
        for _, player in ipairs(base:GetLoadedPlayers()) do
            if player.src == current or (player.src ~= src and base:CanTarget(src, player.src)) then
                list[#list + 1] = player
            end
        end
        table.sort(list, function(a, b)
            return a.src < b.src
        end)
        for i, player in ipairs(list) do
            if player.src == current then
                index = i
            end
        end
        if not index or #list < 2 then
            return MP.reply(src, 'There are no players to cycle to.', 'error')
        end
        local nextPlayer = list[(index - 1 + (forward and 1 or -1)) % #list + 1]
        local ok, why = Admin.runAction(src, 'spectate', nextPlayer.accountId, {})
        if not ok then
            MP.reply(src, tostring(why), 'error')
        end
    end
)

function Admin.resolvePanelTarget(text)
    if not text or text == '' then
        return nil
    end
    local id = math.tointeger(tonumber(text))
    if id then
        local accountId = base:ResolveTarget(tostring(id))
        if accountId then
            return { accountId = accountId }
        end
    end
    if id and base:IsLoaded(id) then
        return { accountId = base:GetAccountId(id) }
    end
    local needle = text:lower()
    local found = {}
    for _, player in ipairs(base:GetLoadedPlayers()) do
        if player.accountId == id then
            return { accountId = id }
        end
        if player.name:lower():find(needle, 1, true) then
            found[#found + 1] = player.accountId
        end
    end
    if #found == 1 then
        return { accountId = found[1] }
    end
    if #found > 1 then
        return { search = text }
    end
    return nil, ('Was unable to find an online player with ID or a username of %s'):format(text)
end

AddEventHandler('mp:playerUnloaded', function(src)
    returnPoint[src] = nil
end)

CreateThread(function()
    if not MP.awaitBase() then
        return
    end
    local ok, err = base:SchemaReady()
    if not ok then
        print(('^1[mp_admin] database not ready: %s^7'):format(tostring(err)))
    end
end)
