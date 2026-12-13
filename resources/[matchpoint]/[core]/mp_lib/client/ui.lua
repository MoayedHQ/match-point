local UI = {}
local handlers = {}
local focused = {}
local opened = {}
local nuiReady = false
local queue = {}
local reported = false
local APP_PATTERN = '^[%w_]+$'
local COORDINATOR = 'mp_notify'

local function coordinator()
    return GetResourceState(COORDINATOR) == 'started'
end

local function send(message)
    if not nuiReady then
        queue[#queue + 1] = message
        return
    end
    SendNUIMessage(message)
end

local function updateFocus()
    local hasFocus, cursor, keepInput = false, false, false
    for _, opts in pairs(focused) do
        hasFocus = true
        if opts.cursor then
            cursor = true
        end
        if opts.keepInput then
            keepInput = true
        end
    end
    SetNuiFocus(hasFocus, cursor)
    SetNuiFocusKeepInput(hasFocus and keepInput)
    if hasFocus ~= reported and coordinator() then
        reported = hasFocus
        exports[COORDINATOR]:ReportFocus(hasFocus)
    end
end

local function validApp(app)
    return type(app) == 'string' and #app <= 32 and app:match(APP_PATTERN) ~= nil
end

function UI:Register(app, handler)
    if not validApp(app) or type(handler) ~= 'function' then
        return false
    end
    handlers[app] = handler
    return true
end

function UI:Open(app, payload, opts)
    if not validApp(app) then
        return false
    end
    opts = opts or {}
    opened[app] = true
    if opts.focus ~= false then
        focused[app] = { cursor = opts.cursor ~= false, keepInput = opts.keepInput == true }
    end
    send({ app = app, type = 'open', payload = payload })
    updateFocus()
    return true
end

function UI:SetFocus(app, opts)
    if not validApp(app) or not focused[app] or type(opts) ~= 'table' then
        return false
    end
    focused[app] = { cursor = opts.cursor ~= false, keepInput = opts.keepInput == true }
    updateFocus()
    return true
end

function UI:Close(app)
    if not validApp(app) then
        return false
    end
    opened[app] = nil
    focused[app] = nil
    send({ app = app, type = 'close' })
    updateFocus()
    return true
end

function UI:Send(app, action, payload)
    if not validApp(app) then
        return false
    end
    send({ app = app, type = 'data', action = action, payload = payload })
    return true
end

function UI:IsOpen(app)
    return opened[app] == true
end

function UI:HasFocus()
    if coordinator() then
        return exports[COORDINATOR]:HasFocus() == true
    end
    return next(focused) ~= nil
end

RegisterNUICallback('ready', function(_, cb)
    nuiReady = true
    for _, message in ipairs(queue) do
        SendNUIMessage(message)
    end
    queue = {}
    cb({ ok = true })
end)

RegisterNUICallback('mp', function(body, cb)
    if type(body) ~= 'table' or not validApp(body.app) or type(body.action) ~= 'string' or #body.action > 48 then
        cb({ ok = false, error = 'invalid_request' })
        return
    end
    local handler = handlers[body.app]
    if not handler then
        cb({ ok = false, error = 'no_handler' })
        return
    end
    local ok, result = pcall(handler, body.action, body.data)
    if not ok then
        print(
            ('^1[%s] %s:%s handler failed: %s^7'):format(
                GetCurrentResourceName(),
                body.app,
                body.action,
                tostring(result)
            )
        )
        cb({ ok = false, error = 'handler_error' })
        return
    end
    cb({ ok = true, result = result })
end)

AddEventHandler('onClientResourceStart', function(resource)
    if resource ~= COORDINATOR then
        return
    end
    reported = false
    if next(focused) ~= nil then
        updateFocus()
    end
end)

AddEventHandler('onResourceStop', function(resource)
    if resource ~= GetCurrentResourceName() or next(focused) == nil then
        return
    end
    focused = {}
    SetNuiFocus(false, false)
    SetNuiFocusKeepInput(false)
end)

local language = nil

local function pushLanguage(value)
    if value ~= 'en' and value ~= 'ar' then
        value = 'en'
    end
    if value == language then
        return
    end
    language = value
    send({ app = '*', type = 'language', value = value })
end

function UI:GetLanguage()
    return language or 'en'
end

AddEventHandler('mp:client:session', function(session)
    pushLanguage(type(session) == 'table' and type(session.settings) == 'table' and session.settings.language or nil)
end)

AddEventHandler('mp:client:settingChanged', function(key, value)
    if key == 'language' then
        pushLanguage(value)
    end
end)

CreateThread(function()
    if GetResourceState('mp_base') == 'started' then
        local ok, value = pcall(function()
            return exports.mp_base:GetSetting('language')
        end)
        if ok and value ~= nil then
            pushLanguage(value)
        end
    end
end)

do
    local brand = type(MPConfig) == 'table' and type(MPConfig.Brand) == 'table' and MPConfig.Brand or {}
    local enabled = brand.Enabled == true
    send({
        app = '*',
        type = 'brand',
        enabled = enabled,
        name = enabled and type(brand.Name) == 'string' and brand.Name or '',
        logo = enabled and type(brand.Logo) == 'string' and brand.Logo or '',
    })
end

MPUI = UI
