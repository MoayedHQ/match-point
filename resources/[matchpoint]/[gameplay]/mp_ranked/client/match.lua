local cfg = MPConfig.Ranked
local ui = MPUI
local setFrozen = Ranked.setFrozen
local closeLobby = Ranked.closeLobby
local openLobby = Ranked.openLobby
local stopSpectate = Ranked.stopSpectate
local updateSpectate = Ranked.updateSpectate

RegisterNetEvent('mp_ranked:found', function(data)
    if type(data) ~= 'table' then
        return
    end
    Ranked.inMatch = true
    TriggerEvent('mp_ranked:matchStarted')
    if not Ranked.lobbyOpen then
        Ranked.lobbyOpen = true
        FreezeEntityPosition(PlayerPedId(), true)
        ui:Open('lobby', { found = data }, { focus = true, cursor = true })
    end
    ui:Send('lobby', 'found', data)
end)

RegisterNetEvent('mp_ranked:votes', function(data)
    if type(data) == 'table' then
        ui:Send('lobby', 'votes', data)
    end
end)

RegisterNetEvent('mp_ranked:mapChosen', function(data)
    if type(data) == 'table' then
        ui:Send('lobby', 'mapChosen', data)
    end
end)

RegisterNetEvent('mp_ranked:cancelled', function()
    stopSpectate()
    Ranked.inMatch = false
    setFrozen(false)
    Ranked.phase = nil
    if Ranked.matchUi then
        Ranked.matchUi = false
        ui:Close('match')
        FreezeEntityPosition(PlayerPedId(), false)
    end
    ui:Send('lobby', 'cancelled', {})
    MP.notify('The match was cancelled.', 'warning', 5000)
end)

RegisterNetEvent('mp_ranked:match', function(view)
    if type(view) ~= 'table' then
        return
    end
    Ranked.inMatch = true
    Ranked.phase = view.phase
    if view.phase ~= 'finished' and view.phase ~= 'lobby' and not Ranked.matchUi then
        Ranked.matchUi = true
        TriggerEvent('mp_ranked:matchStarted')
        if Ranked.lobbyOpen then
            closeLobby()
        end
        ui:Open('match', view, { focus = false })
    end
    setFrozen(view.phase == 'prep' or view.phase == 'paused')
    if view.phase == 'prep' then
        stopSpectate()
    elseif type(view.spectate) == 'table' then
        updateSpectate(view.spectate)
    end
    ui:Send('match', 'sync', view)
end)

RegisterNetEvent('mp_ranked:kill', function(data)
    if type(data) == 'table' and Ranked.matchUi then
        ui:Send('match', 'kill', data)
    end
end)

RegisterNetEvent('mp_ranked:result', function(data)
    if type(data) ~= 'table' then
        return
    end
    stopSpectate()
    ui:Send('match', 'result', data)
    SetTimeout((cfg.ResultSeconds + 3) * 1000, function()
        Ranked.inMatch = false
        Ranked.matchUi = false
        setFrozen(false)
        ui:Close('match')
        FreezeEntityPosition(PlayerPedId(), false)
        openLobby()
        if Ranked.lobbyOpen then
            ui:Send('lobby', 'result', data)
        end
    end)
end)
