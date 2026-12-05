Audit = {}

local ACTION_PATTERN = '^[%w_%.%-]+$'

function Audit.actor(src)
    if not src or src == 0 then
        return nil, 'console'
    end
    local session = Players.get(src)
    if session then
        return session.accountId, session.name
    end
    return nil, 'system'
end

function Audit.encode(details)
    if details == nil then
        return nil
    end
    local ok, encoded = pcall(json.encode, details)
    if not ok then
        return json.encode({ error = 'unserializable details' })
    end
    return encoded
end

function Audit.log(actorSrc, action, targetAccountId, details)
    if type(action) ~= 'string' or #action > 64 or not action:match(ACTION_PATTERN) then
        print(('^1[mp_base] rejected audit entry with invalid action %s^7'):format(tostring(action)))
        return
    end
    local actorId, actorName = Audit.actor(actorSrc)
    MySQL.insert(
        'INSERT INTO mp_audit_logs (actor_account_id, actor_name, action, target_account_id, details) VALUES (?, ?, ?, ?, ?)',
        { actorId, actorName, action, targetAccountId, Audit.encode(details) }
    )
    DiscordLog.audit(actorSrc, action, targetAccountId, details, actorId, actorName)
end

function Audit.query(filters, limit, beforeId)
    local where, params = {}, {}
    if filters.action then
        where[#where + 1] = 'action = ?'
        params[#params + 1] = filters.action
    end
    if filters.prefix then
        where[#where + 1] = 'action LIKE ?'
        params[#params + 1] = filters.prefix:gsub('[\\%%_]', '\\%0') .. '%'
    end
    if filters.targetAccountId then
        where[#where + 1] = 'target_account_id = ?'
        params[#params + 1] = filters.targetAccountId
    end
    if filters.actorAccountId then
        where[#where + 1] = 'actor_account_id = ?'
        params[#params + 1] = filters.actorAccountId
    end
    if beforeId then
        where[#where + 1] = 'id < ?'
        params[#params + 1] = beforeId
    end
    params[#params + 1] = math.min(limit or 50, 200)
    local sql =
        'SELECT id, created_at, actor_account_id, actor_name, action, target_account_id, details FROM mp_audit_logs'
    if #where > 0 then
        sql = sql .. ' WHERE ' .. table.concat(where, ' AND ')
    end
    sql = sql .. ' ORDER BY id DESC LIMIT ?'
    return DB.query(sql, params)
end
