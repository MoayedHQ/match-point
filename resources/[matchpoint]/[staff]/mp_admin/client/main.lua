local ui = MPUI

AdminClient = {}

local isOpen = false
local frozen = false
local spectate = nil

local function close()
    if not isOpen then
        return
    end
    isOpen = false
    ui:Close('admin')
end

local opening = false

local function open(target)
    if isOpen or opening or ui:HasFocus() or IsPauseMenuActive() then
        return
    end
    opening = true
    local ok, data = MP.callback.await('mp_admin:open')
    opening = false
    if not ok then
        return
    end
    isOpen = true
    data.target = type(target) == 'table' and target or nil
    ui:Open('admin', data, { focus = true, cursor = data.target ~= nil, keepInput = data.target == nil })
    CreateThread(function()
        local releaseAt
        while isOpen or GetGameTimer() < (releaseAt or 0) do
            if isOpen then
                releaseAt = GetGameTimer() + 300
            end
            DisableControlAction(0, 199, true)
            DisableControlAction(0, 200, true)
            DisableControlAction(0, 27, true)
            Wait(0)
        end
    end)
end

local handlers = {}

local CLOSING_ACTIONS = { teleport = true, teleportBack = true, vehicleSpawn = true, vehicleBoost = true }
local CLOSING_MODES = { noclip = true, superjump = true }
local CLOSING_TOOLS = { noclip = true, waypoint = true, revive = true }

function handlers.focus(data)
    if isOpen then
        ui:SetFocus('admin', { cursor = data.input == true, keepInput = data.input ~= true })
    end
    return { true }
end

function handlers.menu(data)
    local request = {
        action = data.action,
        account = data.account,
        mode = data.mode,
        text = data.text,
        x = data.x,
        y = data.y,
        z = data.z,
        radius = data.radius,
    }
    if data.action == 'vehicleSpawn' then
        local model = tostring(data.model or ''):lower()
        local kind = AdminClient.vehicleKind(model)
        if not kind then
            return { false, ("The vehicle model name '%s' does not exist!"):format(model) }
        end
        request.model, request.kind = model, kind
    end
    local ok, result = MP.callback.await('mp_admin:menu', request)
    if ok and (CLOSING_ACTIONS[data.action] or (data.action == 'mode' and CLOSING_MODES[data.mode])) then
        close()
    end
    return { ok, result }
end

function handlers.players()
    return { MP.callback.await('mp_admin:players') }
end

function handlers.search(data)
    return { MP.callback.await('mp_admin:search', data.query) }
end

function handlers.profile(data)
    return { MP.callback.await('mp_admin:profile', data.accountId) }
end

function handlers.action(data)
    return { MP.callback.await('mp_admin:action', data.action, data.accountId, data.params) }
end

function handlers.audit(data)
    return { MP.callback.await('mp_admin:audit', data.filters) }
end

function handlers.map()
    return { MP.callback.await('mp_admin:map') }
end

function handlers.notes(data)
    return { MP.callback.await('mp_admin:notes', data) }
end

function handlers.bulk(data)
    return { MP.callback.await('mp_admin:bulk', data) }
end

function handlers.dashboard()
    return { MP.callback.await('mp_admin:dashboard') }
end

function handlers.punishments(data)
    return { MP.callback.await('mp_admin:punishments', { filter = data.filter }) }
end

function handlers.tool(data)
    if data.name == 'appearance' then
        close()
    end
    local ok, result = MP.callback.await('mp_admin:tool', { name = data.name })
    if ok and CLOSING_TOOLS[data.name] then
        close()
    end
    return { ok, result }
end

function handlers.world()
    return { MP.callback.await('mp_admin:world') }
end

function handlers.setWorld(data)
    return {
        MP.callback.await('mp_admin:setWorld', {
            hour = data.hour,
            minute = data.minute,
            weather = data.weather,
            freeze = data.freeze,
        }),
    }
end

function handlers.radioState()
    return { MP.callback.await('mp_admin:radioState') }
end

function handlers.radioAction(data)
    return {
        MP.callback.await('mp_admin:radioAction', {
            action = data.action,
            frequency = data.frequency,
            mode = data.mode,
            label = data.label,
            target = data.target,
            account = data.account,
        }),
    }
end

function handlers.queueState()
    return { MP.callback.await('mp_admin:queueState') }
end

function handlers.queueAction(data)
    return {
        MP.callback.await('mp_admin:queueAction', {
            action = data.action,
            entry = data.entry,
            account = data.account,
            target = data.target,
            points = data.points,
            days = data.days,
            note = data.note,
            value = data.value,
        }),
    }
