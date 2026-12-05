local session = nil

RegisterNetEvent('mp_base:session', function(data)
    if type(data) ~= 'table' then
        return
    end
    local first = session == nil
    session = data
    session.settings = session.settings or {}
    TriggerEvent('mp:client:session', session, first)
end)

CreateThread(function()
    while not NetworkIsSessionStarted() do
        Wait(100)
    end
    TriggerServerEvent('mp_base:clientReady')
    local attempts = 0
    while session == nil and attempts < 5 do
        Wait(15000)
        if session == nil then
            TriggerServerEvent('mp_base:clientReady')
        end
        attempts = attempts + 1
    end
end)

exports('GetSession', function()
    return session
end)
exports('IsLoaded', function()
    return session ~= nil
end)
exports('GetAccountId', function()
    return session and session.accountId or nil
end)

exports('GetSetting', function(key)
    if not session then
        return nil
    end
    return session.settings[key]
end)

exports('SetSetting', function(key, value)
    if not session then
        return false
    end
    session.settings[key] = value
    TriggerServerEvent('mp_base:setSetting', key, value)
    TriggerEvent('mp:client:settingChanged', key, value)
    return true
end)
