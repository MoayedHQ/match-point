InventoryCore = {}

local util = MP.util
local Inventory = {}
Inventory.__index = Inventory

local uidCounter = 0

function InventoryCore.uid()
    uidCounter = (uidCounter + 1) % 0xFFFFFF
    return ('%x%06x%04x'):format(os.time(), uidCounter, math.random(0, 0xFFFF))
end

local function isPositiveInt(n)
    return math.type(n) == 'integer' and n > 0
end

function InventoryCore.new(id, kind, slots, maxWeight, entries, defs)
    local self = setmetatable({
        id = id,
        kind = kind,
        slots = slots,
        maxWeight = maxWeight,
        defs = defs,
        items = {},
        version = 0,
        savedVersion = 0,
    }, Inventory)
    local rejected = {}
    for _, entry in ipairs(entries or {}) do
        local slot = util.toInteger(entry.slot)
        local count = util.toInteger(entry.count)
        local def = type(entry.name) == 'string' and defs[entry.name]
        if not def or not slot or slot < 1 or slot > slots or self.items[slot] or not count or count < 1 then
            rejected[#rejected + 1] = entry
        else
            local metadata = type(entry.metadata) == 'table' and util.deepCopy(entry.metadata) or {}
            if not def.stack then
                count = 1
                if metadata.uid == nil then
                    metadata.uid = InventoryCore.uid()
                end
            elseif def.max and count > def.max then
                count = def.max
            end
            self.items[slot] = { slot = slot, name = entry.name, count = count, metadata = metadata }
        end
    end
    return self, rejected
end

function Inventory:touch()
    self.version = self.version + 1
end

function Inventory:isDirty()
    return self.version ~= self.savedVersion
end

function Inventory:def(name)
    return self.defs[name]
end

function Inventory:maxStack(name)
    local def = self.defs[name]
    if not def or not def.stack then
        return 1
    end
    return def.max or 2147483647
end

function Inventory:itemWeight(name, count)
    local def = self.defs[name]
    return def and (def.weight or 0) * count or 0
end

function Inventory:weight()
    local total = 0
    for _, item in pairs(self.items) do
        total = total + self:itemWeight(item.name, item.count)
    end
    return total
end

function Inventory:get(slot)
    return self.items[slot]
end

function Inventory:findUid(uid)
    if uid == nil then
        return nil
    end
    for slot, item in pairs(self.items) do
        if item.metadata.uid == uid then
            return slot, item
        end
    end
    return nil
end

function Inventory:count(name)
    local total = 0
    for _, item in pairs(self.items) do
        if item.name == name then
            total = total + item.count
        end
    end
    return total
end

function Inventory:firstEmpty()
    for slot = 1, self.slots do
        if not self.items[slot] then
            return slot
        end
    end
    return nil
end

local function stackable(self, item, name, metadata)
    local def = self.defs[name]
    return def and def.stack and item.name == name and util.deepEqual(item.metadata, metadata or {})
end

function Inventory:plan(name, count, metadata)
    local def = self.defs[name]
    if not def then
        return nil, 'unknown_item'
    end
    if not isPositiveInt(count) then
        return nil, 'invalid_count'
    end
    if self:weight() + self:itemWeight(name, count) > self.maxWeight then
        return nil, 'too_heavy'
    end
    local plan, remaining, maxStack = {}, count, self:maxStack(name)
    if def.stack then
        for slot = 1, self.slots do
            local item = self.items[slot]
            if remaining > 0 and item and stackable(self, item, name, metadata) and item.count < maxStack then
                local add = math.min(maxStack - item.count, remaining)
                plan[#plan + 1] = { slot = slot, add = add }
                remaining = remaining - add
            end
        end
    end
    for slot = 1, self.slots do
        if remaining <= 0 then
            break
        end
        if not self.items[slot] then
            local add = math.min(maxStack, remaining)
            plan[#plan + 1] = { slot = slot, add = add, new = true }
            remaining = remaining - add
        end
    end
    if remaining > 0 then
        return nil, 'no_space'
    end
    return plan
end

function Inventory:canCarry(name, count, metadata)
    local plan, err = self:plan(name, count, metadata)
    return plan ~= nil, err
end

function Inventory:addItem(name, count, metadata)
    metadata = type(metadata) == 'table' and util.deepCopy(metadata) or {}
    local plan, err = self:plan(name, count, metadata)
    if not plan then
        return false, err
    end
    local def = self.defs[name]
    local added = {}
    for _, step in ipairs(plan) do
        if step.new then
            local meta = util.deepCopy(metadata)
            if not def.stack and meta.uid == nil then
                meta.uid = InventoryCore.uid()
            end
            self.items[step.slot] = { slot = step.slot, name = name, count = step.add, metadata = meta }
        else
            self.items[step.slot].count = self.items[step.slot].count + step.add
        end
        added[#added + 1] = step.slot
    end
    self:touch()
    return true, added
end

function Inventory:removeFromSlot(slot, count)
    local item = self.items[slot]
    if not item then
        return nil, 'empty_slot'
    end
    count = count or item.count
    if not isPositiveInt(count) or count > item.count then
        return nil, 'invalid_count'
    end
    local taken = { name = item.name, count = count, metadata = util.deepCopy(item.metadata) }
    if count == item.count then
        self.items[slot] = nil
    else
        item.count = item.count - count
    end
    self:touch()
    return taken
end

function Inventory:removeItem(name, count)
    if not isPositiveInt(count) then
        return false, 'invalid_count'
    end
    if self:count(name) < count then
        return false, 'not_enough'
    end
    local remaining = count
    for slot = self.slots, 1, -1 do
        local item = self.items[slot]
        if remaining > 0 and item and item.name == name then
            local take = math.min(item.count, remaining)
            if take == item.count then
                self.items[slot] = nil
            else
                item.count = item.count - take
            end
            remaining = remaining - take
        end
    end
    self:touch()
    return true
end

function Inventory:snapshot()
    local list = {}
    for slot = 1, self.slots do
        local item = self.items[slot]
        if item then
            local metadata = {}
            for k, v in pairs(item.metadata) do
                if type(k) == 'string' and k:sub(1, 1) ~= '_' then
                    metadata[k] = v
                end
            end
            list[#list + 1] = { slot = slot, name = item.name, count = item.count, metadata = metadata }
        end
    end
    return {
        id = self.id,
        kind = self.kind,
        slots = self.slots,
        maxWeight = self.maxWeight,
        weight = self:weight(),
        items = list,
    }
end

function Inventory:serialize()
    local list = {}
    for slot = 1, self.slots do
        local item = self.items[slot]
        if item then
            list[#list + 1] = { slot = slot, name = item.name, count = item.count, metadata = item.metadata }
        end
    end
    return list
end

local function validSlot(inv, slot)
    return math.type(slot) == 'integer' and slot >= 1 and slot <= inv.slots
end

function InventoryCore.move(from, fromSlot, to, toSlot, count)
    if not validSlot(from, fromSlot) or not validSlot(to, toSlot) then
        return false, 'invalid_slot'
    end
    local source = from.items[fromSlot]
    if not source then
        return false, 'empty_slot'
    end
    count = count or source.count
    if not isPositiveInt(count) or count > source.count then
        return false, 'invalid_count'
    end
    if from == to and fromSlot == toSlot then
        return false, 'same_slot'
    end

    local target = to.items[toSlot]
    local crossing = from ~= to

    if not target then
        if crossing and to:weight() + to:itemWeight(source.name, count) > to.maxWeight then
            return false, 'too_heavy'
        end
        if count > to:maxStack(source.name) then
            return false, 'stack_limit'
        end
        local metadata = util.deepCopy(source.metadata)
        if count == source.count then
            from.items[fromSlot] = nil
        else
            source.count = source.count - count
        end
        to.items[toSlot] = { slot = toSlot, name = source.name, count = count, metadata = metadata }
    elseif stackable(to, target, source.name, source.metadata) then
        local space = to:maxStack(source.name) - target.count
        if space <= 0 then
            return false, 'stack_full'
        end
        local moved = math.min(space, count)
        if crossing and to:weight() + to:itemWeight(source.name, moved) > to.maxWeight then
            return false, 'too_heavy'
        end
        target.count = target.count + moved
        if moved == source.count then
            from.items[fromSlot] = nil
        else
            source.count = source.count - moved
        end
    else
        if count ~= source.count then
            return false, 'slot_occupied'
        end
        if crossing then
            local sourceWeight = from:itemWeight(source.name, source.count)
            local targetWeight = to:itemWeight(target.name, target.count)
            if to:weight() - targetWeight + sourceWeight > to.maxWeight then
                return false, 'too_heavy'
            end
            if from:weight() - sourceWeight + targetWeight > from.maxWeight then
                return false, 'too_heavy'
            end
        end
        from.items[fromSlot], to.items[toSlot] = target, source
        target.slot, source.slot = fromSlot, toSlot
    end

    from:touch()
    if crossing then
        to:touch()
    end
    return true
end

function InventoryCore.transfer(from, fromSlot, to, count)
    local source = from.items[fromSlot]
    if not source then
        return false, 'empty_slot'
    end
    count = count or source.count
    if not isPositiveInt(count) or count > source.count then
        return false, 'invalid_count'
    end
    local ok, err = to:canCarry(source.name, count, source.metadata)
    if not ok then
        return false, err
    end
    local taken = from:removeFromSlot(fromSlot, count)
    local added, addErr = to:addItem(taken.name, taken.count, taken.metadata)
    if not added then
        error(('transfer invariant violated: %s'):format(tostring(addErr)))
    end
    return true
end
