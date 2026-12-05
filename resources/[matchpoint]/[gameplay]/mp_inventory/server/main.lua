local cfg = MPConfig.Inventory
local defs = MPConfig.Items
local base = exports.mp_base
local S = MP.schema
local util = MP.util

local inventories = {}
local owners = {}
local drops = {}
local openSecondary = {}
local equipped = {}
local weaponsBlocked = {}
local lastUse = {}
local shielding = {}
local useHandlers = {}
local uidIndex = {}
local dropSequence = 0
local migrated = false
local flushing, flushAgain = false, false

local SLOT = S.int(1, 200)
local COUNT = S.optional(S.int(1, 1000000))
local KIND = S.enum({ 'player', 'secondary' })

for name, def in pairs(defs) do
    if def.weapon then
        def.weaponHash = util.normalizeHash(def.weapon)
    end
end

local function playerId(accountId)
    return 'player:' .. accountId
end

local function indexUids(inv)
    for _, item in pairs(inv.items) do
        local uid = item.metadata.uid
        if uid then
            local holder = uidIndex[uid]
            if holder and holder ~= inv.id and inventories[holder] and inventories[holder]:findUid(uid) then
                local src = inv.owner or (inventories[holder] and inventories[holder].owner)
                print(('^1[mp_inventory] duplicate item uid %s found in %s and %s^7'):format(uid, inv.id, holder))
                if src then
                    MP.reportViolation(
                        src,
                        'duplicate_item_uid',
                        { uid = uid, a = inv.id, b = holder, item = item.name },
                        5
                    )
                end
            end
            uidIndex[uid] = inv.id
        end
    end
end

local function playerInventory(src)
    local id = owners[src]
    return id and inventories[id] or nil
end

local function dropView(drop)
    return { id = drop.id, x = drop.coords.x, y = drop.coords.y, z = drop.coords.z }
end

local function broadcastDrops()
    local byBucket = {}
    for _, drop in pairs(drops) do
        byBucket[drop.bucket] = byBucket[drop.bucket] or {}
        table.insert(byBucket[drop.bucket], dropView(drop))
    end
    for src in pairs(owners) do
        TriggerClientEvent('mp_inventory:drops', src, byBucket[GetPlayerRoutingBucket(src)] or {})
    end
end

local function sync(src)
    local inv = playerInventory(src)
    if not inv then
        return
    end
    local secondaryId = openSecondary[src]
    local secondary = secondaryId and inventories[secondaryId]
    TriggerClientEvent('mp_inventory:update', src, {
        inventory = inv:snapshot(),
        secondary = secondary and secondary:snapshot() or nil,
    })
end

local function syncViewers(invId)
    for src, id in pairs(openSecondary) do
        if id == invId then
            sync(src)
        end
    end
end

