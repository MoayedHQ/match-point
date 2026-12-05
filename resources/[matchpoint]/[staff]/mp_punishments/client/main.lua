local ui = MPUI

local DISMISS_KEY = 22
local active = nil

local function clear(id)
    if id and active ~= id then
        return
    end
    active = nil
    ui:Close('sanction')
end

RegisterNetEvent('mp_punishments:clear', clear)

RegisterNetEvent('mp_punishments:warning', function(data)
    if type(data) ~= 'table' or not data.id then
        return
    end
    local id = data.id
    local limit = (tonumber(data.seconds) or 10) * 10
    active = id
    ui:Open('sanction', data, { focus = false })
    CreateThread(function()
        local held = 0
        while active == id do
            Wait(100)
            if IsControlPressed(0, DISMISS_KEY) or IsDisabledControlPressed(0, DISMISS_KEY) then
                held = held + 1
                if held >= limit then
                    if active ~= id then
                        return
                    end
                    clear(id)
                    TriggerServerEvent('mp_punishments:acknowledge', id)
                    return
                elseif held % 10 == 0 then
                    ui:Send('sanction', 'pulse', { left = (limit - held) // 10 })
                end
            else
                if held > 10 then
                    ui:Send('sanction', 'reset', {})
                end
                held = 0
            end
        end
    end)
end)

CreateThread(function()
    local moved = 0
    while moved < 20 do
        Wait(250)
        local ped = PlayerPedId()
        if ped ~= 0 and IsPedOnFoot(ped) and not IsPedStill(ped) and GetEntitySpeed(ped) > 0.5 then
            moved = moved + 1
        end
    end
    TriggerServerEvent('mp_punishments:walking')
end)
