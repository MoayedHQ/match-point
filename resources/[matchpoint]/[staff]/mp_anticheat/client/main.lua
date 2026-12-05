local beatEvery, scanEvery = 10000, 4000
local lastBlipReport = 0
local nuiBeat = nil
local frozenReported = false
local devtoolsReported = false

local function flag(kind, data)
    TriggerServerEvent('mp_anticheat:flag', kind, data or {})
end

RegisterNetEvent('mp_anticheat:clearInvincible', function()
    SetEntityInvincible(PlayerPedId(), false)
    SetPlayerInvincible(PlayerId(), false)
end)

RegisterNetEvent('mp_anticheat:config', function(data)
    if type(data) ~= 'table' then
        return
    end
    beatEvery = math.max(5000, math.floor((tonumber(data.beat) or 10) * 1000))
    scanEvery = math.max(2000, math.floor((tonumber(data.scan) or 4) * 1000))
end)

RegisterNUICallback('devtools', function(data, cb)
    if not devtoolsReported then
        devtoolsReported = true
        flag(
            'devtools',
            { method = type(data) == 'table' and tostring(data.method or 'unknown'):sub(1, 24) or 'unknown' }
        )
    end
    cb({ ok = true })
end)

RegisterNUICallback('beat', function(_, cb)
    nuiBeat = GetGameTimer()
    frozenReported = false
    cb({ ok = true })
end)

CreateThread(function()
    while true do
        TriggerServerEvent('mp_anticheat:beat')
        Wait(beatEvery)
    end
end)

CreateThread(function()
    while true do
        Wait(scanEvery)
        local me = PlayerId()
        local count = 0
        for _, player in ipairs(GetActivePlayers()) do
            if player ~= me then
                local blip = GetBlipFromEntity(GetPlayerPed(player))
                if blip ~= 0 and DoesBlipExist(blip) then
                    count = count + 1
                end
            end
        end
        local now = GetGameTimer()
        if count > 0 and now - lastBlipReport > 60000 then
            lastBlipReport = now
            flag('blips', { count = count })
        end
        if nuiBeat and not frozenReported and now - nuiBeat > 30000 then
            frozenReported = true
            flag('nui_frozen', {})
        end
    end
end)
