local cfg = MPServerConfig.Security
local base = exports.mp_base
local util = MP.util

local entries = {}
local queue = {}
local exempt = {}
local allowedWeapons = {}
local kicked = {}
local suspectWeapon = {}
local suspectInvincible = {}
local migrated = false
local CATEGORY_PATTERN = '^[%w_%.%-]+$'

local alwaysAllowed = {}
for _, name in ipairs(cfg.AlwaysAllowedWeapons) do
    alwaysAllowed[util.normalizeHash(name)] = true
end
local allowedExplosions = util.setOf(cfg.AllowedExplosionTypes)
local worldExplosions = util.setOf(cfg.WorldExplosionTypes)
local explosionRates = {}
local explosionReported = {}

local function started(name)
    return GetResourceState(name) == 'started'
end

local function isExempt(src)
    local reasons = exempt[src]
    return reasons ~= nil and next(reasons) ~= nil
end

local function encodeDetails(details)
    local ok, encoded = pcall(json.encode, details or {})
    if not ok then
        encoded = '{"error":"unserializable"}'
    end
    if #encoded > 2000 then
        encoded = encoded:sub(1, 2000)
    end
    return encoded
end

local function notifyStaff(src, category, score)
    local message = ('Security: player %d (%s) score %d, last: %s'):format(
        src,
        GetPlayerName(src) or '?',
        score,
        category
    )
    for _, player in ipairs(base:GetLoadedPlayers()) do
        if base:HasPermission(player.src, 'anticheat.alerts') then
            MP.reply(player.src, message, 'warning')
        end
    end
    print(('^3[mp_anticheat] %s^7'):format(message))
end

local function record(src, resource, category, details, severity)
    src = math.tointeger(tonumber(src))
    if not src or src <= 0 or not GetPlayerName(src) then
        return
    end
    if type(category) ~= 'string' or #category > 64 or not category:match(CATEGORY_PATTERN) then
        category = 'unknown'
    end
    if type(resource) ~= 'string' or #resource > 64 then
        resource = 'unknown'
    end
    severity = util.clamp(math.tointeger(tonumber(severity)) or 1, 1, 5)

    local now = os.time()
    local entry = entries[src]
    if not entry then
        entry = Scoring.new()
        entries[src] = entry
    end
    local score = Scoring.add(entry, now, severity, cfg.Window)

    if Scoring.allowStore(entry, now, cfg.StoreLimitPerMinute) then
        base:LogSecurity({
            {
                name = 'Player',
                value = ('%s  #%s'):format(GetPlayerName(src) or 'Unknown', base:GetAccountId(src) or 'none'),
                inline = true,
            },
            { name = 'Category', value = category, inline = true },
            { name = 'Resource', value = resource, inline = true },
            { name = 'Severity', value = severity, inline = true },
            { name = 'Score', value = score, inline = true },
        }, severity)
        if category:sub(1, 7) == 'ranked_' then
            base:LogEvent('ranked', 'Ranked integrity alert', {
                {
                    name = 'Player',
                    value = ('%s  #%s'):format(GetPlayerName(src) or 'Unknown', base:GetAccountId(src) or 'none'),
                    inline = true,
                },
                { name = 'Alert', value = category, inline = true },
                { name = 'Details', value = encodeDetails(details), inline = false },
            })
        end
        queue[#queue + 1] = {
            base:GetAccountId(src),
            src,
            util.sanitizeText(GetPlayerName(src) or '', 64),
            resource,
            category,
            severity,
            encodeDetails(details),
        }
    end

    if cfg.KickScore and score >= cfg.KickScore and not kicked[src] then
        kicked[src] = true
        base:Audit(-1, 'anticheat.kick', base:GetAccountId(src), { score = score, category = category })
        DropPlayer(
            src,
            'You were removed by the server security system. If you believe this is a mistake, contact staff.'
        )
        return
    end
    if score >= cfg.NotifyStaffScore and now - entry.notifiedAt >= cfg.StaffAlertCooldown then
        entry.notifiedAt = now
        notifyStaff(src, category, score)
    end
end

AddEventHandler('mp:security:violation', function(src, resource, category, details, severity)
    record(src, resource, category, details, severity)
end)

