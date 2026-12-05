local Callback = {}
local pending = {}
local sequence = 0

Callback.timeout = 15000

RegisterNetEvent('__lcbr:' .. MP.resource, function(reqId, ...)
    local p = pending[reqId]
    if not p then
        return
    end
    pending[reqId] = nil
    p:resolve(table.pack(...))
end)

function Callback.await(name, ...)
    sequence = sequence % 2147483646 + 1
    local id = sequence
    local p = promise.new()
    pending[id] = p
    TriggerServerEvent('__lcb:' .. name, id, MP.resource, ...)
    SetTimeout(Callback.timeout, function()
        if pending[id] then
            pending[id] = nil
            p:resolve(table.pack(false, 'timeout'))
        end
    end)
    local result = Citizen.Await(p)
    return table.unpack(result, 1, result.n)
end

function Callback.async(name, cb, ...)
    local args = table.pack(...)
    CreateThread(function()
        cb(Callback.await(name, table.unpack(args, 1, args.n)))
    end)
end

MP.callback = Callback

function MP.notify(message, kind, duration)
    if GetResourceState('mp_notify') ~= 'started' then
        print(('[%s] %s'):format(kind or 'info', message))
        return
    end
    exports.mp_notify:Notify({ message = message, type = kind or 'info', duration = duration })
end

function MP.loadModel(model, timeoutMs)
    local hash = type(model) == 'string' and GetHashKey(model) or model
    if not IsModelInCdimage(hash) or not IsModelValid(hash) then
        return false
    end
    RequestModel(hash)
    local deadline = GetGameTimer() + (timeoutMs or 10000)
    while not HasModelLoaded(hash) do
        if GetGameTimer() > deadline then
            return false
        end
        Wait(0)
    end
    return hash
end

function MP.drawText2D(text, x, y, scale, r, g, b, a)
    SetTextFont(4)
    SetTextScale(0.0, scale or 0.4)
    SetTextColour(r or 255, g or 255, b or 255, a or 255)
    SetTextOutline()
    SetTextCentre(true)
    BeginTextCommandDisplayText('STRING')
    AddTextComponentSubstringPlayerName(text)
    EndTextCommandDisplayText(x, y)
end
