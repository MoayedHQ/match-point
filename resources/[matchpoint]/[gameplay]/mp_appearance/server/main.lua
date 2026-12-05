local config = MPConfig.Appearance
local base = exports.mp_base
local S = MP.schema

local cache = {}
local sessions = {}
local migrated = false

local function getAppearance(accountId)
    if cache[accountId] ~= nil then
        return cache[accountId]
    end
    if not migrated then
        return nil
    end
    local raw = DB.scalar('SELECT data FROM mp_appearances WHERE account_id = ?', { accountId })
    if raw == nil then
        return nil
    end
    if raw == false then
        return false
    end
    local data = AppearanceModel.decode(raw, config)
    if not data then
        print(('^3[mp_appearance] stored appearance for #%d is invalid, editor will be required^7'):format(accountId))
        return false
    end
    cache[accountId] = data
    return data
end

local function startEditor(src, opts)
    if not base:IsLoaded(src) then
        return false
    end
    opts = opts or {}
    sessions[src] = { firstTime = opts.firstTime == true, startedAt = os.time() }
    TriggerClientEvent('mp_appearance:open', src, { firstTime = opts.firstTime == true })
    return true
end

MP.callback.register('mp_appearance:save', {
    rate = { 3, 0.5 },
    schema = { S.custom(function(v)
        return AppearanceModel.validate(v, config)
    end) },
}, function(src, data)
    local session = sessions[src]
    if not session then
        return false, 'editor_not_open'
    end
    local accountId = base:GetAccountId(src)
    if not accountId then
        return false, 'not_loaded'
    end

    local result = DB.query(
        [[
        INSERT INTO mp_appearances (account_id, model, data) VALUES (?, ?, ?)
        ON DUPLICATE KEY UPDATE model = VALUES(model), data = VALUES(data)
    ]],
        { accountId, data.model, json.encode(data) }
    )
    if result == nil then
        return false, 'database_unavailable'
    end

    cache[accountId] = data
    sessions[src] = nil
    if session.firstTime then
        base:Audit(src, 'appearance.created', accountId, { model = data.model })
    end
    TriggerEvent('mp_appearance:saved', src, accountId, session.firstTime)
    return true
end)

MP.net.on('mp_appearance:cancel', { rate = { 3, 0.5 } }, function(src)
    local session = sessions[src]
    if session and not session.firstTime then
        sessions[src] = nil
    end
end)

local function resetAppearance(actorSrc, accountId)
    if not base:HasPermission(actorSrc, 'player.appearance') then
        return false, 'forbidden'
    end
    if math.type(accountId) ~= 'integer' then
        return false, 'invalid account'
    end
    local actorAccount = actorSrc ~= 0 and base:GetAccountId(actorSrc) or nil
    if actorAccount ~= accountId then
        local allowed, why = base:CanTargetAccount(actorSrc, accountId)
        if not allowed then
            return false, why
        end
    end
    if DB.update('DELETE FROM mp_appearances WHERE account_id = ?', { accountId }) == nil then
        return false, 'database unavailable'
    end
    cache[accountId] = nil
    base:Audit(actorSrc, 'appearance.reset', accountId, nil)
    local src = base:GetSource(accountId)
    if src then
        startEditor(src, { firstTime = true })
    end
    return true
end

local function openEditorFor(actorSrc, targetSrc)
    if not base:HasPermission(actorSrc, 'player.appearance') then
        return false, 'forbidden'
    end
    if not base:IsLoaded(targetSrc) then
        return false, 'player not loaded'
    end
    if sessions[targetSrc] then
        return false, 'editor already open'
    end
    if actorSrc ~= targetSrc then
        local allowed, why = base:CanTargetAccount(actorSrc, base:GetAccountId(targetSrc))
        if not allowed then
            return false, why
        end
        base:Audit(actorSrc, 'appearance.editor_opened', base:GetAccountId(targetSrc), nil)
    end
    startEditor(targetSrc, { firstTime = false })
    return true
end

exports('GetAppearance', getAppearance)
exports('HasAppearance', function(accountId)
    local data = getAppearance(accountId)
    if data == nil then
        return nil
    end
    return data ~= false
end)
exports('StartEditor', startEditor)
exports('IsEditing', function(src)
    return sessions[src] ~= nil
end)
exports('GetEditingSince', function(src)
    return sessions[src] and sessions[src].startedAt or nil
end)
exports('ResetAppearance', resetAppearance)
exports('OpenEditorFor', openEditorFor)

RegisterCommand('skin', function(rawSource)
    local src = math.tointeger(tonumber(rawSource)) or 0
    if src <= 0 or not base:IsLoaded(src) then
        return
    end
    if sessions[src] then
        return
    end
    if not config.AllowPlayerCommand and not base:HasPermission(src, 'player.appearance') then
        MP.reply(src, 'You do not have permission to use this command.', 'error')
        return
    end
    startEditor(src, { firstTime = false })
end, false)

AddEventHandler('mp:playerUnloaded', function(src, accountId)
    sessions[src] = nil
    cache[accountId] = nil
end)

CreateThread(function()
    if not MP.awaitBase() then
        return
    end
    local ok, err = base:SchemaReady()
    if not ok then
        print(('^1[mp_appearance] database not ready: %s^7'):format(tostring(err)))
        return
    end
    migrated = true
end)