end

function handlers.rankedList()
    return { MP.callback.await('mp_admin:rankedList') }
end

function handlers.rankedAction(data)
    return {
        MP.callback.await('mp_admin:rankedAction', {
            action = data.action,
            match = data.match,
            player = data.player,
            target = data.target,
            team = data.team,
            delta = data.delta,
            value = data.value,
        }),
    }
end

function handlers.reports(data)
    return { MP.callback.await('mp_reports:list', { filter = data.filter }) }
end

function handlers.report(data)
    return { MP.callback.await('mp_reports:get', { id = data.id }) }
end

function handlers.reportAction(data)
    return { MP.callback.await('mp_reports:act', { id = data.id, action = data.action, note = data.note }) }
end

function handlers.reportStaff()
    return { MP.callback.await('mp_reports:performance') }
end

for action, callback in pairs({
    ranks = 'rankOverview',
    rankSave = 'rankSave',
    rankDelete = 'rankDelete',
    rankAssign = 'rankAssign',
    server = 'server',
    serverSchedule = 'serverSchedule',
    serverStorm = 'serverStorm',
    resources = 'resources',
    resource = 'resource',
}) do
    handlers[action] = function(data)
        if next(data) == nil then
            return { MP.callback.await('mp_admin:' .. callback) }
        end
        return { MP.callback.await('mp_admin:' .. callback, data) }
    end
end

function handlers.close()
    close()
    return { true }
end

handlers.escape = handlers.close

local NOTIFY_KINDS = { info = true, success = true, error = true, warning = true }

function handlers.notify(data)
    if type(data.message) ~= 'string' or data.message == '' or GetResourceState('mp_notify') ~= 'started' then
        return { false }
    end
    MP.notify(data.message:sub(1, 300), NOTIFY_KINDS[data.type] and data.type or 'info')
    return { true }
end

local function registerApp()
    ui:Register('admin', function(action, data)
        local handler = handlers[action]
        if not handler then
            return nil
        end
        return handler(type(data) == 'table' and data or {})
    end)
end

registerApp()

local blipsGeneration = 0
local playerBlips = {}

local function clearPlayerBlips()
    for _, entry in pairs(playerBlips) do
        if DoesBlipExist(entry.blip) then
            RemoveBlip(entry.blip)
        end
    end
    playerBlips = {}
end

RegisterNetEvent('mp_admin:blips', function(enabled)
    blipsGeneration = blipsGeneration + 1
    clearPlayerBlips()
    if enabled ~= true then
        return
    end
    local generation = blipsGeneration
    CreateThread(function()
        while generation == blipsGeneration do
            local me = PlayerId()
            local seen = {}
            for _, player in ipairs(GetActivePlayers()) do
                if player ~= me then
                    local serverId = GetPlayerServerId(player)
                    local ped = GetPlayerPed(player)
                    seen[serverId] = true
                    local entry = playerBlips[serverId]
                    if ped ~= 0 and (not entry or entry.ped ~= ped or not DoesBlipExist(entry.blip)) then
                        if entry and DoesBlipExist(entry.blip) then
                            RemoveBlip(entry.blip)
                        end
                        local blip = AddBlipForEntity(ped)
                        SetBlipSprite(blip, 1)
                        SetBlipColour(blip, 0)
                        SetBlipScale(blip, 0.8)
                        ShowHeadingIndicatorOnBlip(blip, true)
                        BeginTextCommandSetBlipName('STRING')
                        AddTextComponentSubstringPlayerName(GetPlayerName(player))
                        EndTextCommandSetBlipName(blip)
                        playerBlips[serverId] = { ped = ped, blip = blip }
                    end
                end
            end
            for serverId, entry in pairs(playerBlips) do
                if not seen[serverId] then
                    if DoesBlipExist(entry.blip) then
                        RemoveBlip(entry.blip)
                    end
                    playerBlips[serverId] = nil
                end
            end
            Wait(1000)
        end
    end)
end)

local IDS_DISTANCE = 150.0
local TAG_NAME, TAG_HEALTH, TAG_AUDIO = 0, 2, 4
local idsGeneration = 0
local playerTags = {}

local function clearPlayerTags()
    for _, entry in pairs(playerTags) do
        if IsMpGamerTagActive(entry.tag) then
            RemoveMpGamerTag(entry.tag)
        end
    end
    playerTags = {}
end

