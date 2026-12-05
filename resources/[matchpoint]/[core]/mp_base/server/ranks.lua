Ranks = {}

local pcfg = MPServerConfig.Permissions
local util = MP.util
local FULL, DEFAULT = pcfg.FullAccessRank, pcfg.DefaultRank
local MANAGE = 'admin.manageRoles'
local MAX_PRIORITY = 99
local MAX_LIMIT = 10 * 365 * 86400

local rows = {}
local assigned = {}
local signature = nil
local busy = false

local known = {}
for _, group in ipairs(pcfg.Catalog) do
    for _, item in ipairs(group.items) do
        known[item.key] = true
    end
end

local function parsePermissions(text)
    local list, seen = {}, {}
    for key in tostring(text or ''):gmatch('[%a][%w_]*%.[%w_%.]+') do
        if not seen[key] then
            seen[key] = true
            list[#list + 1] = key
        end
    end
    table.sort(list)
    return list
end

local DEFAULT_COLOR = '#9a9da0'

local function discordColor(roleId)
    if not roleId or GetResourceState('mp_discord') ~= 'started' then
        return nil
    end
    local ok, color = pcall(function()
        return exports.mp_discord:GetRoleColor(roleId)
    end)
    return ok and type(color) == 'string' and color or nil
end

local function definition(row)
    local config = pcfg.Ranks[row.name]
    return {
        label = row.label,
        color = discordColor(config and config.roleId) or row.color or DEFAULT_COLOR,
        priority = math.tointeger(tonumber(row.priority)),
        inherits = row.inherits,
        permissions = parsePermissions(row.permissions),
        maxBan = tonumber(row.max_ban_seconds),
        maxJail = tonumber(row.max_jail_seconds),
        queuePoints = tonumber(row.queue_points),
        reserved = row.reserved_slot == true or tonumber(row.reserved_slot) == 1,
        roleId = config and config.roleId or nil,
    }
end

local function build(defs)
    local config = {}
    for key, value in pairs(pcfg) do
        config[key] = value
    end
    config.Ranks = defs
    return PermissionEngine.build(config)
end

local function describe(defs, grants)
    local parts = {}
    for name, def in pairs(defs) do
        parts[#parts + 1] = table.concat({
            name,
            def.label,
            def.color,
            def.priority,
            def.inherits or '',
            table.concat(def.permissions, ','),
            tostring(def.maxBan),
            tostring(def.maxJail),
            tostring(def.queuePoints),
            tostring(def.reserved),
        }, '|')
    end
    for accountId, entry in pairs(grants) do
        parts[#parts + 1] = accountId .. '=' .. entry.rank
    end
    table.sort(parts)
    return table.concat(parts, '\n')
end

local function fetch()
    local rankRows = DB.query('SELECT * FROM mp_ranks')
    local grantRows = DB.query([[
        SELECT account_id, rank_name, granted_by, UNIX_TIMESTAMP(expires_at) AS expires
        FROM mp_account_ranks WHERE expires_at IS NULL OR expires_at > NOW()
    ]])
    if not rankRows or not grantRows then
        return nil
    end
    local defs, grants = {}, {}
    for _, row in ipairs(rankRows) do
        defs[row.name] = definition(row)
    end
    for _, row in ipairs(grantRows) do
        grants[row.account_id] = { rank = row.rank_name, by = row.granted_by, expires = tonumber(row.expires) }
    end
    return defs, grants
end

local UPSERT = [[
    INSERT INTO mp_ranks (name, label, color, priority, inherits, permissions, max_ban_seconds, max_jail_seconds, queue_points, reserved_slot)
    VALUES (?, ?, ?, ?, NULLIF(?, ''), ?, NULLIF(?, -1), NULLIF(?, -1), NULLIF(?, -1), ?)
    ON DUPLICATE KEY UPDATE label = VALUES(label), color = VALUES(color), priority = VALUES(priority), inherits = VALUES(inherits),
        permissions = VALUES(permissions), max_ban_seconds = VALUES(max_ban_seconds), max_jail_seconds = VALUES(max_jail_seconds),
        queue_points = VALUES(queue_points), reserved_slot = VALUES(reserved_slot)
]]

local function upsertValues(name, def)
    return {
        name,
        def.label,
        def.color or DEFAULT_COLOR,
        def.priority,
        def.inherits or '',
        table.concat(def.permissions, ', '),
        def.maxBan or -1,
        def.maxJail or -1,
        def.queuePoints or -1,
        def.reserved and 1 or 0,
    }
end

function Ranks.seed()
    local count = DB.scalar('SELECT COUNT(*) FROM mp_ranks')
    if count == nil then
        return false, 'cannot count ranks'
    end
    if count > 0 then
        return true
    end
    local queries = {}
    for name, def in pairs(pcfg.Ranks) do
        def.reserved = def.priority >= MPServerConfig.Queue.ReservedMinRankPriority
        queries[#queries + 1] = { query = UPSERT, values = upsertValues(name, def) }
    end
    return DB.transaction(queries), 'cannot seed ranks'
end

function Ranks.syncConfig()
    local existing = DB.query('SELECT name, priority FROM mp_ranks')
    if not existing then
        return false
    end
    local names, priorities = {}, {}
    for _, row in ipairs(existing) do
        names[row.name] = true
        priorities[math.tointeger(tonumber(row.priority)) or -1] = row.name
    end
    for name, def in pairs(pcfg.Ranks) do
        if not names[name] then
            if priorities[def.priority] then
                print(
                    ('^3[mp_base] rank %s was not added: level %d is used by %s^7'):format(
                        name,
                        def.priority,
                        priorities[def.priority]
                    )
                )
            else
                def.reserved = def.priority >= MPServerConfig.Queue.ReservedMinRankPriority
                if DB.query(UPSERT, upsertValues(name, def)) then
                    priorities[def.priority] = name
                    print(('^2[mp_base] rank %s added from the config^7'):format(name))
                end
            end
        end
    end
    return true
end

function Ranks.reload(force)
    local defs, grants = fetch()
    if not defs then
        return false, 'database unavailable'
    end
    local current = describe(defs, grants)
    if not force and current == signature then
        return true
    end
    if not defs[DEFAULT] or not defs[FULL] then
        if current ~= signature then
            print(('^1[mp_base] mp_ranks must contain %s and %s, keeping the previous ranks^7'):format(DEFAULT, FULL))
        end
        signature = current
        return false, 'required ranks are missing'
    end
    local engine = build(defs)
    if not engine:ok() then
        if current ~= signature then
            for _, err in ipairs(engine.errors) do
                print(('^1[mp_base] ranks table: %s, keeping the previous ranks^7'):format(err))
            end
        end
        signature = current
        return false, engine.errors[1]
    end
    local changed = {}
    for accountId, entry in pairs(assigned) do
        if not grants[accountId] or grants[accountId].rank ~= entry.rank then
            changed[accountId] = true
        end
    end
    for accountId in pairs(grants) do
        if not assigned[accountId] then
            changed[accountId] = true
        end
    end
    signature, rows, assigned = current, defs, grants
    Authority.useEngine(engine, changed)
    return true
end

function Ranks.assignedRank(accountId)
    local entry = accountId and assigned[accountId]
    if not entry or (entry.expires and entry.expires <= os.time()) then
        return nil
    end
    return rows[entry.rank] and entry.rank or nil
end

local function canManage(src)
    return Authority.has(src, MANAGE)
end

local function slug(label)
    local name = label:lower():gsub('[^%w]+', '_'):gsub('^_+', ''):gsub('_+$', ''):sub(1, 24)
    if not name:match('^%a[%w_]*$') then
        name = 'rank'
    end
    local candidate, n = name, 1
    while rows[candidate] do
        n = n + 1
        candidate = name .. '_' .. n
    end
    return candidate
end

local function limitAllowed(src, kind, value, previous)
    if value == previous then
        return true
    end
    local own = Authority.limit(src, kind)
    return own == nil or (value ~= nil and value >= 0 and value <= own)
end

local function validate(src, data)
    local existing = data.name and rows[data.name]
    if data.name and not existing then
        return nil, 'This rank no longer exists.'
    end
    local level = Authority.actorPriority(src)
    local full = data.name == FULL
    if existing and not full and existing.priority >= level then
        return nil, 'You can only edit ranks below your own.'
    end
    if full and not (src == 0 or Authority.effectiveRank(src) == FULL) then
        return nil, 'You can only edit ranks below your own.'
    end

    local label = util.sanitizeText(data.label or '', 32)
    if not label or label == '' then
        return nil, 'Enter a rank name.'
    end
    local color = type(data.color) == 'string' and data.color:lower():match('^#%x%x%x%x%x%x$')
    if not color then
        return nil, 'Pick a valid color.'
    end
    for name, def in pairs(rows) do
        if name ~= data.name and def.label:lower() == label:lower() then
            return nil, 'Another rank already uses this name.'
        end
    end
    if full then
        local def = {}
        for key, value in pairs(existing) do
            def[key] = value
        end
        def.label, def.color = label, color
        return data.name, def
    end

    local priority = data.name == DEFAULT and existing.priority or data.priority
    if data.name ~= DEFAULT and (math.type(priority) ~= 'integer' or priority < 1 or priority > MAX_PRIORITY) then
        return nil, ('Level must be between 1 and %d.'):format(MAX_PRIORITY)
    end
    if priority >= level then
        return nil, 'The level must be below your own rank.'
    end
    for name, def in pairs(rows) do
        if name ~= data.name and def.priority == priority then
            return nil, ('Level %d is already used by %s.'):format(priority, def.label)
        end
    end
    local inherits = data.name ~= DEFAULT and data.inherits ~= '' and data.inherits or nil
    if inherits and (not rows[inherits] or inherits == data.name or rows[inherits].priority >= priority) then
        return nil, 'A rank can only include a rank with a lower level.'
    end
    for name, def in pairs(rows) do
        if def.inherits == data.name and data.name and def.priority <= priority then
            return nil, ('%s includes this rank, so its level must stay higher.'):format(def.label)
        end
    end
    local previous = {}
    for _, key in ipairs(existing and existing.permissions or {}) do
        previous[key] = true
    end
    local permissions, seen = {}, {}
    for _, key in ipairs(data.permissions) do
        if not known[key] and not previous[key] then
            return nil, ('Unknown permission %s.'):format(key)
        end
        if not seen[key] then
            seen[key] = true
            permissions[#permissions + 1] = key
        end
    end
    table.sort(permissions)
    if
        not limitAllowed(src, 'ban', data.maxBan, existing and existing.maxBan)
        or not limitAllowed(src, 'jail', data.maxJail, existing and existing.maxJail)
    then
        return nil, 'Punishment limits cannot be higher than your own.'
    end
    return data.name or slug(label),
        {
            label = label,
            color = color,
            priority = priority,
            inherits = inherits,
            permissions = permissions,
            maxBan = data.maxBan,
            maxJail = data.maxJail,
            queuePoints = data.queuePoints,
            reserved = data.reserved == true,
            roleId = existing and existing.roleId or nil,
        }
end

local function locked(fn)
    return function(...)
        if busy then
            return false, 'Another rank change is in progress.'
        end
        busy = true
        local result = table.pack(pcall(fn, ...))
        busy = false
        if not result[1] then
            print(('^1[mp_base] rank change failed: %s^7'):format(tostring(result[2])))
            return false, 'Internal error.'
        end
        return table.unpack(result, 2, result.n)
    end
end

Ranks.save = locked(function(src, data)
    if not canManage(src) then
        return false, 'You do not have this permission.'
    end
    local name, def = validate(src, data)
    if not name then
        return false, def
    end
    local candidate = {}
    for key, value in pairs(rows) do
        candidate[key] = value
    end
    candidate[name] = def
    local engine = build(candidate)
    if not engine:ok() then
        return false, engine.errors[1]
    end
    for _, permission in ipairs(engine:permissionsOf(name)) do
        if not Authority.engine:has(name, permission) and not Authority.has(src, permission) then
            return false, ('You cannot give %s because you do not have it.'):format(permission)
        end
    end
    local saved = DB.update(UPSERT, upsertValues(name, def))
    if not saved then
        return false, 'Database unavailable.'
    end
    local created = rows[name] == nil
    Audit.log(
        src,
        created and 'permissions.rank_create' or 'permissions.rank_update',
        nil,
        { rank = name, label = def.label, level = def.priority }
    )
    local ok, err = Ranks.reload(true)
    if not ok then
        return false, err
    end
    return true, name
end)

Ranks.delete = locked(function(src, name)
    if not canManage(src) then
        return false, 'You do not have this permission.'
    end
    local def = rows[name]
    if not def then
        return false, 'This rank no longer exists.'
    end
    if name == FULL or name == DEFAULT then
        return false, 'This rank is required by the server.'
    end
    if def.priority >= Authority.actorPriority(src) then
        return false, 'You can only delete ranks below your own.'
    end
    for _, other in pairs(rows) do
        if other.inherits == name then
            return false, ('%s includes this rank. Change it first.'):format(other.label)
        end
    end
    if not DB.update('DELETE FROM mp_ranks WHERE name = ?', { name }) then
        return false, 'Database unavailable.'
    end
    Audit.log(src, 'permissions.rank_delete', nil, { rank = name, label = def.label })
    return Ranks.reload(true)
end)

Ranks.assign = locked(function(src, accountId, name, days)
    if not canManage(src) then
        return false, 'You do not have this permission.'
    end
    if src ~= 0 and Authority.accountOf(src) == accountId then
        return false, 'You cannot change your own rank.'
    end
    local allowed, why = Authority.canTargetAccount(src, accountId)
    if not allowed then
        return false, why
    end
    if not Accounts.exists(accountId) then
        return false, 'Player not found.'
    end
    if name == nil or name == DEFAULT then
        if DB.update('DELETE FROM mp_account_ranks WHERE account_id = ?', { accountId }) == nil then
            return false, 'Database unavailable.'
        end
        Audit.log(src, 'permissions.rank_remove', accountId, nil)
        return Ranks.reload(true)
    end
    local def = rows[name]
    if not def then
        return false, 'This rank no longer exists.'
    end
    if def.priority >= Authority.actorPriority(src) then
        return false, 'You can only give ranks below your own.'
    end
    local _, actorName = Audit.actor(src)
    local saved = DB.update(
        [[
        INSERT INTO mp_account_ranks (account_id, rank_name, granted_by, expires_at)
        VALUES (?, ?, ?, IF(? > 0, DATE_ADD(NOW(), INTERVAL ? DAY), NULL))
        ON DUPLICATE KEY UPDATE rank_name = VALUES(rank_name), granted_by = VALUES(granted_by), granted_at = NOW(), expires_at = VALUES(expires_at)
    ]],
        { accountId, name, actorName, days or 0, days or 0 }
    )
    if not saved then
        return false, 'Database unavailable.'
    end
    Audit.log(src, 'permissions.rank_give', accountId, { rank = def.label, days = days })
    return Ranks.reload(true)
end)

function Ranks.overview(src)
    if not canManage(src) then
        return false, 'You do not have this permission.'
    end
    local members = DB.query(
        [[
        SELECT a.id, a.name, g.rank_name AS assigned, g.granted_by AS grantedBy, CAST(UNIX_TIMESTAMP(g.expires_at) AS SIGNED) AS expires, s.rank_name AS current
        FROM mp_accounts a
        LEFT JOIN mp_account_ranks g ON g.account_id = a.id AND (g.expires_at IS NULL OR g.expires_at > NOW())
        LEFT JOIN mp_role_state s ON s.account_id = a.id
        WHERE g.rank_name IS NOT NULL OR (s.rank_name IS NOT NULL AND s.rank_name <> ?)
        ORDER BY a.name LIMIT 300
    ]],
        { DEFAULT }
    )
    if not members then
        return false, 'Database unavailable.'
    end
    local list = {}
    for name, def in pairs(rows) do
        list[#list + 1] = {
            name = name,
            label = def.label,
            color = def.color,
            priority = def.priority,
            inherits = def.inherits,
            permissions = def.permissions,
            effective = Authority.engine:permissionsOf(name),
            maxBan = def.maxBan,
            maxJail = def.maxJail,
            queuePoints = def.queuePoints,
            reserved = def.reserved,
            full = name == FULL,
            default = name == DEFAULT,
        }
    end
    table.sort(list, function(a, b)
        return a.priority > b.priority
    end)
    return true,
        {
            ranks = list,
            catalog = pcfg.Catalog,
            members = members,
            level = Authority.actorPriority(src),
            maxBan = Authority.limit(src, 'ban'),
            maxJail = Authority.limit(src, 'jail'),
            held = Authority.permissionsFor(src),
        }
end

function Ranks.start()
    CreateThread(function()
        while true do
            Wait(pcfg.ReloadSeconds * 1000)
            if not busy then
                Ranks.reload(false)
            end
        end
    end)
end
