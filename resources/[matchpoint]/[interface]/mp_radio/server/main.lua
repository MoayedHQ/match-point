local cfg = MPConfig.Radio
local base = exports.mp_base
local S = MP.schema

local MIN = math.floor(cfg.MinFrequency * 10 + 0.5)
local MAX = math.floor(cfg.MaxFrequency * 10 + 0.5)

local channels = {}
local checked = {}
local granted = {}
local ready = false

local function voice()
    return GetResourceState('pma-voice') == 'started'
end

local function validFrequency(frequency)
    return math.type(frequency) == 'integer' and frequency >= MIN and frequency <= MAX
end

local function hasRadio(src)
    if not cfg.RequireItem then
        return true
    end
    if GetResourceState('mp_inventory') ~= 'started' then
        return false
    end
    return (tonumber(exports.mp_inventory:GetItemCount(src, cfg.Item)) or 0) > 0
end

local function allowed(src, frequency)
    local channel = channels[frequency]
    if not channel then
        return true
    end
    if channel.mode == 'blocked' then
        return false, 'frequency_blocked'
    end
    local accountId = base:GetAccountId(src)
    if accountId and channel.access[accountId] then
        return true
    end
    if base:HasPermission(src, cfg.ManagePermission) then
        return true
    end
    return false, 'frequency_restricted'
end

local function guard(frequency)
    if checked[frequency] or not voice() then
        return
    end
    checked[frequency] = true
    exports['pma-voice']:addChannelCheck(frequency, function(src)
        return allowed(src, frequency) == true
    end)
end

local function frequencyOf(src)
    return math.tointeger(tonumber(Player(src).state.radioChannel) or 0) or 0
end

