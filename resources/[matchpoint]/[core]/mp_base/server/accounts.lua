Accounts = {}

local coreConfig = MPConfig.Core
local MAX_IDENTIFIER_LENGTH = 128

function Accounts.collectIdentifiers(src)
    local list, byType, seen = {}, {}, {}
    for _, identifier in ipairs(GetPlayerIdentifiers(src) or {}) do
        local kind = identifier:match('^([%w]+):')
        if
            kind
            and #identifier <= MAX_IDENTIFIER_LENGTH
            and not seen[identifier]
            and (kind ~= 'ip' or coreConfig.StoreIpIdentifiers)
        then
            seen[identifier] = true
            byType[kind] = byType[kind] or identifier
            list[#list + 1] = identifier
        end
    end
    local tokens = GetNumPlayerTokens(src) or 0
    for i = 0, tokens - 1 do
        local token = GetPlayerToken(src, i)
        if token then
            local identifier = 'token:' .. token
            if #identifier <= MAX_IDENTIFIER_LENGTH and not seen[identifier] then
                seen[identifier] = true
                list[#list + 1] = identifier
            end
        end
    end
    return list, byType
end

function Accounts.findByLicense(license)
    return DB.single('SELECT id, name FROM mp_accounts WHERE license = ?', { license })
end

function Accounts.exists(accountId)
    local id = DB.scalar('SELECT id FROM mp_accounts WHERE id = ?', { accountId })
    if id == nil then
        return nil
    end
    return id ~= false
end

function Accounts.get(accountId)
    return DB.single(
        [[
        SELECT a.id, a.license, a.name, a.playtime_seconds, a.created_at, a.last_seen_at, s.rank_name
        FROM mp_accounts a
        LEFT JOIN mp_role_state s ON s.account_id = a.id
        WHERE a.id = ?
    ]],
        { accountId }
    )
end

function Accounts.create(license, name)
    local insertId, err = DB.insert('INSERT IGNORE INTO mp_accounts (license, name) VALUES (?, ?)', { license, name })
    if insertId == nil then
        return nil, err
    end
    local row = Accounts.findByLicense(license)
    if not row then
        return nil, 'account not found after insert'
    end
    return row.id, insertId == row.id
end

function Accounts.touch(accountId, name, identifiers)
    local updated = DB.update('UPDATE mp_accounts SET name = ?, last_seen_at = NOW() WHERE id = ?', { name, accountId })
    if updated == nil then
        return false
    end
    if #identifiers == 0 then
        return true
    end
    local values, params = {}, {}
    for i, identifier in ipairs(identifiers) do
        values[i] = '(?, ?)'
        params[#params + 1] = accountId
        params[#params + 1] = identifier
    end
    local result = DB.query(
        'INSERT INTO mp_account_identifiers (account_id, identifier) VALUES '
            .. table.concat(values, ', ')
            .. ' ON DUPLICATE KEY UPDATE last_seen_at = NOW()',
        params
    )
    return result ~= nil
end

function Accounts.findLinked(identifiers)
    if #identifiers == 0 then
        return {}
    end
    local rows = DB.query(
        ('SELECT DISTINCT account_id FROM mp_account_identifiers WHERE identifier IN (%s)'):format(
            DB.placeholders(#identifiers)
        ),
        identifiers
    )
    if not rows then
        return nil
    end
    local out = {}
    for _, row in ipairs(rows) do
        out[#out + 1] = row.account_id
    end
    return out
end

function Accounts.getIdentifiers(accountId)
    return DB.query(
        'SELECT identifier, first_seen_at, last_seen_at FROM mp_account_identifiers WHERE account_id = ? ORDER BY last_seen_at DESC LIMIT 100',
        { accountId }
    )
end
