local cfg = MPConfig.Inventory
local defs = MPConfig.Items
local ui = MPUI

local isOpen = false
local drops = {}
local weapon = nil
local lastReportedAmmo = nil
local lastInventory = nil
local catalog = nil

local function itemCatalog()
    if catalog then
        return catalog
    end
    catalog = {}
    for name, def in pairs(defs) do
        catalog[name] = {
            label = def.label,
            weight = def.weight,
            stack = def.stack == true,
            description = def.description,
            labelAr = def.labelAr,
            descriptionAr = def.descriptionAr,
            usable = def.use ~= nil or def.weapon ~= nil,
            image = def.image or (name .. '.png'),
        }
    end
    return catalog
end

local function reportAmmo()
    if not weapon then
        return
    end
    local ammo = GetAmmoInPedWeapon(PlayerPedId(), weapon.hash)
    if lastReportedAmmo == nil or ammo < lastReportedAmmo then
        lastReportedAmmo = ammo
        TriggerServerEvent('mp_inventory:ammo', ammo)
    end
end

local function nearbyPlayers()
    local out = {}
    local me = PlayerId()
    local coords = GetEntityCoords(PlayerPedId())
    for _, player in ipairs(GetActivePlayers()) do
        if player ~= me then
            local ped = GetPlayerPed(player)
            if #(GetEntityCoords(ped) - coords) <= cfg.GiveDistance then
                local serverId = GetPlayerServerId(player)
                local entry = GlobalState['mp:id:' .. serverId]
                out[#out + 1] = { serverId = serverId, label = entry and entry.l or tostring(serverId) }
            end
        end
    end
    return out
end

local function showHotbar(active)
    if not lastInventory then
        return
    end
    local items = {}
    for _, item in ipairs(lastInventory.items or {}) do
        if item.slot <= cfg.HotbarSlots then
            items[#items + 1] = item
        end
    end
    ui:Send(
        'inventory',
        'hotbar',
        { items = items, catalog = itemCatalog(), imagePath = cfg.ImagePath, active = active }
    )
end

local function inJail()
    return GetResourceState('mp_jail') == 'started' and exports.mp_jail:IsInJailScene() == true
end

local function close()
    if not isOpen then
        return
    end
    isOpen = false
    ui:Close('inventory')
    TriggerServerEvent('mp_inventory:close')
end

local function open()
    if isOpen or IsPauseMenuActive() or IsEntityDead(PlayerPedId()) or inJail() then
        return
    end
    if ui:HasFocus() then
        return
    end
    local ok, data = MP.callback.await('mp_inventory:open')
    if not ok then
        MP.notify('Inventory unavailable right now.', 'error')
        return
    end
    isOpen = true
    lastInventory = data.inventory
    data.items = itemCatalog()
    data.nearby = nearbyPlayers()
    data.imagePath = cfg.ImagePath
    ui:Open('inventory', data, { focus = true, cursor = true })
end

local handlers = {}

function handlers.move(data)
    return { MP.callback.await('mp_inventory:move', data.fromKind, data.fromSlot, data.toKind, data.toSlot, data.count) }
end

function handlers.use(data)
    reportAmmo()
    return { MP.callback.await('mp_inventory:use', data.slot) }
end

function handlers.give(data)
    reportAmmo()
    return { MP.callback.await('mp_inventory:give', data.slot, data.count, data.target) }
end

function handlers.nearby()
    return { true, nearbyPlayers() }
end

function handlers.close()
    close()
    return { true }
end

handlers.escape = handlers.close

local function registerApp()
    ui:Register('inventory', function(action, data)
        local handler = handlers[action]
        if not handler then
            return { false, 'unknown_action' }
        end
        return handler(type(data) == 'table' and data or {})
    end)
end

registerApp()

RegisterNetEvent('mp_inventory:update', function(data)
    if type(data) ~= 'table' then
        return
    end
    if data.inventory then
        lastInventory = data.inventory
    end
    if isOpen then
        ui:Send('inventory', 'update', data)
    end
end)

RegisterNetEvent('mp_inventory:drops', function(list)
    drops = type(list) == 'table' and list or {}
end)

RegisterNetEvent('mp_inventory:equipped', function(data)
    if type(data) == 'table' and data.hash then
        weapon = { hash = data.hash, name = data.name }
        lastReportedAmmo = tonumber(data.ammo)
    else
        weapon = nil
        lastReportedAmmo = nil
    end
end)

local shieldProp = nil

local function clearShieldProp()
    if shieldProp and DoesEntityExist(shieldProp) then
        DetachEntity(shieldProp, true, false)
        DeleteEntity(shieldProp)
    end
    shieldProp = nil
end

RegisterNetEvent('mp_inventory:effect', function(data)
    if type(data) ~= 'table' then
        return
    end
    local ped = PlayerPedId()
    if data.type == 'heal' and not IsEntityDead(ped) then
        local amount = math.min(tonumber(data.amount) or 0, 200)
        SetEntityHealth(ped, math.min(GetEntityMaxHealth(ped), GetEntityHealth(ped) + amount))
    elseif data.type == 'shield' and not IsEntityDead(ped) then
        local duration = math.min(tonumber(data.duration) or 0, 10000)
        if duration <= 0 then
            return
        end
        local propName = type(data.prop) == 'string' and data.prop or nil
        local attach = propName and MPConfig.Inventory.ShieldProps and MPConfig.Inventory.ShieldProps[propName] or nil
        CreateThread(function()
            local dict = 'mp_player_intdrink'
            RequestAnimDict(dict)
            local deadline = GetGameTimer() + 1500
            while not HasAnimDictLoaded(dict) and GetGameTimer() < deadline do
                Wait(0)
            end
            if not HasAnimDictLoaded(dict) then
                return
            end
            local actor = PlayerPedId()
            clearShieldProp()
            if attach then
                local model = joaat(propName)
                if IsModelInCdimage(model) then
                    RequestModel(model)
                    local modelDeadline = GetGameTimer() + 1500
                    while not HasModelLoaded(model) and GetGameTimer() < modelDeadline do
                        Wait(0)
                    end
                    if HasModelLoaded(model) then
                        local at = GetEntityCoords(actor)
                        local object = CreateObject(model, at.x, at.y, at.z + 0.2, true, true, false)
                        SetEntityCollision(object, false, false)
                        AttachEntityToEntity(
                            object,
                            actor,
                            GetPedBoneIndex(actor, attach.bone or 18905),
                            attach.pos[1],
                            attach.pos[2],
                            attach.pos[3],
                            attach.rot[1],
                            attach.rot[2],
                            attach.rot[3],
                            true,
                            true,
                            false,
                            true,
                            1,
                            true
                        )
                        SetModelAsNoLongerNeeded(model)
                        shieldProp = object
                    end
                end
            end
            TaskPlayAnim(actor, dict, 'loop_bottle', 4.0, -4.0, duration, 49, 0.0, false, false, false)
            local finish = GetGameTimer() + duration
            local alive = true
            while GetGameTimer() < finish do
                if IsEntityDead(PlayerPedId()) then
                    alive = false
                    break
                end
                ui:Send('inventory', 'sound', { name = 'gulp' })
                Wait(math.max(0, math.min(650, finish - GetGameTimer())))
            end
            StopAnimTask(PlayerPedId(), dict, 'loop_bottle', 2.0)
            RemoveAnimDict(dict)
            clearShieldProp()
            if alive then
                ui:Send('inventory', 'sound', { name = 'shield' })
            end
        end)
    end
end)

AddEventHandler('onResourceStop', function(resource)
    if resource == GetCurrentResourceName() then
        clearShieldProp()
    end
end)

exports('Close', close)

exports('Open', function()
    CreateThread(open)
end)

RegisterCommand('+mp_inv', function()
    if isOpen then
        close()
    else
        open()
    end
end, false)
RegisterCommand('-mp_inv', function() end, false)
RegisterKeyMapping('+mp_inv', 'Open inventory', 'keyboard', 'TAB')

local hotbarBusy = false

local function useHotbar(slot)
    if hotbarBusy or isOpen or ui:HasFocus() or IsPauseMenuActive() or IsEntityDead(PlayerPedId()) or inJail() then
        return
    end
    hotbarBusy = true
    showHotbar(slot)
    reportAmmo()
    local ok, err = MP.callback.await('mp_inventory:use', slot)
    if not ok and err ~= 'empty_slot' and err ~= 'cooldown' then
        MP.notify(('Cannot use slot %d (%s)'):format(slot, tostring(err)), 'error', 2500)
    end
    showHotbar(slot)
    hotbarBusy = false
end

for slot = 1, cfg.HotbarSlots do
    RegisterCommand('+mp_hotbar' .. slot, function()
        CreateThread(function()
            useHotbar(slot)
        end)
    end, false)
    RegisterCommand('-mp_hotbar' .. slot, function() end, false)
    RegisterKeyMapping('+mp_hotbar' .. slot, ('Use hotbar slot %d'):format(slot), 'keyboard', tostring(slot))
end

CreateThread(function()
    while true do
        if weapon then
            reportAmmo()
            Wait(1500)
        else
            Wait(1000)
        end
    end
end)

CreateThread(function()
    while true do
        local sleep = 750
        if #drops > 0 and not isOpen then
            local coords = GetEntityCoords(PlayerPedId())
            for _, drop in ipairs(drops) do
                local distance = #(vector3(drop.x, drop.y, drop.z) - coords)
                if distance <= cfg.DropRenderDistance then
                    sleep = 0
                    DrawMarker(
                        2,
                        drop.x,
                        drop.y,
                        drop.z + 0.3,
                        0.0,
                        0.0,
                        0.0,
                        0.0,
                        180.0,
                        0.0,
                        0.18,
                        0.18,
                        0.18,
                        91,
                        140,
                        255,
                        160,
                        false,
                        true,
                        2,
                        false,
                        nil,
                        nil,
                        false
                    )
                    if distance <= cfg.InteractDistance - 0.5 then
                        MP.drawText2D('[E] Open drop', 0.5, 0.82, 0.38)
                        if IsControlJustReleased(0, 38) then
                            open()
                        end
                    end
                end
            end
        end
        Wait(sleep)
    end
end)

AddEventHandler('onResourceStop', function(resource)
    if resource == GetCurrentResourceName() and isOpen then
        ui:Close('inventory')
    end
end)
