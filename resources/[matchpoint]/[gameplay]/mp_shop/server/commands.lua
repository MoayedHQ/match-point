local base = exports.mp_base
local util = MP.util

local IDENTIFIERS = { license = true, license2 = true, fivem = true, discord = true, steam = true }
local USAGE =
    'target is a player ID such as 1001, s:5 for a server ID, or an identifier such as fivem:123, discord:123, license:abc'

local function resolve(text)
    text = tostring(text or ''):lower()
    local kind = text:match('^(%a%w*):[%w]+$')
    if kind and IDENTIFIERS[kind] then
        if #text > 128 then
            return nil, nil, 'Invalid identifier.'
        end
        local accountId = DB.scalar(
            [[
            SELECT i.account_id FROM mp_account_identifiers i JOIN mp_accounts a ON a.id = i.account_id
            WHERE i.identifier = ? ORDER BY a.last_seen_at DESC LIMIT 1
        ]],
            { text }
        )
        if accountId == nil then
            return nil, nil, 'Database unavailable.'
        end
        return accountId or nil, text
    end
    local accountId, err = base:ResolveTarget(text)
    if not accountId then
        return nil, nil, tostring(err)
    end
    return accountId
end

local function actorName(src)
    return base:GetActor(src).name
end

local function nameOf(accountId)
    local account = base:GetAccount(accountId)
    return account and account.name or 'Unknown'
end

MP.registerCommand('givecoins', 'coins.manage', function(src, args)
    local amount = math.tointeger(tonumber(args[2]))
    if not args[1] or not amount then
        return MP.reply(src, 'Usage: givecoins <target> <amount> [transaction]. ' .. USAGE, 'error')
    end
    local reference = args[3] and util.sanitizeText(args[3], 80) or nil
    if reference and reference ~= '' then
        reference = 'store:' .. reference
    else
        reference = nil
    end
    local accountId, identifier, problem = resolve(args[1])
    if problem then
        return MP.reply(src, 'Coins were not given: ' .. problem, 'error')
    end
    if not accountId then
        local held, why = Coins.hold(identifier, amount, reference)
        if not held then
            return MP.reply(src, 'Coins were not given: ' .. tostring(why), 'error')
        end
        base:Audit(src, 'coins.pending', nil, { target = identifier, amount = amount, transaction = args[3] })
        return MP.reply(
            src,
            ('%d coins are saved for %s and arrive on the first join.'):format(amount, identifier),
            'success'
        )
    end
    local ok, wallet = Coins.add(accountId, amount, reference and 'store' or 'staff', reference, actorName(src))
    if not ok then
        return MP.reply(src, 'Coins were not given: ' .. tostring(wallet), 'error')
    end
    base:Audit(src, 'coins.give', accountId, { amount = amount, transaction = args[3] })
    local online = base:GetSource(accountId)
    if online then
        MP.reply(online, ('You received %d coins.'):format(amount), 'success')
    end
    MP.reply(
        src,
        ('%s (#%d) received %d coins. Balance: %s'):format(
            nameOf(accountId),
            accountId,
            amount,
            wallet and wallet.balance or 'unknown'
        ),
        'success'
    )
end)

MP.registerCommand('takecoins', 'coins.manage', function(src, args)
    local amount = math.tointeger(tonumber(args[2]))
    if not args[1] or not amount then
        return MP.reply(src, 'Usage: takecoins <target> <amount>. ' .. USAGE, 'error')
    end
    local accountId, _, problem = resolve(args[1])
    if not accountId then
        return MP.reply(src, 'Coins were not taken: ' .. (problem or 'player not found'), 'error')
    end
    local ok, wallet = Coins.take(accountId, amount, 'staff', actorName(src))
    if not ok then
        return MP.reply(src, 'Coins were not taken: ' .. tostring(wallet), 'error')
    end
    base:Audit(src, 'coins.take', accountId, { amount = amount })
    MP.reply(
        src,
        ('Took up to %d coins from %s (#%d). Balance: %s'):format(
            amount,
            nameOf(accountId),
            accountId,
            wallet and wallet.balance or 'unknown'
        ),
        'success'
    )
end)

RegisterCommand('coins', function(rawSource, args)
    local src = math.tointeger(tonumber(rawSource)) or 0
    if src < 0 then
        return
    end
    if src ~= 0 and (not MP.isLoaded(src) or not MP.net.allow(src, 'cmd:coins', 3, 0.5)) then
        return
    end
    local accountId = src ~= 0 and base:GetAccountId(src) or nil
    if args[1] and (src == 0 or MP.hasPermission(src, 'coins.manage')) then
        local target, _, problem = resolve(args[1])
        if not target then
            return MP.reply(src, problem or 'Player not found.', 'error')
        end
        accountId = target
    end
    if not accountId then
        return MP.reply(src, 'Usage: coins <target>. ' .. USAGE, 'error')
    end
    local balance = exports.mp_shop:GetBalance(accountId)
    MP.reply(src, ('%s (#%d): %s coins'):format(nameOf(accountId), accountId, balance or 'unknown'), 'info')
end, false)