local function flush()
    if not migrated then
        return
    end
    if flushing then
        flushAgain = true
        return
    end
    flushing = true
    local queries, saved = {}, {}
    for id, inv in pairs(inventories) do
        if inv.persistent and inv:isDirty() then
            queries[#queries + 1] = {
                query = 'INSERT INTO mp_inventories (id, items) VALUES (?, ?) ON DUPLICATE KEY UPDATE items = VALUES(items)',
                values = { id, json.encode(inv:serialize()) },
            }
            saved[#saved + 1] = { inv = inv, version = inv.version }
        end
    end
    if #queries > 0 then
        local ok = DB.transaction(queries)
        if ok then
            for _, entry in ipairs(saved) do
                if entry.version > entry.inv.savedVersion then
                    entry.inv.savedVersion = entry.version
                end
            end
        else
            print(('^1[mp_inventory] failed to save %d inventories, will retry^7'):format(#queries))
        end
    end
    for id, inv in pairs(inventories) do
        if inv.persistent and not inv.owner and not inv:isDirty() then
            for _, item in pairs(inv.items) do
                if item.metadata.uid and uidIndex[item.metadata.uid] == id then
                    uidIndex[item.metadata.uid] = nil
                end
            end
            inventories[id] = nil
        end
    end
    flushing = false
    if flushAgain then
        flushAgain = false
        flush()
    end
end

local function holster(src)
    local eq = equipped[src]
    if not eq then
        return
    end
    equipped[src] = nil
    local ped = GetPlayerPed(src)
    if ped ~= 0 then
        RemoveWeaponFromPed(ped, eq.hash)
    end
    TriggerClientEvent('mp_inventory:equipped', src, nil)
end

local function validateEquipped(src)
    local eq = equipped[src]
    if not eq then
        return
    end
    local inv = playerInventory(src)
    if not inv or not inv:findUid(eq.uid) then
        holster(src)
    end
end

local function changed(src, immediate)
    validateEquipped(src)
    sync(src)
    TriggerEvent('mp_inventory:changed', src)
    if immediate then
        CreateThread(flush)
    end
end

local kitItems = {}
if type(cfg.StarterKit) == 'table' and cfg.StarterKit.Enabled and cfg.StarterKit.Refill then
    for _, entry in ipairs(cfg.StarterKit.Items or {}) do
        kitItems[entry.name] = true
    end
end

local function applyStarterKit(inv)
    local kit = cfg.StarterKit
    if type(kit) ~= 'table' or not kit.Enabled then
        return false
    end
    if inv.kitGiven and not kit.Refill then
        return false
    end
    local fresh = not inv.kitGiven and inv.wasEmpty
    inv.kitGiven = true
    if not kit.Refill and not fresh then
        return false
    end
    local added = false
    for _, entry in ipairs(kit.Items or {}) do
        if defs[entry.name] then
            local missing = (entry.count or 1) - inv:count(entry.name)
            if missing > 0 and inv:addItem(entry.name, missing) then
                added = true
            end
        end
    end
    if added then
        indexUids(inv)
    end
    return added
end

local function load(src, accountId)
    local id = playerId(accountId)
    local inv = inventories[id]
    if not inv then
        local raw = DB.scalar('SELECT items FROM mp_inventories WHERE id = ?', { id })
        if raw == nil then
            print(('^1[mp_inventory] could not load %s, retrying^7'):format(id))
            SetTimeout(5000, function()
                if base:GetSource(accountId) == src and not owners[src] then
                    load(src, accountId)
                end
            end)
            return
        end
        if inventories[id] then
            inv = inventories[id]
        else
            local entries = {}
            if raw then
                local ok, decoded = pcall(json.decode, raw)
                if ok and type(decoded) == 'table' then
                    entries = decoded
                end
            end
            local rejected
            inv, rejected = InventoryCore.new(id, 'player', cfg.PlayerSlots, cfg.PlayerMaxWeight, entries, defs)
            inv.persistent = true
            inv.wasEmpty = next(entries) == nil
            if #rejected > 0 then
                print(('^3[mp_inventory] %d invalid entries skipped in %s^7'):format(#rejected, id))
                base:Audit(-1, 'inventory.invalid_entries', accountId, { entries = rejected })
            end
            inventories[id] = inv
            indexUids(inv)
        end
    end
    if base:GetSource(accountId) ~= src then
        return
    end
    inv.owner = src
    inv.accountId = accountId
    owners[src] = id
    applyStarterKit(inv)
    sync(src)
    broadcastDrops()
end

local function unload(src)
    holster(src)
    openSecondary[src] = nil
    weaponsBlocked[src] = nil
    lastUse[src] = nil
    shielding[src] = nil
    local inv = playerInventory(src)
    owners[src] = nil
    if inv and inv.owner == src then
        inv.owner = nil
    end
    CreateThread(flush)
end

local function nearestDrop(src, maxDistance)
    local ped = GetPlayerPed(src)
    if ped == 0 then
        return nil
    end
    local coords = GetEntityCoords(ped)
    local bucket = GetPlayerRoutingBucket(src)
    local best, bestDistance = nil, maxDistance
    for _, drop in pairs(drops) do
        if drop.bucket == bucket then
            local distance = #(drop.coords - coords)
            if distance <= bestDistance then
                best, bestDistance = drop, distance
            end
        end
    end
    return best
end

local function dropInRange(src, dropId)
    local drop = drops[dropId]
    if not drop then
        return nil
    end
    local ped = GetPlayerPed(src)
    if ped == 0 or GetPlayerRoutingBucket(src) ~= drop.bucket then
        return nil
    end
    if #(GetEntityCoords(ped) - drop.coords) > cfg.InteractDistance then
        return nil
    end
    return drop
end

local function forgetUids(invId)
    for uid, holder in pairs(uidIndex) do
        if holder == invId then
            uidIndex[uid] = nil
        end
    end
end

local function dropCounts(src)
    local total, own = 0, 0
    for _, drop in pairs(drops) do
        total = total + 1
        if drop.creator == src then
            own = own + 1
        end
    end
    return total, own
end

local function removeDropIfEmpty(drop)
    if next(drop.inv.items) ~= nil then
        return
    end
    drops[drop.id] = nil
    inventories[drop.id] = nil
    forgetUids(drop.id)
    for src, id in pairs(openSecondary) do
        if id == drop.id then
            openSecondary[src] = nil
            sync(src)
        end
    end
    broadcastDrops()
end

local function resolve(src, kind)
    if kind == 'player' then
        return playerInventory(src)
    end
    local id = openSecondary[src]
    if not id then
        return nil
    end
    local drop = dropInRange(src, id)
    if not drop then
        openSecondary[src] = nil
        return nil
    end
    return drop.inv, drop
end

local function equip(src, inv, slot, item, def)
    if weaponsBlocked[src] and next(weaponsBlocked[src]) then
        return false, 'weapons_blocked'
    end
    local eq = equipped[src]
    if eq and eq.uid == item.metadata.uid then
        holster(src)
        return true
    end
    holster(src)
    local ped = GetPlayerPed(src)
    if ped == 0 then
        return false, 'no_ped'
    end
    local ammo = util.toInteger(item.metadata.ammo) or 0
    if cfg.InfiniteAmmo and def.ammo and ammo < cfg.MaxWeaponAmmo and inv:count(def.ammo) > 0 then
        ammo = cfg.MaxWeaponAmmo
        item.metadata.ammo = ammo
        inv:touch()
    end
    GiveWeaponToPed(ped, def.weaponHash, 0, false, true)
    SetPedAmmo(ped, def.weaponHash, ammo)
    SetCurrentPedWeapon(ped, def.weaponHash, true)
    equipped[src] = { uid = item.metadata.uid, hash = def.weaponHash, name = item.name }
    TriggerClientEvent('mp_inventory:equipped', src, { hash = def.weaponHash, ammo = ammo, name = item.name })
    return true
end

local function loadAmmo(src, inv, slot, item)
    local eq = equipped[src]
    if not eq then
        return false, 'no_weapon_equipped'
    end
    local wslot, weapon = inv:findUid(eq.uid)
    if not weapon then
        return false, 'no_weapon_equipped'
    end
    if defs[weapon.name].ammo ~= item.name then
        return false, 'wrong_ammo'
    end
    local current = util.toInteger(weapon.metadata.ammo) or 0
    local take = cfg.InfiniteAmmo and (cfg.MaxWeaponAmmo - current) or math.min(cfg.MaxWeaponAmmo - current, item.count)
    if take <= 0 then
        return false, 'weapon_full'
    end
    if not cfg.InfiniteAmmo then
        inv:removeFromSlot(slot, take)
    end
    weapon.metadata.ammo = current + take
    inv:touch()
    local ped = GetPlayerPed(src)
    if ped ~= 0 then
        SetPedAmmo(ped, eq.hash, weapon.metadata.ammo)
    end
    TriggerClientEvent(
        'mp_inventory:equipped',
        src,
        { hash = eq.hash, ammo = weapon.metadata.ammo, name = weapon.name }
    )
    return true, wslot
end

local function useItem(src, slot)
    local inv = playerInventory(src)
    if not inv then
        return false, 'inventory_unavailable'
    end
    local now = GetGameTimer()
    if lastUse[src] and now - lastUse[src] < cfg.UseCooldown then
        return false, 'cooldown'
    end
    lastUse[src] = now

    local item = inv:get(slot)
    if not item then
        return false, 'empty_slot'
    end
    local def = defs[item.name]
    if def.weapon then
        return equip(src, inv, slot, item, def)
    end

    local custom = useHandlers[item.name]
    if custom then
        local snapshot = util.deepCopy(item)
        local ok, consume = pcall(custom.fn, src, snapshot, slot)
        if not ok then
            print(('^1[mp_inventory] use handler for %s failed: %s^7'):format(item.name, tostring(consume)))
            return false, 'use_failed'
        end
        if consume then
            local current = inv:get(slot)
            if
                not current
                or current.name ~= snapshot.name
                or not util.deepEqual(current.metadata, snapshot.metadata)
            then
                return false, 'item_moved'
            end
            inv:removeFromSlot(slot, 1)
        end
        changed(src)
        return true
    end

    local use = def.use
    if not use then
        return false, 'not_usable'
    end
    if use.type == 'ammo' then
        local ok, err = loadAmmo(src, inv, slot, item)
        if ok then
            changed(src)
        end
        return ok, err
    end
    local ped = GetPlayerPed(src)
    if ped == 0 then
        return false, 'no_ped'
    end
    if use.type == 'heal' then
        inv:removeFromSlot(slot, 1)
        TriggerClientEvent('mp_inventory:effect', src, { type = 'heal', amount = use.amount })
    elseif use.type == 'armor' then
        inv:removeFromSlot(slot, 1)
        SetPedArmour(ped, math.min(use.amount or 100, 100))
    elseif use.type == 'shield' then
        if shielding[src] then
            return false, 'busy'
        end
        local cap = math.min(use.max or 100, 100)
        local hurt = use.heal == true and GetEntityHealth(ped) < GetEntityMaxHealth(ped)
        if GetPedArmour(ped) >= cap and not hurt then
            return false, 'shield_full'
        end
        if GetEntityHealth(ped) <= 100 then
            return false, 'dead'
        end
        local token = {}
        local name = item.name
        local duration = math.max(0, math.min(use.time or 0, 10000))
        shielding[src] = token
        TriggerClientEvent('mp_inventory:effect', src, { type = 'shield', duration = duration, prop = use.prop })
        SetTimeout(duration, function()
            if shielding[src] ~= token then
                return
            end
            shielding[src] = nil
            local current = playerInventory(src)
            local target = GetPlayerPed(src)
            if current ~= inv or target == 0 or GetEntityHealth(target) <= 100 then
                return
            end
            if not inv:removeItem(name, 1) then
                return
            end
            SetPedArmour(target, math.min(cap, GetPedArmour(target) + (use.amount or 0)))
            if use.heal == true then
                TriggerClientEvent('mp_inventory:effect', src, { type = 'heal', amount = 200 })
            end
            changed(src)
        end)
        return true
    else
        return false, 'not_usable'
    end
    changed(src)
    return true
end

MP.callback.register('mp_inventory:open', { rate = { 5, 2 } }, function(src)
    local inv = playerInventory(src)
    if not inv then
        return false, 'inventory_unavailable'
    end
    local drop = nearestDrop(src, cfg.InteractDistance)
    openSecondary[src] = drop and drop.id or nil
    return true, { inventory = inv:snapshot(), secondary = drop and drop.inv:snapshot() or nil }
end)

MP.net.on('mp_inventory:close', { rate = { 5, 2 } }, function(src)
    openSecondary[src] = nil
end)

MP.callback.register('mp_inventory:move', {
    rate = { 12, 6 },
    schema = { KIND, SLOT, KIND, SLOT, COUNT },
}, function(src, fromKind, fromSlot, toKind, toSlot, count)
    local from, fromDrop = resolve(src, fromKind)
    local to, toDrop = resolve(src, toKind)
    if not from or not to then
        sync(src)
        return false, 'inventory_unavailable'
    end
    local ok, err = InventoryCore.move(from, fromSlot, to, toSlot, count)
    if not ok then
        return false, err
    end
    local crossing = from ~= to
    changed(src, crossing)
    local drop = fromDrop or toDrop
    if drop then
        syncViewers(drop.id)
        removeDropIfEmpty(drop)
    end
    return true
end)

MP.callback.register('mp_inventory:use', { rate = { 6, 3 }, schema = { SLOT } }, function(src, slot)
    return useItem(src, slot)
end)

MP.callback.register('mp_inventory:give', {
    rate = { 4, 1 },
    schema = { SLOT, COUNT, S.int(1, 65535) },
}, function(src, slot, count, target)
    if target == src then
        return false, 'invalid_target'
    end
    local inv = playerInventory(src)
    local targetInv = playerInventory(target)
    if not inv or not targetInv then
        return false, 'target_unavailable'
    end
    local a, b = GetPlayerPed(src), GetPlayerPed(target)
    if a == 0 or b == 0 or GetPlayerRoutingBucket(src) ~= GetPlayerRoutingBucket(target) then
        return false, 'target_unavailable'
    end
    if #(GetEntityCoords(a) - GetEntityCoords(b)) > cfg.GiveDistance then
        return false, 'too_far'
    end
    local item = inv:get(slot)
    if not item then
        return false, 'empty_slot'
    end
    local name = item.name
    if kitItems[name] then
        return false, 'not_giveable'
    end
    local ok, err = InventoryCore.transfer(inv, slot, targetInv, count)
    if not ok then
        return false, err
    end
    indexUids(targetInv)
    base:Audit(
        src,
        'inventory.give',
        targetInv.accountId,
        { from = inv.accountId, item = name, count = count or 'all' }
    )
    changed(src, true)
    changed(target)
    MP.reply(target, ('You received %s.'):format(defs[name].label), 'info')
    return true
end)

MP.net.on('mp_inventory:ammo', { rate = { 4, 1 }, schema = { S.int(0, 100000) } }, function(src, ammo)
    local eq = equipped[src]
    local inv = playerInventory(src)
    if not eq or not inv then
        return
    end
    local _, weapon = inv:findUid(eq.uid)
    if not weapon then
        return
    end
    local stored = util.toInteger(weapon.metadata.ammo) or 0
    if ammo > stored then
        MP.reportViolation(src, 'ammo_increase', { weapon = weapon.name, stored = stored, reported = ammo }, 2)
        return
    end
    if ammo < stored then
        weapon.metadata.ammo = ammo
        inv:touch()
    end
    local ammoItem = defs[weapon.name].ammo
    if cfg.InfiniteAmmo and ammoItem and ammo < (cfg.InfiniteAmmoRefillBelow or 0) and inv:count(ammoItem) > 0 then
        weapon.metadata.ammo = cfg.MaxWeaponAmmo
        inv:touch()
        local ped = GetPlayerPed(src)
        if ped ~= 0 then
            SetPedAmmo(ped, eq.hash, cfg.MaxWeaponAmmo)
        end
        TriggerClientEvent(
            'mp_inventory:equipped',
            src,
            { hash = eq.hash, ammo = cfg.MaxWeaponAmmo, name = weapon.name }
        )
    end
end)

local function authorizeAdmin(actorSrc, permission, targetSrc)
    if not base:HasPermission(actorSrc, permission) then
        return false, 'forbidden'
    end
    if not playerInventory(targetSrc) then
        return false, 'target inventory unavailable'
    end
    return true
end

exports('AddItem', function(src, name, count, metadata)
    local inv = playerInventory(src)
    if not inv then
        return false, 'inventory_unavailable'
    end
    local ok, err = inv:addItem(name, count, metadata)
    if ok then
        indexUids(inv)
        changed(src, true)
    end
    return ok, err
end)

exports('RemoveItem', function(src, name, count)
    local inv = playerInventory(src)
    if not inv then
        return false, 'inventory_unavailable'
    end
    local ok, err = inv:removeItem(name, count)
    if ok then
        changed(src, true)
    end
    return ok, err
end)

exports('GetItemCount', function(src, name)
    local inv = playerInventory(src)
    return inv and inv:count(name) or 0
end)

exports('GetInventory', function(src)
    local inv = playerInventory(src)
    return inv and inv:snapshot() or nil
end)

exports('AdminGiveItem', function(actorSrc, targetSrc, name, count)
    local allowed, why = authorizeAdmin(actorSrc, 'inventory.give', targetSrc)
    if not allowed then
        return false, why
    end
    if not defs[name] then
        return false, 'unknown item'
    end
    if math.type(count) ~= 'integer' or count < 1 or count > 1000 then
        return false, 'invalid count'
    end
    local inv = playerInventory(targetSrc)
    local ok, err = inv:addItem(name, count)
    if not ok then
        return false, err
    end
    indexUids(inv)
    base:Audit(actorSrc, 'inventory.admin_give', inv.accountId, { item = name, count = count })
    changed(targetSrc, true)
    return true
end)

exports('AdminViewInventory', function(actorSrc, targetSrc)
    local allowed, why = authorizeAdmin(actorSrc, 'inventory.view', targetSrc)
    if not allowed then
        return false, why
    end
    return playerInventory(targetSrc):snapshot()
end)

exports('AdminRemoveSlot', function(actorSrc, targetSrc, slot, count)
    local allowed, why = authorizeAdmin(actorSrc, 'inventory.manage', targetSrc)
    if not allowed then
        return false, why
    end
    local inv = playerInventory(targetSrc)
    local item = math.type(slot) == 'integer' and inv:get(slot)
    if not item then
        return false, 'empty slot'
    end
    count = math.type(count) == 'integer' and math.min(math.max(count, 1), item.count) or item.count
    local name = item.name
    local taken = inv:removeFromSlot(slot, count)
    if not taken then
        return false, 'invalid count'
    end
    base:Audit(actorSrc, 'inventory.admin_remove', inv.accountId, { item = name, count = count, slot = slot })
    changed(targetSrc, true)
    return true
end)

exports('AdminClearInventory', function(actorSrc, targetSrc)
    local allowed, why = authorizeAdmin(actorSrc, 'inventory.manage', targetSrc)
    if not allowed then
        return false, why
    end
    local inv = playerInventory(targetSrc)
    local removed = {}
    for slot, item in pairs(inv.items) do
        removed[#removed + 1] = { slot = slot, item = item.name, count = item.count }
    end
    inv.items = {}
    inv:touch()
    base:Audit(actorSrc, 'inventory.admin_clear', inv.accountId, { removed = removed })
    changed(targetSrc, true)
    return true
end)

exports('RegisterUseHandler', function(name, fn)
    if not defs[name] then
        return false
    end
    useHandlers[name] = { fn = fn, resource = GetInvokingResource() }
    return true
end)

exports('SetWeaponsBlocked', function(src, blocked, reason)
    reason = reason or 'default'
    weaponsBlocked[src] = weaponsBlocked[src] or {}
    weaponsBlocked[src][reason] = blocked and true or nil
    if blocked then
        holster(src)
    end
    return true
end)

exports('HolsterWeapon', holster)
exports('EquipFirstWeapon', function(src)
    local inv = playerInventory(src)
    if not inv then
        return false
    end
    holster(src)
    for slot = 1, inv.slots do
        local item = inv:get(slot)
        local def = item and defs[item.name]
        if def and def.weapon then
            local ok = equip(src, inv, slot, item, def)
            if ok then
                changed(src)
            end
            return ok
        end
    end
    return false
end)
exports('EnsureWeapon', function(src)
    local inv = playerInventory(src)
    if not inv then
        return false
    end
    if applyStarterKit(inv) then
        changed(src)
    end
    local ped = GetPlayerPed(src)
    if ped == 0 then
        return false
    end
    local eq = equipped[src]
    local slot, item = nil, nil
    if eq then
        slot, item = inv:findUid(eq.uid)
    end
    if eq and item then
        local ammo = util.toInteger(item.metadata.ammo) or 0
        GiveWeaponToPed(ped, eq.hash, 0, false, true)
        SetPedAmmo(ped, eq.hash, ammo)
        SetCurrentPedWeapon(ped, eq.hash, true)
        TriggerClientEvent('mp_inventory:equipped', src, { hash = eq.hash, ammo = ammo, name = eq.name })
        return true
    end
    for index = 1, inv.slots do
        local entry = inv:get(index)
        local def = entry and defs[entry.name]
        if def and def.weapon then
            local ok = equip(src, inv, index, entry, def)
            if ok then
                changed(src)
            end
            return ok
        end
    end
    return false
end)
exports('GetEquippedWeapon', function(src)
    local eq = equipped[src]
    return eq and eq.hash or nil
end)

exports('Flush', flush)

AddEventHandler('mp:playerLoaded', function(src, accountId)
    if migrated then
        load(src, accountId)
    end
end)

AddEventHandler('mp:playerUnloaded', function(src)
    unload(src)
end)
AddEventHandler('mp:playerRespawning', function(src)
    holster(src)
    shielding[src] = nil
    local inv = playerInventory(src)
    if inv and applyStarterKit(inv) then
        changed(src)
    end
end)

AddEventHandler('mp:playerSpawned', function(src)
    local inv = playerInventory(src)
    if inv and applyStarterKit(inv) then
        changed(src)
    end
end)

AddEventHandler('onResourceStop', function(resource)
    for name, handler in pairs(useHandlers) do
        if handler.resource == resource then
            useHandlers[name] = nil
        end
    end
    if resource ~= MP.resource then
        return
    end
    for id, inv in pairs(inventories) do
        if inv.persistent and inv:isDirty() then
            MySQL.insert(
                'INSERT INTO mp_inventories (id, items) VALUES (?, ?) ON DUPLICATE KEY UPDATE items = VALUES(items)',
                {
                    id,
                    json.encode(inv:serialize()),
                }
            )
        end
    end
end)

AddEventHandler('txAdmin:events:serverShuttingDown', function()
    flush()
end)

CreateThread(function()
    while true do
        Wait(cfg.SaveInterval * 1000)
        flush()
    end
end)

CreateThread(function()
    while true do
        Wait(30000)
        local now = os.time()
        local removed = false
        for id, drop in pairs(drops) do
            if drop.expiresAt <= now then
                drops[id] = nil
                inventories[id] = nil
                forgetUids(id)
                for src, open in pairs(openSecondary) do
                    if open == id then
                        openSecondary[src] = nil
                    end
                end
                removed = true
            end
        end
        if removed then
            broadcastDrops()
        end
    end
end)

CreateThread(function()
    if not MP.awaitBase() then
        return
    end
    local ok, err = base:SchemaReady()
    if not ok then
        print(('^1[mp_inventory] database not ready, inventories disabled: %s^7'):format(tostring(err)))
        return
    end
    migrated = true
    for _, player in ipairs(base:GetLoadedPlayers()) do
        load(player.src, player.accountId)
    end
end)
