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

local inviteToken = 0

local function hideInvite()
    inviteToken = inviteToken + 1
    ui:Close('invite')
end

local function activeInvite()
    if pendingInvite and pendingInvite.expiresAt <= GetGameTimer() then
        pendingInvite = nil
    end
    return pendingInvite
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
    local invite = activeInvite()
    if invite and type(view) == 'table' then
        view.invite = { name = invite.name }
    end
    Ranked.lobbyOpen = true
    hideInvite()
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

function handlers.inviteId(data)
    return forward('mp_ranked:inviteId', { text = tostring(data.text or ''):sub(1, 32) })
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
    local seconds = math.max(5, math.min(tonumber(data.seconds) or cfg.InviteSeconds, 300))
    pendingInvite = { name = tostring(data.name or 'Player'), expiresAt = GetGameTimer() + seconds * 1000 }
    if Ranked.lobbyOpen then
        ui:Send('lobby', 'invite', { name = pendingInvite.name, seconds = seconds })
        return
    end
    inviteToken = inviteToken + 1
    local token = inviteToken
    ui:Open('invite', {
        name = pendingInvite.name,
        avatar = type(data.avatar) == 'string' and data.avatar or nil,
        seconds = seconds,
        accept = cfg.InviteAcceptKey or 'Y',
        decline = cfg.InviteDeclineKey or 'U',
    }, { focus = false })
    SetTimeout(seconds * 1000, function()
        if token == inviteToken then
            pendingInvite = nil
            ui:Close('invite')
        end
    end)
end)

ui:Register('invite', function()
    return { true }
end)

local answering = false

local function answerInvite(accept)
    if answering or Ranked.lobbyOpen or not activeInvite() then
        return
    end
    answering = true
    pendingInvite = nil
    hideInvite()
    CreateThread(function()
        local ok, err = MP.callback.await('mp_ranked:inviteRespond', { accept = accept })
        answering = false
        if not accept then
            MP.notify('Party invite declined', 'info', 3000)
        elseif ok then
            MP.notify('You joined the party', 'success', 3000)
            openLobby()
        else
            MP.notify(err == 'party_full' and 'Party is full' or 'Invite expired', 'error', 4000)
        end
    end)
end

RegisterCommand('mp_party_accept', function()
    answerInvite(true)
end, false)

RegisterCommand('mp_party_decline', function()
    answerInvite(false)
end, false)

RegisterKeyMapping('mp_party_accept', 'Accept party invite', 'keyboard', cfg.InviteAcceptKey or 'Y')
RegisterKeyMapping('mp_party_decline', 'Decline party invite', 'keyboard', cfg.InviteDeclineKey or 'U')


Ranked.closeLobby = closeLobby
Ranked.openLobby = openLobby
