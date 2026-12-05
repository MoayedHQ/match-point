local ui = MPUI
local NOTIFY_TYPES = { info = true, success = true, error = true, warning = true }
local focusedBy = {}

local function notify(data)
    if type(data) ~= 'table' or type(data.message) ~= 'string' then
        return
    end
    ui:Send('notify', 'push', {
        message = data.message:sub(1, 300),
        type = NOTIFY_TYPES[data.type] and data.type or 'info',
        duration = math.min(math.max(tonumber(data.duration) or 4500, 1000), 15000),
    })
end

exports('Notify', notify)
RegisterNetEvent('mp_notify:notify', notify)

exports('ReportFocus', function(hasFocus)
    local resource = GetInvokingResource()
    if not resource then
        return
    end
    focusedBy[resource] = hasFocus == true or nil
end)

exports('HasFocus', function()
    return next(focusedBy) ~= nil
end)

AddEventHandler('onClientResourceStop', function(resource)
    focusedBy[resource] = nil
end)
