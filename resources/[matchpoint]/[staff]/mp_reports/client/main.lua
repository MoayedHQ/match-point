local cfg = MPConfig.Reports
local ui = MPUI

local isOpen = false

local function close()
    if not isOpen then
        return
    end
    isOpen = false
    ui:Close('report')
end

local function open(preset)
    if isOpen or ui:HasFocus() or IsPauseMenuActive() then
        return
    end
    local ok, setup = MP.callback.await('mp_reports:setup')
    if not ok then
        MP.notify(type(setup) == 'string' and setup or 'Reports are unavailable right now.', 'error')
        return
    end
    setup.preset = preset
    isOpen = true
    ui:Open('report', setup, { focus = true, cursor = true })
end

local handlers = {}

function handlers.submit(data)
    local target = math.tointeger(tonumber(data.target))
    local account = math.tointeger(tonumber(data.account))
    local ok, result = MP.callback.await('mp_reports:submit', {
        target = target and target > 0 and target or nil,
        account = not target and account and account > 0 and account or nil,
        targetText = type(data.targetText) == 'string' and data.targetText ~= '' and data.targetText:sub(1, 64) or nil,
        category = tostring(data.category or ''),
        message = tostring(data.message or ''),
    })
    if not ok then
        return { false, type(result) == 'string' and result or 'failed' }
    end
    close()
    MP.notify(('Report #%d sent. Staff has been notified.'):format(result.id), 'success')
    return { true, result }
end

function handlers.close()
    close()
    return { true }
end

handlers.escape = handlers.close

local function registerApp()
    ui:Register('report', function(action, data)
        local handler = handlers[action]
        if not handler then
            return { false, 'unknown_action' }
        end
        return handler(type(data) == 'table' and data or {})
    end)
end

registerApp()

RegisterCommand(cfg.Command, function(_, args)
    open(args[1])
end, false)

RegisterNetEvent('mp_reports:alert', function(text)
    if type(text) ~= 'string' then
        return
    end
    MP.notify(text, 'warning')
    PlaySoundFrontend(-1, 'CHECKPOINT_PERFECT', 'HUD_MINI_GAME_SOUNDSET', true)
end)

RegisterNetEvent('mp_reports:count', function(count)
    if GetResourceState('mp_admin') == 'started' then
        exports.mp_admin:SetReportCount(count)
    end
end)

AddEventHandler('onResourceStop', function(resource)
    if resource == GetCurrentResourceName() and isOpen then
        ui:Close('report')
    end
end)
