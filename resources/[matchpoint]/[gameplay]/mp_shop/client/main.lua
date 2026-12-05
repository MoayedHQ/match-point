local cfg = MPConfig.Shop
local ui = MPUI

local isOpen = false
local opening = false

local function started(name)
    return GetResourceState(name) == 'started'
end

local function blocked()
    if IsPauseMenuActive() or IsEntityDead(PlayerPedId()) then
        return true
    end
    if started('mp_ranked') and exports.mp_ranked:InMatch() == true then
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

local function close()
    if not isOpen then
        return
    end
    isOpen = false
    ui:Close('shop')
end

local function open()
    if isOpen or opening or blocked() or ui:HasFocus() then
        return
    end
    opening = true
    local ok, view = MP.callback.await('mp_shop:open')
    opening = false
    if blocked() or ui:HasFocus() then
        return
    end
    if not ok then
        MP.notify('The shop is still loading. Try again in a moment.', 'error')
        return
    end
    isOpen = true
    ui:Open('shop', view, { focus = true, cursor = true })
end

local handlers = {}

function handlers.buy(data)
    return { MP.callback.await('mp_shop:buy', { key = data.key }) }
end
function handlers.equip(data)
    return { MP.callback.await('mp_shop:equip', { key = data.key, on = data.on == true }) }
end

function handlers.close()
    close()
    return { true }
end

handlers.escape = handlers.close

local function registerApp()
    ui:Register('shop', function(action, data)
        local handler = handlers[action]
        if not handler then
            return { false, 'unknown_action' }
        end
        return handler(type(data) == 'table' and data or {})
    end)
end

registerApp()

AddEventHandler('mp_ranked:matchStarted', close)

RegisterNetEvent('mp_shop:balance', function(wallet)
    if isOpen and type(wallet) == 'table' then
        ui:Send('shop', 'balance', wallet)
    end
end)

exports('Open', function()
    CreateThread(open)
end)
exports('IsOpen', function()
    return isOpen
end)

RegisterCommand('shop', function()
    CreateThread(open)
end, false)
RegisterCommand('+mp_shop', function()
    if isOpen then
        close()
    else
        CreateThread(open)
    end
end, false)
RegisterCommand('-mp_shop', function() end, false)
RegisterKeyMapping('+mp_shop', 'Open coin shop', 'keyboard', cfg.Key)

AddEventHandler('onResourceStop', function(resource)
    if resource == GetCurrentResourceName() and isOpen then
        ui:Close('shop')
    end
end)