local function tagLabel(player)
    local serverId = GetPlayerServerId(player)
    local entry = GlobalState['mp:id:' .. serverId]
    if type(entry) == 'table' and entry.l then
        return tostring(entry.l)
    end
    return tostring(serverId)
end

RegisterNetEvent('mp_admin:ids', function(enabled)
    idsGeneration = idsGeneration + 1
    clearPlayerTags()
    if enabled ~= true then
        return
    end
    local generation = idsGeneration
    CreateThread(function()
        while generation == idsGeneration do
            local me = PlayerId()
            local origin = GetEntityCoords(PlayerPedId())
            local seen = {}
            for _, player in ipairs(GetActivePlayers()) do
                if player ~= me then
                    local ped = GetPlayerPed(player)
                    if ped ~= 0 then
                        seen[player] = true
                        local label = tagLabel(player)
                        local entry = playerTags[player]
                        if
                            not entry
                            or entry.ped ~= ped
                            or entry.label ~= label
                            or not IsMpGamerTagActive(entry.tag)
                        then
                            if entry and IsMpGamerTagActive(entry.tag) then
                                RemoveMpGamerTag(entry.tag)
                            end
                            entry = {
                                tag = CreateFakeMpGamerTag(ped, label, false, false, '', 0),
                                ped = ped,
                                label = label,
                            }
                            playerTags[player] = entry
                        end
                        local tag = entry.tag
                        if #(GetEntityCoords(ped) - origin) <= IDS_DISTANCE then
                            local talking = NetworkIsPlayerTalking(player) or MumbleIsPlayerTalking(player)
                            SetMpGamerTagVisibility(tag, TAG_NAME, true)
                            SetMpGamerTagHealthBarColour(tag, 129)
                            SetMpGamerTagAlpha(tag, TAG_HEALTH, 255)
                            SetMpGamerTagVisibility(tag, TAG_HEALTH, true)
                            SetMpGamerTagAlpha(tag, TAG_AUDIO, 255)
                            SetMpGamerTagVisibility(tag, TAG_AUDIO, talking)
                            SetMpGamerTagColour(tag, TAG_AUDIO, talking and 12 or 0)
                            SetMpGamerTagColour(tag, TAG_NAME, talking and 12 or 0)
                        else
                            SetMpGamerTagVisibility(tag, TAG_NAME, false)
                            SetMpGamerTagVisibility(tag, TAG_HEALTH, false)
                            SetMpGamerTagVisibility(tag, TAG_AUDIO, false)
                        end
                    end
                end
            end
            for player, entry in pairs(playerTags) do
                if not seen[player] then
                    if IsMpGamerTagActive(entry.tag) then
                        RemoveMpGamerTag(entry.tag)
                    end
                    playerTags[player] = nil
                end
            end
            Wait(250)
        end
        clearPlayerTags()
    end)
end)

AddEventHandler('onResourceStop', function(resource)
    if resource == GetCurrentResourceName() then
        clearPlayerBlips()
        clearPlayerTags()
    end
end)

RegisterNetEvent('mp_admin:openPanel', function(target)
    CreateThread(function()
        open(target)
    end)
end)

RegisterCommand('+mp_admin', function()
    if isOpen then
        close()
    else
        ExecuteCommand('admin')
    end
end, false)
RegisterCommand('-mp_admin', function() end, false)
RegisterKeyMapping('+mp_admin', 'Open admin menu', 'keyboard', 'F10')

RegisterNetEvent('mp_admin:heal', function()
    local ped = PlayerPedId()
    if IsEntityDead(ped) then
        return
    end
    SetEntityHealth(ped, GetEntityMaxHealth(ped))
    ClearPedBloodDamage(ped)
end)

RegisterNetEvent('mp_admin:frozen', function(value)
    frozen = value == true
    FreezeEntityPosition(PlayerPedId(), frozen)
    AdminClient.alert('frozen', frozen and 'You have been frozen by a server admin!', 'warning')
end)

CreateThread(function()
    while true do
        if frozen then
            DisableAllControlActions(0)
            EnableControlAction(0, 1, true)
            EnableControlAction(0, 2, true)
            EnableControlAction(0, 245, true)
            EnableControlAction(0, 249, true)
            Wait(0)
        else
            Wait(500)
        end
    end
end)

