local cfg = MPConfig.Chat
local ui = MPUI

local COMMANDS_TTL = 60000
local SEND_ERRORS = {
    rate_limited = 'You are sending messages too fast.',
    timeout = 'Message was not delivered. Try again.',
}

local isOpen = false
local hidden = false
local commandsAt = nil
local session = 0

local function close()
    if not isOpen then
        return
    end
    isOpen = false
    ui:Close('chat')
end

local function loadCommands()
    local now = GetGameTimer()
    if commandsAt and now - commandsAt < COMMANDS_TTL then
        return
    end
    commandsAt = now
    MP.callback.async('mp_chat:session', function(ok, data)
        if ok and type(data) == 'table' then
            data.self = GetPlayerServerId(PlayerId())
            ui:Send('chat', 'session', data)
        else
            commandsAt = nil
        end
    end)
end

local function remaining(seconds)
    seconds = math.max(1, math.floor(tonumber(seconds) or 0))
    if seconds >= 3600 then
        return ('%dh %dm'):format(seconds // 3600, (seconds % 3600) // 60)
    end
    if seconds >= 60 then
        return ('%dm'):format(math.ceil(seconds / 60))
    end
    return ('%ds'):format(seconds)
end

local function watch(id)
    CreateThread(function()
        while isOpen and session == id do
            Wait(250)
            if isOpen and session == id and IsPauseMenuActive() then
                close()
            end
        end
    end)
end

local function open()
    if isOpen or ui:HasFocus() or IsPauseMenuActive() then
        return
    end
    isOpen = true
    session = session + 1
    ui:Open('chat', {}, { focus = true, cursor = true })
    loadCommands()
    watch(session)
end

local handlers = {}

function handlers.send(data)
    close()
    local text = type(data.text) == 'string' and data.text:match('^%s*(.-)%s*$') or ''
    if text == '' or #text > cfg.MaxLength * 4 then
        return { false, 'empty' }
    end
    if text:sub(1, 1) == '/' then
        CreateThread(function()
            ExecuteCommand(text:sub(2))
        end)
        return { true }
    end
    MP.callback.async('mp_chat:send', function(ok, reason, seconds)
        if ok or reason == 'empty' then
            return
        end
        if reason == 'muted' then
            MP.notify(('You are muted. %s left.'):format(remaining(seconds)), 'error')
            return
        end
        MP.notify(SEND_ERRORS[reason] or 'Message could not be sent.', 'error')
    end, { text = text })
    return { true }
end

local function forward(name, data)
    return { MP.callback.await(name, data) }
end

function handlers.moderate(data)
    return forward('mp_chat:moderate', {
        id = math.tointeger(tonumber(data.id)),
        action = data.action,
        reason = type(data.reason) == 'string' and data.reason or nil,
        duration = type(data.duration) == 'string' and data.duration or nil,
    })
end

function handlers.block(data)
    return forward('mp_chat:block', { id = math.tointeger(tonumber(data.id)) })
end

function handlers.unblock(data)
    return forward('mp_chat:unblock', { id = math.tointeger(tonumber(data.id)) })
end

function handlers.close()
    close()
    return { true }
end

handlers.escape = handlers.close

local function registerApp()
    ui:Register('chat', function(action, data)
        local handler = handlers[action]
        if not handler then
            return { false, 'unknown_action' }
        end
        return handler(type(data) == 'table' and data or {})
    end)
end

registerApp()

RegisterNetEvent('mp_chat:message', function(message)
    if type(message) == 'table' then
        ui:Send('chat', 'message', message)
    end
end)

RegisterNetEvent('mp_chat:remove', function(ids)
    if type(ids) == 'table' then
        ui:Send('chat', 'remove', ids)
    end
end)

exports('CopyResult', function(text)
    ui:Send('chat', 'copy', { text = text })
end)

RegisterCommand('clear', function()
    ui:Send('chat', 'clear', {})
end, false)

RegisterCommand('+mp_chat', open, false)
RegisterCommand('-mp_chat', function() end, false)
RegisterKeyMapping('+mp_chat', 'Open chat', 'keyboard', cfg.Key)

CreateThread(function()
    while true do
        Wait(400)
        local hide = not isOpen and ui:HasFocus()
        if hide ~= hidden then
            hidden = hide
            ui:Send('chat', 'hidden', { value = hide })
        end
    end
end)
