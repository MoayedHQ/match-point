local cfg = MPConfig.World
local weatherCfg = MPConfig.Weather

local KVP_KEY = 'mp:world'
local STATE_KEY = 'mp:world'

local validWeather = {}
for _, name in ipairs(weatherCfg.Types) do
    validWeather[name] = true
end

local state

local function currentMinutes()
    if state.freeze then
        return state.base
    end
    local elapsed = math.max(0, os.time() - state.stamp)
    return (state.base + elapsed * weatherCfg.MinutesPerSecond) % 1440
end

local function publish()
    GlobalState[STATE_KEY] = {
        base = state.base,
        stamp = state.stamp,
        freeze = state.freeze,
        weather = state.weather,
        rate = weatherCfg.MinutesPerSecond,
    }
    SetResourceKvp(KVP_KEY, json.encode(state))
end

local function snapshot()
    local minutes = math.floor(currentMinutes())
    return {
        hour = minutes // 60,
        minute = minutes % 60,
        weather = state.weather,
        freeze = state.freeze,
        types = weatherCfg.Types,
    }
end

local function load()
    local raw = GetResourceKvpString(KVP_KEY)
    local saved = raw and json.decode(raw)
    local d = weatherCfg.Default
    if type(saved) == 'table' and type(saved.base) == 'number' and validWeather[saved.weather] then
        state = {
            base = saved.base % 1440,
            stamp = tonumber(saved.stamp) or os.time(),
            freeze = saved.freeze == true,
            weather = saved.weather,
        }
    else
        state = { base = d.hour * 60 + d.minute, stamp = os.time(), freeze = d.freeze == true, weather = d.weather }
    end
    if not state.freeze then
        state.base = currentMinutes()
        state.stamp = os.time()
    end
    publish()
end

local function setWorld(patch)
    if type(patch) ~= 'table' then
        return false, 'invalid'
    end
    local minutes = currentMinutes()
    if patch.hour ~= nil or patch.minute ~= nil then
        local hour = math.tointeger(patch.hour) or math.floor(minutes / 60)
        local minute = math.tointeger(patch.minute) or 0
        if hour < 0 or hour > 23 or minute < 0 or minute > 59 then
            return false, 'invalid time'
        end
        minutes = hour * 60 + minute
    end
    if patch.weather ~= nil then
        if not validWeather[patch.weather] then
            return false, 'invalid weather'
        end
        state.weather = patch.weather
    end
    if patch.freeze ~= nil then
        state.freeze = patch.freeze == true
    end
    state.base = minutes
    state.stamp = os.time()
    publish()
    return true, snapshot()
end

exports('GetWorld', snapshot)
exports('SetWorld', setWorld)

CreateThread(function()
    load()
    if not cfg.DisablePopulationServerSide then
        return
    end
    local emptied = { [0] = true }
    SetRoutingBucketPopulationEnabled(0, false)
    while true do
        for _, player in ipairs(GetPlayers()) do
            local bucket = GetPlayerRoutingBucket(player)
            if not emptied[bucket] then
                emptied[bucket] = true
                SetRoutingBucketPopulationEnabled(bucket, false)
            end
        end
        Wait(1000)
    end
end)

local lobby = MPConfig.Lobby

local ring = lobby.FightRing
local UNARMED = joaat('WEAPON_UNARMED')

local function insideRing(coords)
    if not ring or not ring.Enabled then
        return false
    end
    local dz = coords.z - lobby.Center.z
    return math.abs(coords.x - (lobby.Center.x + ring.Offset[1])) <= ring.HalfSize + 0.75
        and math.abs(coords.y - (lobby.Center.y + ring.Offset[2])) <= ring.HalfSize + 0.75
        and dz >= ring.MinZ - 0.5
        and dz <= ring.MaxZ
end

local function ringHit(coords, data)
    if type(data) ~= 'table' or data.weaponType ~= UNARMED or not insideRing(coords) then
        return false
    end
    local target = data.hitGlobalId and NetworkGetEntityFromNetworkId(data.hitGlobalId) or 0
    if target == 0 or not DoesEntityExist(target) or not IsPedAPlayer(target) then
        return false
    end
    return insideRing(GetEntityCoords(target))
end

local function inLobby(coords)
    return math.abs(coords.x - lobby.Center.x) <= lobby.HalfExtent
        and math.abs(coords.y - lobby.Center.y) <= lobby.HalfExtent
end

AddEventHandler('weaponDamageEvent', function(sender, data)
    if not lobby.BlockCombat then
        return
    end
    local src = tonumber(sender)
    if not src then
        return
    end
    local ped = GetPlayerPed(src)
    if ped == 0 then
        return
    end
    local coords = GetEntityCoords(ped)
    if inLobby(coords) then
        if not ringHit(coords, data) then
            CancelEvent()
        end
        return
    end
    local target = type(data) == 'table' and data.hitGlobalId and NetworkGetEntityFromNetworkId(data.hitGlobalId) or 0
    if target ~= 0 and DoesEntityExist(target) and inLobby(GetEntityCoords(target)) then
        CancelEvent()
    end
end)

AddEventHandler('explosionEvent', function(_, data)
    if not lobby.BlockCombat or type(data) ~= 'table' then
        return
    end
    local x, y = tonumber(data.posX), tonumber(data.posY)
    if
        x
        and y
        and math.abs(x - lobby.Center.x) <= lobby.HalfExtent + 20.0
        and math.abs(y - lobby.Center.y) <= lobby.HalfExtent + 20.0
    then
        CancelEvent()
    end
end)