local function flush()
    if not migrated or #queue == 0 then
        return
    end
    local batch = queue
    queue = {}
    local values, params = {}, {}
    for i, row in ipairs(batch) do
        values[i] = '(?, ?, ?, ?, ?, ?, ?)'
        for j = 1, 7 do
            params[#params + 1] = row[j]
        end
    end
    MySQL.insert(
        'INSERT INTO mp_security_events (account_id, server_id, player_name, resource, category, severity, details) VALUES '
            .. table.concat(values, ', '),
        params
    )
end

local function worldExplosionFault(sender, data)
    if data.isInvisible == true then
        return 'invisible'
    end
    if data.isAudible == false then
        return 'silent'
    end
    local scale = tonumber(data.damageScale)
    if scale and scale > cfg.WorldExplosionMaxDamageScale then
        return 'damage_scale'
    end

    local x, y, z = tonumber(data.posX), tonumber(data.posY), tonumber(data.posZ)
    local ped = GetPlayerPed(sender)
    if x and y and z and ped ~= 0 then
        if #(GetEntityCoords(ped) - vector3(x, y, z)) > cfg.WorldExplosionMaxDistance then
            return 'too_far'
        end
    end

    local now = os.time()
    local rate = explosionRates[sender]
    if not rate or now - rate.since >= cfg.WorldExplosionWindow then
        rate = { since = now, count = 0 }
        explosionRates[sender] = rate
    end
    rate.count = rate.count + 1
    if rate.count > cfg.WorldExplosionLimit then
        return 'rate'
    end
    return nil
end

local function reportExplosion(sender, kind, reason)
    local now = os.time()
    if now - (explosionReported[sender] or 0) < cfg.ExplosionReportCooldown then
        return
    end
    explosionReported[sender] = now
    record(sender, MP.resource, 'explosion_blocked', { type = kind, reason = reason }, 3)
end

AddEventHandler('explosionEvent', function(sender, data)
    if not cfg.BlockExplosions then
        return
    end
    local src = math.tointeger(tonumber(sender))
    if not src then
        return
    end
    local info = type(data) == 'table' and data or {}
    local kind = info.explosionType or -1
    if allowedExplosions[kind] then
        return
    end
    local reason = 'attack_type'
    if worldExplosions[kind] then
        reason = worldExplosionFault(src, info)
        if not reason then
            return
        end
    end
    CancelEvent()
    reportExplosion(src, kind, reason)
end)

local SCRIPT_POPULATION = 7
local ENTITY_PED, ENTITY_VEHICLE, ENTITY_OBJECT = 1, 2, 3
local clientObjects, clientPeds = {}, {}
local entityReported = {}

for _, name in ipairs(cfg.AllowedClientObjects or {}) do
    clientObjects[GetHashKey(name)] = true
end
for _, name in ipairs(cfg.AllowedClientPeds or {}) do
    clientPeds[GetHashKey(name)] = true
end

local function clientEntityAllowed(entity, owner)
    if GetEntityPopulationType(entity) ~= SCRIPT_POPULATION then
        return true
    end
    local kind = GetEntityType(entity)
    local model = GetEntityModel(entity)
    if kind == ENTITY_OBJECT then
        return clientObjects[model] == true
    end
    if kind == ENTITY_VEHICLE then
        return false
    end
    if kind == ENTITY_PED then
        return clientPeds[model] == true or GetPlayerPed(owner) == 0
    end
    return true
end

if cfg.BlockClientEntities then
    AddEventHandler('entityCreating', function(entity)
        if not DoesEntityExist(entity) then
            return
        end
        local owner = math.tointeger(tonumber(NetworkGetEntityOwner(entity)))
        if not owner or owner <= 0 or not GetPlayerName(owner) then
            return
        end
        if clientEntityAllowed(entity, owner) then
            return
        end
        local kind, model = GetEntityType(entity), GetEntityModel(entity)
        CancelEvent()
        local now = os.time()
        if now - (entityReported[owner] or 0) < (cfg.EntityReportCooldown or 5) then
            return
        end
        entityReported[owner] = now
        record(owner, MP.resource, 'entity_blocked', { type = kind, model = model }, 3)
    end)
end

if cfg.BlockWeaponNetEvents then
    AddEventHandler('giveWeaponEvent', function(sender)
        CancelEvent()
        record(sender, MP.resource, 'give_weapon_event', nil, 3)
    end)
    AddEventHandler('removeWeaponEvent', function(sender)
        CancelEvent()
        record(sender, MP.resource, 'remove_weapon_event', nil, 2)
    end)
    AddEventHandler('removeAllWeaponsEvent', function(sender)
        CancelEvent()
        record(sender, MP.resource, 'remove_all_weapons_event', nil, 2)
    end)
end

if cfg.BlockClearPedTasks then
    AddEventHandler('clearPedTasksEvent', function(sender, data)
        CancelEvent()
        record(
            sender,
            MP.resource,
            'clear_ped_tasks_event',
            { immediately = type(data) == 'table' and data.immediately or nil },
            2
        )
    end)
end

local function weaponAuthorized(src, hash)
    if alwaysAllowed[hash] then
        return true
    end
    local allowed = allowedWeapons[src]
    if allowed and allowed[hash] then
        return true
    end
    if started('mp_inventory') then
        local equipped = exports.mp_inventory:GetEquippedWeapon(src)
        if equipped and util.normalizeHash(equipped) == hash then
            return true
        end
    end
    return false
end

local function checkPlayer(src)
    if isExempt(src) then
        return
    end
    local editingSince = started('mp_appearance') and exports.mp_appearance:GetEditingSince(src) or nil
    local editing = editingSince ~= nil and os.time() - editingSince <= (cfg.EditorExemptSeconds or 600)
    if editing and started('mp_spawn') and exports.mp_spawn:GetZone(src) then
        editing = false
    end
    local ped = GetPlayerPed(src)
    if ped == 0 or not DoesEntityExist(ped) then
        return
    end

    if cfg.WeaponAuthorization then
        local raw = GetSelectedPedWeapon(ped)
        local hash = util.normalizeHash(raw)
        if hash ~= 0 and not weaponAuthorized(src, hash) then
            if suspectWeapon[src] == hash then
                suspectWeapon[src] = nil
                if cfg.WeaponAction == 'remove' then
                    RemoveWeaponFromPed(ped, raw)
                end
                record(src, MP.resource, 'unauthorized_weapon', { weapon = hash }, 3)
            else
                suspectWeapon[src] = hash
            end
        else
            suspectWeapon[src] = nil
        end
    end

    local armour = GetPedArmour(ped)
    if armour > cfg.MaxArmour then
        record(src, MP.resource, 'armour_exceeded', { armour = armour }, 3)
    end

    local health, maxHealth = GetEntityHealth(ped), GetEntityMaxHealth(ped)
    if maxHealth > 0 and health > maxHealth then
        record(src, MP.resource, 'health_exceeded', { health = health, max = maxHealth }, 3)
    end

    if not editing and GetPlayerInvincible(src) then
        if suspectInvincible[src] then
            record(src, MP.resource, 'invincible', nil, 2)
        else
            suspectInvincible[src] = true
        end
        TriggerClientEvent('mp_anticheat:clearInvincible', src)
    else
        suspectInvincible[src] = nil
    end
end

CreateThread(function()
    while true do
        Wait(cfg.CheckInterval * 1000)
        for _, player in ipairs(base:GetLoadedPlayers()) do
            local ok, err = pcall(checkPlayer, player.src)
            if not ok then
                print(('^1[mp_anticheat] check failed: %s^7'):format(tostring(err)))
            end
        end
    end
end)

CreateThread(function()
    while true do
        Wait(cfg.FlushInterval * 1000)
        flush()
    end
end)

local ccfg = cfg.Client
local beats = {}
local flagRates = {}

local function inRanked(src)
    if not started('mp_ranked') then
        return false
    end
    local ok, value = pcall(function()
        return exports.mp_ranked:IsInMatch(src)
    end)
    return ok and value == true
end

local function isStaff(src)
    return base:HasPermission(src, ccfg.StaffPermission) == true
end

local function remove(src, reason)
    if kicked[src] then
        return
    end
    kicked[src] = true
    base:Audit(-1, 'anticheat.kick', base:GetAccountId(src), { reason = reason })
    DropPlayer(src, 'You were removed by the server security system. If you believe this is a mistake, contact staff.')
end

local function banCheater(src, reason)
    if kicked[src] then
        return
    end
    local accountId = base:GetAccountId(src)
    if accountId and started('mp_punishments') then
        local ok, done = pcall(function()
            return exports.mp_punishments:Ban(0, accountId, nil, reason)
        end)
        if ok and done then
            kicked[src] = true
            if GetPlayerName(src) then
                DropPlayer(src, 'You have been permanently banned: ' .. reason)
            end
            return
        end
    end
    remove(src, reason)
end

local function flagAllowed(src)
    local now = os.time()
    local rate = flagRates[src]
    if not rate or now - rate.since >= ccfg.FlagWindow then
        rate = { since = now, count = 0 }
        flagRates[src] = rate
    end
    rate.count = rate.count + 1
    return rate.count <= ccfg.FlagLimit
end

if ccfg.Enabled then
    RegisterNetEvent('mp_anticheat:beat', function()
        local src = math.tointeger(tonumber(source))
        if src then
            beats[src] = os.time()
        end
    end)

    RegisterNetEvent('mp_anticheat:flag', function(kind, data)
        local src = math.tointeger(tonumber(source))
        if not src or not base:IsLoaded(src) or not flagAllowed(src) then
            return
        end
        if type(kind) ~= 'string' then
            return
        end
        data = type(data) == 'table' and data or {}
        if kind == 'devtools' then
            local method = type(data.method) == 'string' and util.sanitizeText(data.method, 24) or 'unknown'
            record(src, 'nui', inRanked(src) and 'ranked_devtools' or 'nui_devtools', { method = method }, 5)
            if ccfg.KickOnDevtools then
                remove(src, 'nui_devtools')
            end
        elseif kind == 'blips' then
            if started('mp_admin') then
                local ok, legit = pcall(function()
                    return exports.mp_admin:BlipsEnabled(src)
                end)
                if ok and legit then
                    return
                end
            end
            local count = util.clamp(math.tointeger(tonumber(data.count)) or 1, 1, 256)
            record(
                src,
                MP.resource,
                inRanked(src) and 'ranked_blips' or 'player_blips',
                { count = count, staff = isStaff(src) },
                5
            )
            if ccfg.BanOnBlips then
                banCheater(src, 'Cheating: player blips / location tracking')
            end
        elseif kind == 'nui_frozen' then
            record(src, 'nui', 'nui_frozen', nil, 2)
        end
    end)

    AddEventHandler('mp:playerLoaded', function(src)
        beats[src] = os.time()
        TriggerClientEvent('mp_anticheat:config', src, { beat = ccfg.HeartbeatSeconds, scan = ccfg.BlipScanSeconds })
    end)

    CreateThread(function()
        while true do
            Wait(15000)
            local now = os.time()
            for _, player in ipairs(base:GetLoadedPlayers()) do
                local src = player.src
                local last = beats[src]
                if not last then
                    beats[src] = now
                elseif now - last > ccfg.HeartbeatGrace then
                    beats[src] = now
                    record(src, MP.resource, 'heartbeat_missing', { silent = now - last }, 4)
                end
            end
        end
    end)
end

exports('Report', function(src, category, details, severity)
    record(src, GetInvokingResource() or MP.resource, category, details, severity)
end)

exports('SetExempt', function(src, reason, value)
    exempt[src] = exempt[src] or {}
    exempt[src][reason or 'default'] = value and true or nil
end)

exports('AllowWeapon', function(src, weapon, value)
    allowedWeapons[src] = allowedWeapons[src] or {}
    allowedWeapons[src][util.normalizeHash(weapon)] = value ~= false or nil
end)

exports('ClearAllowedWeapons', function(src)
    allowedWeapons[src] = nil
end)

exports('GetEvents', function(accountId, limit)
    return DB.query(
        'SELECT id, created_at, resource, category, severity, details FROM mp_security_events WHERE account_id = ? ORDER BY id DESC LIMIT ?',
        {
            accountId,
            math.min(limit or 50, 200),
        }
    )
end)

AddEventHandler('playerDropped', function()
    local src = math.tointeger(tonumber(source))
    if not src then
        return
    end
    entries[src] = nil
    exempt[src] = nil
    entityReported[src] = nil
    suspectInvincible[src] = nil
    allowedWeapons[src] = nil
    kicked[src] = nil
    suspectWeapon[src] = nil
    explosionRates[src] = nil
    explosionReported[src] = nil
    beats[src] = nil
    flagRates[src] = nil
end)

CreateThread(function()
    if not MP.awaitBase() then
        return
    end
    local ok, err = base:SchemaReady()
    if not ok then
        print(('^1[mp_anticheat] database not ready: %s^7'):format(tostring(err)))
        return
    end
    migrated = true
    Combat.start()
end)

exports('CombatProfile', function(accountId)
    return Combat.profile(accountId)
end)

AddEventHandler('onResourceStop', function(resource)
    if resource == MP.resource then
        flush()
        Combat.flush()
    end
end)