local function restoreSelf()
    if not spectate then
        return
    end
    local ped = PlayerPedId()
    local saved = spectate.saved
    spectate = nil
    NetworkSetInSpectatorMode(false, ped)
    SetEntityCoords(ped, saved.x, saved.y, saved.z, false, false, false, false)
    SetEntityHeading(ped, saved.heading)
    SetEntityCollision(ped, true, true)
    FreezeEntityPosition(ped, frozen)
    SetEntityVisible(ped, true, false)
    SetEntityInvincible(ped, false)
end

local function stopSpectate()
    if not spectate then
        return
    end
    restoreSelf()
    TriggerServerEvent('mp_admin:spectateStop')
end

RegisterNetEvent('mp_admin:spectateEnd', restoreSelf)

RegisterNetEvent('mp_admin:spectate', function(data)
    if type(data) ~= 'table' then
        return
    end
    local ped = PlayerPedId()
    local saved = spectate and spectate.saved
    if not saved then
        local coords = GetEntityCoords(ped)
        saved = { x = coords.x, y = coords.y, z = coords.z, heading = GetEntityHeading(ped) }
    end
    spectate = { target = data.target, saved = saved }
    SetEntityVisible(ped, false, false)
    SetEntityCollision(ped, false, false)
    SetEntityInvincible(ped, true)
    FreezeEntityPosition(ped, true)
    SetEntityCoords(ped, data.x, data.y, data.z - 20.0, false, false, false, false)

    CreateThread(function()
        local deadline = GetGameTimer() + 8000
        local targetPed = 0
        while spectate and spectate.target == data.target and GetGameTimer() < deadline do
            local player = GetPlayerFromServerId(data.target)
            if player ~= -1 then
                targetPed = GetPlayerPed(player)
                if targetPed ~= 0 and DoesEntityExist(targetPed) then
                    break
                end
            end
            Wait(100)
        end
        if not spectate or spectate.target ~= data.target then
            return
        end
        if targetPed == 0 or not DoesEntityExist(targetPed) then
            MP.notify('Target could not be loaded for spectating.', 'error')
            stopSpectate()
            return
        end
        NetworkSetInSpectatorMode(true, targetPed)
        MP.notify('Spectating. BACKSPACE to exit, UP and DOWN arrows to change player.', 'info', 7000)
        while spectate and spectate.target == data.target do
            local player = GetPlayerFromServerId(data.target)
            if player == -1 then
                stopSpectate()
                return
            end
            local coords = GetEntityCoords(GetPlayerPed(player))
            SetEntityCoords(PlayerPedId(), coords.x, coords.y, coords.z - 20.0, false, false, false, false)
            for _ = 1, 50 do
                if not isOpen and not IsPauseMenuActive() then
                    if IsControlJustReleased(0, 177) then
                        stopSpectate()
                        return
                    elseif IsControlJustPressed(0, 187) then
                        TriggerServerEvent('mp_admin:spectateCycle', true)
                    elseif IsControlJustPressed(0, 188) then
                        TriggerServerEvent('mp_admin:spectateCycle', false)
                    end
                end
                Wait(0)
            end
        end
    end)
end)

AddEventHandler('onResourceStop', function(resource)
    if resource ~= GetCurrentResourceName() then
        return
    end
    if spectate then
        stopSpectate()
    end
    if isOpen then
        ui:Close('admin')
    end
    if AdminClient.releaseTools then
        AdminClient.releaseTools()
    end
end)

local noclip = false
local godmode = false

local function matchActive()
    return GetResourceState('mp_ranked') == 'started' and exports.mp_ranked:InMatch() == true
end

AdminClient.matchActive = matchActive
function AdminClient.releaseTools()
    if not noclip and not godmode then
        return
    end
    local ped = PlayerPedId()
    if noclip then
        FreezeEntityPosition(ped, false)
        SetEntityCollision(ped, true, true)
        SetEntityVisible(ped, true, false)
    end
    SetEntityInvincible(ped, false)
    noclip, godmode = false, false
end
function AdminClient.isHeld()
    return frozen or noclip or spectate ~= nil
end

RegisterNetEvent('mp_admin:godmode', function(enabled)
    local value = enabled == true
    if value == godmode then
        return
    end
    godmode = value
    AdminClient.alert('godmode', value and 'God Mode enabled')
    if not value then
        if not noclip then
            SetEntityInvincible(PlayerPedId(), false)
        end
        return
    end
    CreateThread(function()
        while godmode do
            if not noclip then
                SetEntityInvincible(PlayerPedId(), not matchActive())
            end
            Wait(500)
        end
    end)
end)

