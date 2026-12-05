local cfg = MPConfig.Radio
local ui = MPUI

local MIN = math.floor(cfg.MinFrequency * 10 + 0.5)
local MAX = math.floor(cfg.MaxFrequency * 10 + 0.5)
local KVP_VOLUME = 'mp_radio:volume'
local KVP_LAST = 'mp_radio:last'

local REASONS = {
    frequency_blocked = 'This frequency is blocked.',
    frequency_restricted = 'This frequency is restricted.',
    radio_unavailable = 'The radio is unavailable right now.',
    rate_limited = 'Slow down.',
    no_radio = 'You need a radio in your backpack.',
}

local isOpen = false
local frequency = 0
local label = nil
local restricted = false
local members = {}
local talking = false
local volume = cfg.DefaultVolume
local last = MIN

local function voice()
    return GetResourceState('pma-voice') == 'started'
end

local function memberList()
    local list = {}
    for src, member in pairs(members) do
        list[#list + 1] = { src = src, name = member.name, talking = member.talking }
    end
    table.sort(list, function(a, b)
        return a.name:lower() < b.name:lower()
    end)
    return list
end

local function state()
    return {
        frequency = frequency,
        label = label,
        restricted = restricted,
        members = memberList(),
        talking = talking,
        volume = volume,
        last = last,
        min = MIN,
        max = MAX,
        talkKey = cfg.TalkKeyLabel,
    }
end

local function push()
    ui:Send('radio', 'state', state())
end

local function reset()
    frequency = 0
    label = nil
    restricted = false
    members = {}
    talking = false
end

local HOLD_DICT = 'cellphone@'
local HOLD_ANIM = 'cellphone_text_read_base'
local HOLD_MODEL = `prop_cs_hand_radio`
local holdProp = nil

local function stopHold()
    local ped = PlayerPedId()
    if IsEntityPlayingAnim(ped, HOLD_DICT, HOLD_ANIM, 3) then
        StopAnimTask(ped, HOLD_DICT, HOLD_ANIM, 2.0)
    end
    if holdProp then
        if DoesEntityExist(holdProp) then
            DeleteEntity(holdProp)
        end
        holdProp = nil
    end
end

local function loaded(request, has, name)
    request(name)
    local deadline = GetGameTimer() + 2000
    while not has(name) do
        if GetGameTimer() > deadline then
            return false
        end
        Wait(0)
    end
    return true
end

local function startHold()
    CreateThread(function()
        if not loaded(RequestAnimDict, HasAnimDictLoaded, HOLD_DICT) then
            return
        end
        if not loaded(RequestModel, HasModelLoaded, HOLD_MODEL) then
            RemoveAnimDict(HOLD_DICT)
            return
        end
        local ped = PlayerPedId()
        if isOpen and not holdProp and not IsEntityDead(ped) then
            local coords = GetEntityCoords(ped)
            holdProp = CreateObject(HOLD_MODEL, coords.x, coords.y, coords.z, true, true, false)
            SetEntityCollision(holdProp, false, false)
            AttachEntityToEntity(
                holdProp,
                ped,
                GetPedBoneIndex(ped, 57005),
                0.14,
                0.01,
                -0.02,
                110.0,
                120.0,
                -15.0,
                true,
                false,
                false,
                false,
                2,
                true
            )
            TaskPlayAnim(ped, HOLD_DICT, HOLD_ANIM, 4.0, -4.0, -1, 50, 0.0, false, false, false)
        end
        RemoveAnimDict(HOLD_DICT)
        SetModelAsNoLongerNeeded(HOLD_MODEL)
        while isOpen and holdProp do
            if IsEntityDead(PlayerPedId()) then
                break
            end
            Wait(500)
        end
        stopHold()
    end)
end

local function close()
    if not isOpen then
        return
    end
    isOpen = false
    ui:Close('radio')
    stopHold()
end

local function open()
    if not cfg.Enabled or isOpen or ui:HasFocus() or IsPauseMenuActive() then
        return
    end
    isOpen = true
    ui:Open('radio', state(), { focus = true, cursor = true })
    startHold()
end

local handlers = {}

function handlers.join(data)
    local wanted = math.tointeger(tonumber(data.frequency))
    if not wanted or wanted < MIN or wanted > MAX then
        return { false, 'Enter a frequency between ' .. cfg.MinFrequency .. ' and ' .. cfg.MaxFrequency .. '.' }
    end
    local ok, result = MP.callback.await('mp_radio:join', { frequency = wanted })
    if not ok then
        return { false, REASONS[result] or 'Could not join this frequency.' }
    end
    frequency = result.frequency
    label = result.label
    restricted = result.restricted == true
    members = {}
    for _, member in ipairs(result.members or {}) do
        members[member.src] = { name = member.name, talking = false }
    end
    last = frequency
    SetResourceKvpInt(KVP_LAST, last)
    push()
    return { true }
end

function handlers.leave()
    MP.callback.await('mp_radio:leave')
    reset()
    push()
    return { true }
end

function handlers.volume(data)
    local value = math.tointeger(tonumber(data.value))
    if not value or value < 0 or value > 100 then
        return { false, 'invalid_volume' }
    end
    volume = value
    SetResourceKvpInt(KVP_VOLUME, volume)
    if voice() then
        exports['pma-voice']:setRadioVolume(volume)
    end
    return { true }
end

function handlers.close()
    close()
    return { true }
end

handlers.escape = handlers.close

ui:Register('radio', function(action, data)
    local handler = handlers[action]
    if not handler then
        return { false, 'unknown_action' }
    end
    return handler(type(data) == 'table' and data or {})
end)

RegisterCommand('mp_radio', function()
    if isOpen then
        close()
        return
    end
    if cfg.RequireItem and MP.callback.await('mp_radio:has') ~= true then
        MP.notify(REASONS.no_radio, 'error')
        return
    end
    open()
end, false)

RegisterNetEvent('mp_radio:open', function()
    if GetResourceState('mp_inventory') == 'started' then
        exports.mp_inventory:Close()
    end
    Wait(200)
    open()
end)

RegisterKeyMapping('mp_radio', 'Open the radio', 'keyboard', cfg.Key)

RegisterNetEvent('pma-voice:addPlayerToRadio', function(src, name)
    if frequency == 0 or type(src) ~= 'number' then
        return
    end
    members[src] = { name = type(name) == 'string' and name or ('Player ' .. src), talking = false }
    push()
end)

RegisterNetEvent('pma-voice:removePlayerFromRadio', function(src)
    if frequency == 0 then
        return
    end
    if src == GetPlayerServerId(PlayerId()) then
        reset()
    else
        members[src] = nil
    end
    push()
end)

RegisterNetEvent('pma-voice:setTalkingOnRadio', function(src, enabled)
    local member = members[src]
    if not member then
        return
    end
    member.talking = enabled == true
    push()
end)

AddEventHandler('pma-voice:radioActive', function(active)
    talking = active == true and frequency ~= 0
    local own = members[GetPlayerServerId(PlayerId())]
    if own then
        own.talking = talking
    end
    push()
end)

RegisterNetEvent('mp_radio:removed', function(reason)
    reset()
    push()
    MP.notify(REASONS[reason] or 'You were removed from the frequency.', 'warning')
end)

CreateThread(function()
    local savedVolume = GetResourceKvpInt(KVP_VOLUME)
    if savedVolume > 0 and savedVolume <= 100 then
        volume = savedVolume
    end
    local savedLast = GetResourceKvpInt(KVP_LAST)
    if savedLast >= MIN and savedLast <= MAX then
        last = savedLast
    end
    while not voice() do
        Wait(1000)
    end
    Wait(2000)
    exports['pma-voice']:setRadioVolume(volume)
    push()
end)

AddEventHandler('onResourceStop', function(resource)
    if resource ~= GetCurrentResourceName() then
        return
    end
    stopHold()
    if isOpen then
        ui:Close('radio')
    end
end)