local function membersOf(frequency)
    local list = {}
    for _, id in ipairs(GetPlayers()) do
        local src = math.tointeger(tonumber(id))
        if src and frequencyOf(src) == frequency then
            list[#list + 1] = { src = src, name = GetPlayerName(src) or 'Unknown' }
        end
    end
    return list
end

local function enforce(frequency)
    if not voice() then
        return
    end
    for _, id in ipairs(GetPlayers()) do
        local src = math.tointeger(tonumber(id))
        if src and frequencyOf(src) == frequency then
            local ok, reason = allowed(src, frequency)
            if not ok then
                granted[src] = nil
                exports['pma-voice']:setPlayerRadio(src, 0)
                TriggerClientEvent('mp_radio:removed', src, reason)
            end
        end
    end
end

local function load()
    local rows = DB.query('SELECT frequency, mode, label FROM mp_radio_channels') or {}
    local access = DB.query('SELECT frequency, account_id FROM mp_radio_access') or {}
    local loaded = {}
    for _, row in ipairs(rows) do
        loaded[row.frequency] = { mode = row.mode, label = row.label ~= '' and row.label or nil, access = {} }
    end
    for _, row in ipairs(access) do
        local channel = loaded[row.frequency]
        if channel then
            channel.access[row.account_id] = true
        end
    end
    channels = loaded
    for frequency in pairs(channels) do
        guard(frequency)
    end
end

MP.callback.register('mp_radio:join', {
    rate = { 6, 2 },
    schema = { S.object({ frequency = S.int(MIN, MAX) }) },
}, function(src, data)
    if not cfg.Enabled or not ready or not voice() then
        return false, 'radio_unavailable'
    end
    if not hasRadio(src) then
        return false, 'no_radio'
    end
    local ok, reason = allowed(src, data.frequency)
    if not ok then
        return false, reason
    end
    granted[src] = data.frequency
    exports['pma-voice']:setPlayerRadio(src, data.frequency)
    if frequencyOf(src) ~= data.frequency then
        granted[src] = nil
        return false, 'radio_unavailable'
    end
    local channel = channels[data.frequency]
    return true,
        {
            frequency = data.frequency,
            label = channel and channel.label or nil,
            restricted = channel ~= nil,
            members = membersOf(data.frequency),
        }
end)

MP.callback.register('mp_radio:has', { rate = { 6, 2 } }, function(src)
    return hasRadio(src)
end)

local function registerItem()
    if not cfg.RequireItem or GetResourceState('mp_inventory') ~= 'started' then
        return
    end
    exports.mp_inventory:RegisterUseHandler(cfg.Item, function(src)
        TriggerClientEvent('mp_radio:open', src)
        return false
    end)
end

AddEventHandler('mp_inventory:changed', function(src)
    if not cfg.RequireItem or not voice() or frequencyOf(src) == 0 or hasRadio(src) then
        return
    end
    granted[src] = nil
    exports['pma-voice']:setPlayerRadio(src, 0)
    TriggerClientEvent('mp_radio:removed', src, 'no_radio')
end)

MP.callback.register('mp_radio:leave', { rate = { 6, 2 } }, function(src)
    granted[src] = nil
    if voice() then
        exports['pma-voice']:setPlayerRadio(src, 0)
    end
    return true
end)

AddStateBagChangeHandler('radioChannel', nil, function(bagName, _, value)
    local src = GetPlayerFromStateBagName(bagName)
    local frequency = math.tointeger(tonumber(value) or 0) or 0
    if not src or src == 0 or frequency == 0 or granted[src] == frequency then
        return
    end
    SetTimeout(0, function()
        if not GetPlayerName(src) or not voice() then
            return
        end
        local current = frequencyOf(src)
        if current == 0 or granted[src] == current then
            return
        end
        exports['pma-voice']:setPlayerRadio(src, 0)
        TriggerClientEvent('mp_radio:removed', src, 'radio_unavailable')
    end)
end)

AddEventHandler('playerDropped', function()
    granted[source] = nil
end)

local function count(map)
    local total = 0
    for _ in pairs(map) do
        total = total + 1
    end
    return total
end

exports('List', function()
    local names = {}
    for _, row in
        ipairs(DB.query([[
            SELECT r.frequency, r.account_id, a.name
            FROM mp_radio_access r JOIN mp_accounts a ON a.id = r.account_id
            ORDER BY a.name
        ]]) or {})
    do
        names[row.frequency] = names[row.frequency] or {}
        table.insert(names[row.frequency], { accountId = row.account_id, name = row.name })
    end
    local list = {}
    for frequency, channel in pairs(channels) do
        list[#list + 1] = {
            frequency = frequency,
            mode = channel.mode,
            label = channel.label,
            access = names[frequency] or {},
            online = #membersOf(frequency),
        }
    end
    table.sort(list, function(a, b)
        return a.frequency < b.frequency
    end)
    return list
end)

exports('SetChannel', function(frequency, mode, label, actorAccount)
    if not ready then
        return false, 'radio_unavailable'
    end
    if not validFrequency(frequency) or (mode ~= 'blocked' and mode ~= 'restricted') then
        return false, 'invalid_request'
    end
    if not channels[frequency] and count(channels) >= cfg.MaxManagedFrequencies then
        return false, 'too_many_frequencies'
    end
    label = type(label) == 'string' and MP.util.sanitizeText(label, 32) or nil
    if label == '' then
        label = nil
    end
    local saved = DB.update(
        [[
        INSERT INTO mp_radio_channels (frequency, mode, label, updated_by) VALUES (?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE mode = VALUES(mode), label = VALUES(label), updated_by = VALUES(updated_by)
    ]],
        { frequency, mode, label or '', actorAccount or 0 }
    )
    if saved == nil then
        return false, 'database_error'
    end
    local channel = channels[frequency] or { access = {} }
    channel.mode = mode
    channel.label = label
    channels[frequency] = channel
    guard(frequency)
    enforce(frequency)
    return true
end)

exports('RemoveChannel', function(frequency)
    if not ready or not channels[frequency] then
        return false, 'frequency_not_found'
    end
    local done = DB.transaction({
        { query = 'DELETE FROM mp_radio_access WHERE frequency = ?', values = { frequency } },
        { query = 'DELETE FROM mp_radio_channels WHERE frequency = ?', values = { frequency } },
    })
    if not done then
        return false, 'database_error'
    end
    channels[frequency] = nil
    return true
end)

exports('Grant', function(frequency, accountId, actorAccount)
    local channel = ready and channels[frequency]
    if not channel then
        return false, 'frequency_not_found'
    end
    if channel.mode ~= 'restricted' then
        return false, 'not_restricted'
    end
    if math.type(accountId) ~= 'integer' then
        return false, 'invalid_request'
    end
    if not channel.access[accountId] and count(channel.access) >= cfg.MaxAccessPerFrequency then
        return false, 'access_full'
    end
    local saved = DB.update(
        'INSERT IGNORE INTO mp_radio_access (frequency, account_id, granted_by) VALUES (?, ?, ?)',
        { frequency, accountId, actorAccount or 0 }
    )
    if saved == nil then
        return false, 'database_error'
    end
    channel.access[accountId] = true
    return true
end)

exports('Revoke', function(frequency, accountId)
    local channel = ready and channels[frequency]
    if not channel then
        return false, 'frequency_not_found'
    end
    local saved =
        DB.update('DELETE FROM mp_radio_access WHERE frequency = ? AND account_id = ?', { frequency, accountId })
    if saved == nil then
        return false, 'database_error'
    end
    channel.access[accountId] = nil
    enforce(frequency)
    return true
end)

AddEventHandler('onResourceStart', function(resource)
    if resource == 'mp_inventory' then
        SetTimeout(1000, registerItem)
        return
    end
    if resource ~= 'pma-voice' then
        return
    end
    checked = {}
    SetTimeout(1000, function()
        for frequency in pairs(channels) do
            guard(frequency)
        end
    end)
end)

CreateThread(function()
    if not MP.awaitBase() then
        return
    end
    local ok, err = base:SchemaReady()
    if not ok then
        print(('^1[mp_radio] database not ready: %s^7'):format(tostring(err)))
        return
    end
    load()
    registerItem()
    ready = true
end)
