local cfg = MPConfig.Identity.Overhead
local KEY_PREFIX = 'mp:id:'
local ENABLED_KEY = 'mp:ovh:enabled'
local HEAD_BONE = 31086

local labels = {}
local staffMode = false
local visible = {}
local nuiReady = false
local sentStyles = {}
local tagsShown = false

RegisterNUICallback('ready', function(_, cb)
    nuiReady = true
    sentStyles = {}
    cb({ ok = true })
end)

local function syncStyle(serverId, entry)
    if not nuiReady then
        return
    end
    if sentStyles[serverId] == entry then
        return
    end
    sentStyles[serverId] = entry
    if entry then
        SendNUIMessage({
            t = 's',
            id = serverId,
            d = {
                o = staffMode or nil,
                n = entry.n,
                l = entry.l,
                c = entry.c,
                f = entry.f,
                b = entry.b,
                p = entry.p,
                s = entry.s,
            },
        })
    else
        SendNUIMessage({ t = 'x', id = serverId })
    end
end
local globalEnabled = true
local settings = { show = true, showOwn = false, scale = 1.0 }

AddStateBagChangeHandler(nil, 'global', function(_, key, value)
    if key == ENABLED_KEY then
        globalEnabled = value ~= false
        return
    end
    if key:sub(1, #KEY_PREFIX) == KEY_PREFIX then
        local serverId = tonumber(key:sub(#KEY_PREFIX + 1))
        if serverId then
            labels[serverId] = value
            syncStyle(serverId, value)
        end
    end
end)

local function readSettings()
    if GetResourceState('mp_base') ~= 'started' then
        return
    end
    local show = exports.mp_base:GetSetting('showOverheadIds')
    local own = exports.mp_base:GetSetting('showOwnId')
    local scale = exports.mp_base:GetSetting('overheadScale')
    settings.show = show ~= false
    settings.showOwn = own == true
    settings.scale = tonumber(scale) or 1.0
end

AddEventHandler('mp:client:session', readSettings)
AddEventHandler('mp:client:settingChanged', readSettings)

RegisterNetEvent('mp_identity:staffMode', function(enabled)
    staffMode = enabled == true
    sentStyles = {}
end)

local function refreshLabels()
    globalEnabled = GlobalState[ENABLED_KEY] ~= false
    for _, player in ipairs(GetActivePlayers()) do
        local serverId = GetPlayerServerId(player)
        if labels[serverId] == nil then
            labels[serverId] = GlobalState[KEY_PREFIX .. serverId]
        end
        if labels[serverId] then
            syncStyle(serverId, labels[serverId])
        end
    end
end

local function scan()
    local list = {}
    if not staffMode and (not globalEnabled or not settings.show) then
        return list
    end
    if IsPauseMenuActive() then
        return list
    end

    local me = PlayerId()
    local own = labels[GetPlayerServerId(me)]
    if own and own.h and not staffMode then
        return list
    end

    local myPed = PlayerPedId()
    local myCoords = GetEntityCoords(myPed)
    local maxDistance = staffMode and cfg.StaffDistance or cfg.Distance

    for _, player in ipairs(GetActivePlayers()) do
        local entry = labels[GetPlayerServerId(player)]
        local isMe = player == me
        if entry and (not entry.h or staffMode) and (not isMe or settings.showOwn) then
            local ped = GetPlayerPed(player)
            if ped ~= 0 and DoesEntityExist(ped) and (staffMode or IsEntityVisible(ped)) then
                local distance = #(GetEntityCoords(ped) - myCoords)
                if distance <= maxDistance then
                    local seen = isMe
                        or staffMode
                        or not cfg.RequireLineOfSight
                        or HasEntityClearLosToEntity(myPed, ped, 17)
                    if seen then
                        list[#list + 1] = {
                            ped = ped,
                            id = GetPlayerServerId(player),
                            distance = distance,
                            maxDistance = maxDistance,
                        }
                    end
                end
            end
        end
    end
    return list
end

local function project(item)
    local pos = GetPedBoneCoords(item.ped, HEAD_BONE, 0.0, 0.0, 0.0)
    local onScreen, x, y = GetScreenCoordFromWorldCoord(pos.x, pos.y, pos.z + cfg.HeightOffset)
    if not onScreen then
        return nil
    end
    if staffMode then
        return {
            item.id,
            math.floor(x * 2000 + 0.5) / 2000,
            math.floor(y * 2000 + 0.5) / 2000,
            math.floor(cfg.Scale * settings.scale / 0.32 * 100) / 100,
            1,
        }
    end
    local falloff = math.max(0.55, 1.0 - item.distance / (item.maxDistance * 1.6))
    local size = cfg.Scale * settings.scale * falloff / 0.32
    local alpha = math.min(1.0, math.max(0.35, 1.25 - item.distance / item.maxDistance))
    return {
        item.id,
        math.floor(x * 2000 + 0.5) / 2000,
        math.floor(y * 2000 + 0.5) / 2000,
        math.floor(size * 100) / 100,
        math.floor(alpha * 100) / 100,
    }
end

CreateThread(function()
    readSettings()
    refreshLabels()
    local nextRefresh = 0
    while true do
        if GetGameTimer() > nextRefresh then
            refreshLabels()
            nextRefresh = GetGameTimer() + 5000
        end
        visible = scan()
        Wait(cfg.ScanInterval)
    end
end)

local function sameFrame(a, b)
    if not b or #a ~= #b then
        return false
    end
    for i = 1, #a do
        local x, y = a[i], b[i]
        if x[1] ~= y[1] or x[2] ~= y[2] or x[3] ~= y[3] or x[4] ~= y[4] or x[5] ~= y[5] then
            return false
        end
    end
    return true
end

CreateThread(function()
    local last = nil
    while true do
        local list = visible
        if #list == 0 or not nuiReady then
            if tagsShown and nuiReady then
                SendNUIMessage({ t = 'f', l = {} })
                tagsShown = false
                last = nil
            end
            Wait(250)
        else
            local frame = {}
            for i = 1, #list do
                local item = list[i]
                if DoesEntityExist(item.ped) then
                    local entry = labels[item.id]
                    if entry and sentStyles[item.id] ~= entry then
                        syncStyle(item.id, entry)
                    end
                    local point = project(item)
                    if point then
                        frame[#frame + 1] = point
                    end
                end
            end
            if not sameFrame(frame, last) then
                SendNUIMessage({ t = 'f', l = frame })
                last = frame
            end
            tagsShown = true
            Wait(0)
        end
    end
end)
