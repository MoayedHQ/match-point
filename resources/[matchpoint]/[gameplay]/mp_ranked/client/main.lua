local ui = MPUI
local openLobby = Ranked.openLobby
local stopSpectate = Ranked.stopSpectate
local clearPodiums = Ranked.clearPodiums

exports('InMatch', function()
    return Ranked.inMatch
end)

exports('OpenLobby', function()
    CreateThread(openLobby)
end)

exports('IsLobbyOpen', function()
    return Ranked.lobbyOpen
end)

AddEventHandler('onResourceStop', function(resource)
    if resource ~= GetCurrentResourceName() then
        return
    end
    clearPodiums()
    stopSpectate()
    if Ranked.lobbyOpen then
        ui:Close('lobby')
    end
    ui:Close('match')
    FreezeEntityPosition(PlayerPedId(), false)
end)
