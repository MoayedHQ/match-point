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

local captures = {}
local thumbCache = {}
local thumbCached = 0
local CAPTURE_PERMISSION = 'player.appearance'
local CAPTURE_INDEX = 'thumbs/index.json'
local CAPTURE_MODELS = { m = { 'mp_m_freemode_01' }, f = { 'mp_f_freemode_01' }, both = config.Models }
local CAPTURE_TARGETS = MP.util.setOf({
    'tops',
    'undershirts',
    'arms',
    'pants',
    'shoes',
    'vests',
    'bags',
    'masks',
    'chains',
    'hair',
    'hats',
    'glasses',
    'ears',
    'watches',
    'bracelets',
})

local B64 = {}
for i = 1, 64 do
    B64[('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'):byte(i)] = i - 1
end

local function decodeBase64(text)
    text = text:gsub('=+$', '')
    local out, n = {}, 0
    for i = 1, #text, 4 do
        local a, b, c, d = text:byte(i, i + 3)
        a, b = B64[a], B64[b]
        if not a or not b then
            return nil
        end
        local cv, dv = c and B64[c], d and B64[d]
        if (c and not cv) or (d and not dv) then
            return nil
        end
        local value = (a << 18) | (b << 12) | ((cv or 0) << 6) | (dv or 0)
        n = n + 1
        if dv then
            out[n] = string.char((value >> 16) & 255, (value >> 8) & 255, value & 255)
        elseif cv then
            out[n] = string.char((value >> 16) & 255, (value >> 8) & 255)
        else
            out[n] = string.char((value >> 16) & 255)
        end
    end
    return table.concat(out)
end

local function writeCaptureIndex(keys)
    local resource = GetCurrentResourceName()
    local index = json.decode(LoadResourceFile(resource, CAPTURE_INDEX) or '') or {}
    for key in pairs(keys) do
        local model, part, drawable = key:match('^([mf])_([cp]%d+)_(%d+)$')
        index[model] = index[model] or {}
        local list = index[model][part] or {}
        local seen = MP.util.setOf(list)
        drawable = math.tointeger(tonumber(drawable))
        if not seen[drawable] then
            list[#list + 1] = drawable
            table.sort(list)
        end
        index[model][part] = list
    end
    local encoded = json.encode(index)
    SaveResourceFile(resource, CAPTURE_INDEX, encoded, #encoded)
end

MP.registerCommand('capturethumbs', CAPTURE_PERMISSION, function(src, args)
    if src == 0 then
        print('[mp_appearance] capturethumbs must be run in game')
        return
    end
    local what = (args[1] or ''):lower()
    if what == 'stop' then
        TriggerClientEvent('mp_appearance:capture', src, { stop = true })
        return
    end
    local targets = {}
    if what ~= 'all' then
        for name in what:gmatch('[^,]+') do
            if not CAPTURE_TARGETS[name] then
                MP.reply(src, 'Usage: /capturethumbs <all|tops,pants,...|stop> [m|f|both] [from] [to]', 'error')
                return
            end
            targets[#targets + 1] = name
        end
        if #targets == 0 then
            MP.reply(src, 'Usage: /capturethumbs <all|tops,pants,...|stop> [m|f|both] [from] [to]', 'error')
            return
        end
    end
    if sessions[src] then
        MP.reply(src, 'Close the character editor first.', 'error')
        return
    end
    captures[src] = { keys = {}, count = 0 }
    TriggerClientEvent('mp_appearance:capture', src, {
        targets = targets,
        models = CAPTURE_MODELS[(args[2] or ''):lower()],
        from = math.tointeger(tonumber(args[3])),
        to = math.tointeger(tonumber(args[4])),
    })
    MP.reply(src, 'Capture started. Do not touch the game until it finishes.', 'info')
end)

MP.net.on('mp_appearance:captureSave', {
    rate = { 40, 8 },
    permission = CAPTURE_PERMISSION,
    schema = { S.string(5, 16), S.string(64, 200000) },
}, function(src, key, image)
    local capture = captures[src]
    if not capture or not key:match('^[mf]_[cp]%d%d?_%d%d?%d?%d?$') then
        return
    end
    local bytes = decodeBase64(image)
    if not bytes or #bytes < 32 or bytes:sub(1, 4) ~= 'RIFF' or bytes:sub(9, 12) ~= 'WEBP' then
        print(('^3[mp_appearance] rejected capture %s (not a webp image)^7'):format(key))
        return
    end
    if not SaveResourceFile(GetCurrentResourceName(), ('thumbs/%s.webp'):format(key), bytes, #bytes) then
        print(('^1[mp_appearance] could not write thumbs/%s.webp^7'):format(key))
        return
    end
    if thumbCache[key] ~= nil then
        thumbCache[key] = nil
        thumbCached = thumbCached - 1
    end
    capture.keys[key] = true
    capture.count = capture.count + 1
end)

MP.net.on('mp_appearance:captureDone', { rate = { 3, 0.2 }, permission = CAPTURE_PERMISSION }, function(src)
    local capture = captures[src]
    if not capture then
        return
    end
    SetTimeout(5000, function()
        captures[src] = nil
        writeCaptureIndex(capture.keys)
        print(('[mp_appearance] capture saved %d thumbnails'):format(capture.count))
        if GetPlayerName(src) then
            MP.reply(src, ('Capture finished: %d thumbnails saved.'):format(capture.count), 'success')
        end
    end)
end)

AddEventHandler('playerDropped', function()
    captures[source] = nil
end)

local THUMB_KEY = '^[mf]_[cp]%d%d?_%d%d?%d?%d?$'
local THUMB_CACHE_LIMIT = 4000
local THUMB_SEND_BPS = 1500000
local B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

local function encodeBase64(bytes)
    local out, n = {}, 0
    for i = 1, #bytes, 3 do
        local a, b, c = bytes:byte(i, i + 2)
        local value = (a << 16) | ((b or 0) << 8) | (c or 0)
        local c1 = (value >> 18) & 63
        local c2 = (value >> 12) & 63
        local c3 = (value >> 6) & 63
        local c4 = value & 63
        n = n + 1
        out[n] = B64_CHARS:sub(c1 + 1, c1 + 1)
            .. B64_CHARS:sub(c2 + 1, c2 + 1)
            .. (b and B64_CHARS:sub(c3 + 1, c3 + 1) or '=')
            .. (c and B64_CHARS:sub(c4 + 1, c4 + 1) or '=')
    end
    return table.concat(out)
end

local function readThumb(key)
    local cached = thumbCache[key]
    if cached ~= nil then
        return cached or nil
    end
    local bytes = LoadResourceFile(GetCurrentResourceName(), ('thumbs/%s.webp'):format(key))
    local value = bytes and #bytes > 0 and encodeBase64(bytes) or false
    if thumbCached < THUMB_CACHE_LIMIT then
        thumbCache[key] = value
        thumbCached = thumbCached + 1
    end
    return value or nil
end

MP.net.on('mp_appearance:thumbsRequest', {
    rate = { 12, 3 },
    schema = { S.int(1, 2147483647), S.array(S.string(5, 16), 24, 1) },
}, function(src, id, keys)
    if not sessions[src] then
        return
    end
    local result = {}
    for _, key in ipairs(keys) do
        if key:match(THUMB_KEY) then
            result[key] = readThumb(key)
        end
    end
    TriggerLatentClientEvent('mp_appearance:thumbs', src, THUMB_SEND_BPS, id, result)
end)