RegisterNetEvent('mp_admin:position', function(format)
    local ped = PlayerPedId()
    local c, h = GetEntityCoords(ped), GetEntityHeading(ped)
    local text
    if format == 'vec2' then
        text = ('vec2(%.2f, %.2f)'):format(c.x, c.y)
    elseif format == 'vec3' then
        text = ('vec3(%.2f, %.2f, %.2f)'):format(c.x, c.y, c.z)
    elseif format == 'vec4' then
        text = ('vec4(%.2f, %.2f, %.2f, %.2f)'):format(c.x, c.y, c.z, h)
    elseif format == 'heading' then
        text = ('%.2f'):format(h)
    else
        return
    end
    if GetResourceState('mp_chat') == 'started' then
        exports.mp_chat:CopyResult(text)
    else
        MP.notify(text, 'info')
    end
end)

local function noclipLoop()
    CreateThread(function()
        local ped = PlayerPedId()
        SetEntityVisible(ped, false, false)
        SetEntityCollision(ped, false, false)
        SetEntityInvincible(ped, true)
        FreezeEntityPosition(ped, true)
        while noclip do
            ped = PlayerPedId()
            local pos = GetEntityCoords(ped)
            local rot = GetGameplayCamRot(2)
            local pitch, yaw = math.rad(rot.x), math.rad(rot.z)
            local forward = vector3(
                -math.sin(yaw) * math.abs(math.cos(pitch)),
                math.cos(yaw) * math.abs(math.cos(pitch)),
                math.sin(pitch)
            )
            local right = vector3(math.cos(yaw), math.sin(yaw), 0.0)
            local speed = IsControlPressed(0, 21) and 2.2 or (IsControlPressed(0, 19) and 0.12 or 0.6)
            local move = vector3(0.0, 0.0, 0.0)
            if IsControlPressed(0, 32) then
                move = move + forward
            end
            if IsControlPressed(0, 33) then
                move = move - forward
            end
            if IsControlPressed(0, 34) then
                move = move - right
            end
            if IsControlPressed(0, 35) then
                move = move + right
            end
            if IsControlPressed(0, 22) then
                move = move + vector3(0.0, 0.0, 1.0)
            end
            if IsControlPressed(0, 36) then
                move = move - vector3(0.0, 0.0, 1.0)
            end
            local next = pos + move * speed
            SetEntityCoordsNoOffset(ped, next.x, next.y, next.z, true, true, true)
            SetEntityHeading(ped, rot.z)
            DisableControlAction(0, 24, true)
            DisableControlAction(0, 25, true)
            MP.drawText2D('NOCLIP  ·  W A S D  ·  SPACE / CTRL  ·  SHIFT fast  ·  ALT slow', 0.5, 0.94, 0.32)
            Wait(0)
        end
        ped = PlayerPedId()
        FreezeEntityPosition(ped, frozen)
        SetEntityCollision(ped, true, true)
        SetEntityVisible(ped, true, false)
        SetEntityInvincible(ped, false)
    end)
end

RegisterNetEvent('mp_admin:noclip', function(enabled)
    local value = enabled == true
    if value == noclip then
        return
    end
    noclip = value
    AdminClient.alert('noclip', value and 'NoClip enabled')
    if noclip then
        noclipLoop()
    end
end)

RegisterNetEvent('mp_admin:waypoint', function()
    local blip = GetFirstBlipInfoId(8)
    if not DoesBlipExist(blip) then
        MP.notify('Set a waypoint on the map first.', 'error')
        return
    end
    local target = GetBlipInfoIdCoord(blip)
    AdminClient.teleport(target.x, target.y)
end)

local stormToken = 0
local STORM_DELAY = 3000

RegisterNetEvent('mp_admin:storm', function(data)
    stormToken = stormToken + 1
    local id = stormToken
    if type(data) ~= 'table' or type(data.seconds) ~= 'number' then
        ui:Close('storm')
        return
    end
    local seconds = data.seconds
    if isOpen then
        close()
        Wait(STORM_DELAY)
        if stormToken ~= id then
            return
        end
        seconds = math.max(1, seconds - STORM_DELAY // 1000)
    end
    ui:Open('storm', { seconds = seconds, action = data.action }, { focus = false })
    SetTimeout((data.seconds + 90) * 1000, function()
        if stormToken == id then
            ui:Close('storm')
        end
    end)
end)

exports('SetReportCount', function(count)
    if math.type(count) ~= 'integer' and type(count) ~= 'number' then
        return
    end
    ui:Send('admin', 'reportCount', { count = math.floor(count) })
end)
