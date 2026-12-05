RegisterNetEvent('mp_shop:seat', function(netId)
    if type(netId) ~= 'number' then
        return
    end
    local deadline = GetGameTimer() + 4000
    while not NetworkDoesEntityExistWithNetworkId(netId) do
        if GetGameTimer() > deadline then
            return
        end
        Wait(50)
    end
    local vehicle = NetworkGetEntityFromNetworkId(netId)
    if vehicle == 0 or not DoesEntityExist(vehicle) then
        return
    end
    SetVehicleOnGroundProperly(vehicle)
    SetPedIntoVehicle(PlayerPedId(), vehicle, -1)
    SetVehicleEngineOn(vehicle, true, true, false)
end)
