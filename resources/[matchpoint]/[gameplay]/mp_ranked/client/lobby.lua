local cfg = MPConfig.Ranked
local ui = MPUI
local function started(name)
    return GetResourceState(name) == 'started'
end

local pendingInvite = nil

local function blocked()
    if Ranked.inMatch or IsPauseMenuActive() or IsEntityDead(PlayerPedId()) then
        return true
    end
    if started('mp_jail') and exports.mp_jail:IsInJailScene() == true then
        return true
    end
    if started('mp_appearance') and exports.mp_appearance:IsEditorOpen() == true then
        return true
    end
    return false
end

local function closeLobby()
    if not Ranked.lobbyOpen then
        return
    end
    Ranked.lobbyOpen = false
    ui:Close('lobby')
    FreezeEntityPosition(PlayerPedId(), false)
end

local function openLobby()
    if Ranked.lobbyOpen or blocked() or ui:HasFocus() then
        return
    end
    local ok, view = MP.callback.await('mp_ranked:open')
    if not ok or blocked() then
        return
    end
    Ranked.lobbyOpen = true
    FreezeEntityPosition(PlayerPedId(), true)
    ui:Open('lobby', view, { focus = true, cursor = true })
end

local handlers = {}

local function forward(name, data)
    return { MP.callback.await(name, data) }
end

function handlers.queue(data)
    return forward('mp_ranked:queue', { mode = data.mode })
end

function handlers.cancel()
    return forward('mp_ranked:cancel')
end

function handlers.friendAdd(data)
    return forward('mp_ranked:friendAdd', { text = data.text })
end

function handlers.friendRespond(data)
    return forward('mp_ranked:friendRespond', { id = data.id, accept = data.accept == true })
end

function handlers.friendRemove(data)
    return forward('mp_ranked:friendRemove', { id = data.id })
end

function handlers.invite(data)
    return forward('mp_ranked:invite', { id = data.id })
end

function handlers.profile(data)
    local id = math.tointeger(tonumber(data.id))
    return forward('mp_ranked:profile', { id = id })
end

function handlers.vote(data)
    return forward('mp_ranked:vote', { key = tostring(data.key or '') })
end

function handlers.leaveParty()
    return forward('mp_ranked:leaveParty')
end

function handlers.inviteRespond(data)
    pendingInvite = nil
    return forward('mp_ranked:inviteRespond', { accept = data.accept == true })
end

function handlers.close()
    if not Ranked.inMatch then
        closeLobby()
    end
    return { true }
end

handlers.escape = handlers.close

local function registerApp()
    ui:Register('lobby', function(action, data)
        local handler = handlers[action]
        if not handler then
            return { false, 'unknown_action' }
        end
        return handler(type(data) == 'table' and data or {})
    end)
end

registerApp()

ui:Register('match', function()
    return { true }
end)

RegisterNetEvent('mp_ranked:state', function(view)
    if type(view) == 'table' and Ranked.lobbyOpen then
        ui:Send('lobby', 'state', view)
    end
end)

RegisterNetEvent('mp_ranked:friends', function(list)
    if type(list) == 'table' and Ranked.lobbyOpen then
        ui:Send('lobby', 'friends', list)
    end
end)

RegisterNetEvent('mp_ranked:invite', function(data)
    if type(data) ~= 'table' then
        return
    end
    pendingInvite = data
    MP.notify(
        ('%s invited you to a party. Press %s to respond.'):format(tostring(data.name), cfg.MenuKey),
        'info',
        6000
    )
    if Ranked.lobbyOpen then
        ui:Send('lobby', 'invite', data)
    end
end)

RegisterCommand('+mp_lobby', function()
    if Ranked.lobbyOpen then
        if not Ranked.inMatch then
            closeLobby()
        end
    else
        CreateThread(openLobby)
    end
end, false)

RegisterCommand('-mp_lobby', function() end, false)

RegisterKeyMapping('+mp_lobby', 'Open fight lobby', 'keyboard', cfg.MenuKey)

Ranked.closeLobby = closeLobby
Ranked.openLobby = openLobby
