local cfg = MPConfig.Shop
local base = exports.mp_base
local S = MP.schema

local items, itemKeys = {}, {}
for _, item in ipairs(cfg.Items) do
    items[item.key] = item
    itemKeys[#itemKeys + 1] = item.key
end

local owned = {}
local busy = {}

local function loadOwned(src, accountId)
    local rows = DB.query('SELECT item_key, equipped FROM mp_shop_items WHERE account_id = ?', { accountId })
    if not rows or base:GetAccountId(src) ~= accountId then
        return
    end
    local list = {}
    for _, row in ipairs(rows) do
        if items[row.item_key] then
            list[row.item_key] = { equipped = row.equipped == true or tonumber(row.equipped) == 1 }
        end
    end
    owned[src] = list
end

local function equippedItem(src, category)
    for key, entry in pairs(owned[src] or {}) do
        if entry.equipped and items[key].category == category then
            return items[key]
        end
    end
    return nil
end

local function pushCosmetics(src)
    local skin = equippedItem(src, 'skin')
    TriggerClientEvent('mp_shop:cosmetics', src, {
        tint = skin and skin.tint or 0,
        tintMk2 = skin and (skin.tintMk2 or skin.tint) or 0,
        weapon = skin and skin.weapon or nil,
    })
end

local function load(src, accountId)
    Coins.load(src, accountId)
    loadOwned(src, accountId)
    if owned[src] then
        pushCosmetics(src)
    end
end

local function imageOf(item)
    local image = item.image
    if type(image) == 'string' and image ~= '' then
        if image:find('^https://') or image:find('^nui://') then
            return image
        end
        return (cfg.ImagePath or 'nui://mp_shop/web/images/') .. image
    end
    local fromInventory = item.inventoryImage
    if
        type(fromInventory) == 'string'
        and fromInventory ~= ''
        and MPConfig.Inventory
        and MPConfig.Inventory.ImagePath
    then
        return MPConfig.Inventory.ImagePath .. fromInventory
    end
    return nil
end

local function view(src)
    local wallet = Coins.wallet(src)
    if not wallet or not owned[src] then
        return nil
    end
    local list = {}
    for i, item in ipairs(cfg.Items) do
        local entry = owned[src][item.key]
        list[i] = {
            key = item.key,
            category = item.category,
            label = item.label,
            description = item.description,
            labelAr = item.labelAr,
            descriptionAr = item.descriptionAr,
            price = item.price,
            color = item.color,
            icon = item.icon,
            image = imageOf(item),
            owned = entry ~= nil,
            equipped = entry ~= nil and entry.equipped,
        }
    end
    return {
        name = GetPlayerName(src) or 'Player',
        balance = wallet.balance,
        earned = wallet.earned,
        categories = cfg.Categories,
        items = list,
    }
end

local function withLock(src, fn)
    if busy[src] then
        return false, 'busy'
    end
    busy[src] = true
    local result = table.pack(pcall(fn))
    busy[src] = nil
    if not result[1] then
        print(('^1[mp_shop] request failed: %s^7'):format(tostring(result[2])))
        return false, 'failed'
    end
    return table.unpack(result, 2, result.n)
end

MP.callback.register('mp_shop:open', { rate = { 5, 1 } }, function(src)
    local data = view(src)
    if not data then
        return false, 'loading'
    end
    data.top = Coins.top()
    data.place = Coins.place(base:GetAccountId(src), data.earned)
    data.winCoins = MPConfig.Ranked.WinCoins
    return true, data
end)

MP.callback.register('mp_shop:top', { rate = { 4, 0.5 } }, function(src)
    local wallet = Coins.wallet(src)
    if not wallet then
        return false, 'loading'
    end
    return true,
        {
            rows = Coins.top(),
            earned = wallet.earned,
            balance = wallet.balance,
            place = Coins.place(base:GetAccountId(src), wallet.earned),
        }
end)

MP.callback.register('mp_shop:buy', {
    rate = { 5, 1 },
    schema = { S.object({ key = S.enum(itemKeys) }) },
}, function(src, data)
    local item = items[data.key]
    local accountId = base:GetAccountId(src)
    if not accountId or not owned[src] then
        return false, 'loading'
    end
    if owned[src][item.key] then
        return false, 'owned'
    end
    return withLock(src, function()
        local failure = 'failed'
        local done = DB.atomic(function(query)
            local added = query(
                'INSERT IGNORE INTO mp_shop_items (account_id, item_key, price) VALUES (?, ?, ?)',
                { accountId, item.key, item.price }
            )
            if Coins.affected(added) < 1 then
                failure = 'owned'
                return false
            end
            local paid = query(
                'UPDATE mp_coins SET balance = balance - ? WHERE account_id = ? AND balance >= ?',
                { item.price, accountId, item.price }
            )
            if Coins.affected(paid) < 1 then
                failure = 'not_enough'
                return false
            end
            query(
                'INSERT INTO mp_coin_log (account_id, amount, reason, actor_name) VALUES (?, ?, ?, ?)',
                { accountId, -item.price, 'purchase', item.key }
            )
            return true
        end)
        if not done then
            Coins.refresh(accountId)
            return false, failure
        end
        Coins.refresh(accountId)
        if owned[src] then
            owned[src][item.key] = { equipped = false }
        end
        base:Audit(src, 'coins.buy', accountId, { item = item.label, price = item.price })
        return true, view(src)
    end)
end)

MP.callback.register('mp_shop:equip', {
    rate = { 8, 2 },
    schema = { S.object({ key = S.enum(itemKeys), on = S.bool() }) },
}, function(src, data)
    local item = items[data.key]
    local accountId = base:GetAccountId(src)
    if not accountId or not owned[src] or not owned[src][item.key] then
        return false, 'not_owned'
    end
    return withLock(src, function()
        local same, holes = {}, {}
        for _, other in ipairs(cfg.Items) do
            if other.category == item.category then
                same[#same + 1] = other.key
                holes[#holes + 1] = '?'
            end
        end
        local values = { data.on and item.key or '', accountId }
        for _, key in ipairs(same) do
            values[#values + 1] = key
        end
        local changed = DB.update(
            ('UPDATE mp_shop_items SET equipped = (item_key = ?) WHERE account_id = ? AND item_key IN (%s)'):format(
                table.concat(holes, ',')
            ),
            values
        )
        if changed == nil then
            return false, 'failed'
        end
        for _, key in ipairs(same) do
            if owned[src] and owned[src][key] then
                owned[src][key].equipped = data.on and key == item.key
            end
        end
        pushCosmetics(src)
        return true, view(src)
    end)
end)

function ShopOwns(src, key)
    return owned[src] ~= nil and owned[src][key] ~= nil
end

exports('GetEquipped', function(src, category)
    local item = equippedItem(src, category)
    return item and { key = item.key, color = item.color } or nil
end)
exports('Summary', function(src)
    local wallet = Coins.wallet(src)
    return wallet and { balance = wallet.balance } or nil
end)

AddEventHandler('mp:playerReady', function(src, accountId)
    load(src, accountId)
end)

AddEventHandler('mp:playerUnloaded', function(src)
    Coins.unload(src)
    owned[src] = nil
end)

CreateThread(function()
    if not MP.awaitBase() then
        return
    end
    local ok, err = base:SchemaReady()
    if not ok then
        print(('^1[mp_shop] database not ready: %s^7'):format(tostring(err)))
        return
    end
    Coins.migrated = true
    for _, player in ipairs(base:GetLoadedPlayers()) do
        load(player.src, player.accountId)
    end
end)
