Coins = { migrated = false }

local cfg = MPConfig.Shop
local base = exports.mp_base

local wallets = {}
local topRows, topAt = nil, 0

local function affected(result)
    if type(result) == 'number' then
        return result
    end
    return type(result) == 'table' and tonumber(result.affectedRows) or 0
end

Coins.affected = affected

local function readWallet(accountId)
    local row = DB.single('SELECT balance, earned_total FROM mp_coins WHERE account_id = ?', { accountId })
    if row == nil then
        return nil
    end
    return { balance = row and row.balance or 0, earned = row and row.earned_total or 0 }
end

function Coins.refresh(accountId)
    local wallet = readWallet(accountId)
    if not wallet then
        return nil
    end
    local src = base:GetSource(accountId)
    if src then
        wallets[src] = wallet
        TriggerClientEvent('mp_shop:balance', src, wallet)
    end
    return wallet
end

function Coins.wallet(src)
    return wallets[src]
end

local function validAmount(amount)
    return math.type(amount) == 'integer' and amount > 0 and amount <= cfg.MaxAmount
end

function Coins.add(accountId, amount, reason, reference, actorName)
    if not Coins.migrated then
        return false, 'Coins are not ready yet.'
    end
    if math.type(accountId) ~= 'integer' or not validAmount(amount) then
        return false, 'Invalid amount.'
    end
    local duplicate = false
    local done, failure = DB.atomic(function(query)
        local logged = query(
            'INSERT IGNORE INTO mp_coin_log (account_id, amount, reason, reference, actor_name) VALUES (?, ?, ?, ?, ?)',
            {
                accountId,
                amount,
                reason,
                reference,
                actorName,
            }
        )
        if affected(logged) < 1 then
            duplicate = true
            return false
        end
        query(
            [[
            INSERT INTO mp_coins (account_id, balance, earned_total) VALUES (?, ?, ?)
            ON DUPLICATE KEY UPDATE balance = balance + VALUES(balance), earned_total = earned_total + VALUES(earned_total)
        ]],
            { accountId, amount, amount }
        )
        return true
    end)
    if duplicate then
        return false, reference and 'This transaction was already delivered.' or 'Player not found.'
    end
    if not done then
        if failure then
            print(('^1[mp_shop] coins were not added: %s^7'):format(tostring(failure)))
        end
        return false, 'Database unavailable.'
    end
    topAt = 0
    return true, Coins.refresh(accountId)
end

function Coins.take(accountId, amount, reason, actorName)
    if not Coins.migrated then
        return false, 'Coins are not ready yet.'
    end
    if not validAmount(amount) then
        return false, 'Invalid amount.'
    end
    local done = DB.atomic(function(query)
        local changed = query(
            [[
            UPDATE mp_coins SET balance = IF(balance > ?, balance - ?, 0), earned_total = IF(earned_total > ?, earned_total - ?, 0) WHERE account_id = ?
        ]],
            { amount, amount, amount, amount, accountId }
        )
        if affected(changed) < 1 then
            return false
        end
        query(
            'INSERT INTO mp_coin_log (account_id, amount, reason, actor_name) VALUES (?, ?, ?, ?)',
            { accountId, -amount, reason, actorName }
        )
        return true
    end)
    if not done then
        return false, 'This player has no coins.'
    end
    topAt = 0
    return true, Coins.refresh(accountId)
end

function Coins.hold(identifier, amount, reference)
    if not Coins.migrated then
        return false, 'Coins are not ready yet.'
    end
    if not validAmount(amount) then
        return false, 'Invalid amount.'
    end
    if reference and DB.scalar('SELECT id FROM mp_coin_log WHERE reference = ?', { reference }) then
        return false, 'This transaction was already delivered.'
    end
    local changed = DB.update(
        'INSERT IGNORE INTO mp_coin_pending (identifier, amount, reference) VALUES (?, ?, ?)',
        { identifier, amount, reference }
    )
    if changed == nil then
        return false, 'Database unavailable.'
    end
    if changed < 1 then
        return false, 'This transaction is already waiting for the player.'
    end
    return true
end

local function claim(src, accountId)
    local identifiers = base:GetIdentifiers(src) or {}
    if #identifiers == 0 then
        return
    end
    local rows = DB.query(
        ('SELECT id, amount, reference FROM mp_coin_pending WHERE identifier IN (%s)'):format(
            DB.placeholders(#identifiers)
        ),
        identifiers
    ) or {}
    local total = 0
    for _, row in ipairs(rows) do
        local reference = row.reference or ('pending:%d'):format(row.id)
        local ok = Coins.add(accountId, row.amount, 'store', reference, 'store')
        if ok then
            total = total + row.amount
        end
        if ok or DB.scalar('SELECT id FROM mp_coin_log WHERE reference = ?', { reference }) then
            DB.update('DELETE FROM mp_coin_pending WHERE id = ?', { row.id })
        end
    end
    if total > 0 then
        MP.reply(src, ('You received %d coins from the store. Thank you!'):format(total), 'success')
    end
end

function Coins.load(src, accountId)
    if not Coins.migrated then
        return
    end
    local wallet = readWallet(accountId)
    if not wallet or base:GetAccountId(src) ~= accountId then
        return
    end
    wallets[src] = wallet
    claim(src, accountId)
end

function Coins.unload(src)
    wallets[src] = nil
end

function Coins.top()
    local now = os.time()
    if topRows and now - topAt < cfg.TopCacheSeconds then
        return topRows
    end
    local rows = DB.query(
        [[
        SELECT c.account_id AS id, a.name, a.avatar, c.earned_total AS amount FROM mp_coins c
        JOIN mp_accounts a ON a.id = c.account_id
        WHERE c.earned_total > 0 ORDER BY c.earned_total DESC, c.account_id ASC LIMIT ?
    ]],
        { cfg.TopSize }
    )
    if rows then
        topRows, topAt = rows, now
    end
    return topRows or {}
end

function Coins.place(accountId, earned)
    if earned <= 0 then
        return nil
    end
    local ahead = DB.scalar(
        'SELECT COUNT(*) FROM mp_coins WHERE earned_total > ? OR (earned_total = ? AND account_id < ?)',
        { earned, earned, accountId }
    )
    return ahead and ahead + 1 or nil
end

exports('Credit', function(accountId, amount, reason, reference)
    return Coins.add(accountId, amount, tostring(reason or 'server'), reference, GetInvokingResource())
end)
exports('Take', function(accountId, amount, reason, actorName)
    return Coins.take(accountId, amount, tostring(reason or 'server'), actorName or GetInvokingResource())
end)
exports('GetBalance', function(accountId)
    local wallet = readWallet(accountId)
    return wallet and wallet.balance or nil
end)
