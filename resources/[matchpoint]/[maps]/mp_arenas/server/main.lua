local arenas = MPConfig.Arenas
local lobby = MPConfig.Lobby

local function byId(id)
    for _, arena in ipairs(arenas) do
        if arena.id == id then
            return arena
        end
    end
    return nil
end

local function choose(points)
    return points[math.random(1, #points)]
end

exports('GetArenas', function()
    return arenas
end)
exports('GetArena', function(id)
    return byId(id)
end)

MP.registerCommand('arena', 'player.teleport', function(src, args)
    if src == 0 then
        return
    end
    local id = math.tointeger(tonumber(args[1]))
    if id == 0 then
        TriggerClientEvent('mp_arenas:goto', src, lobby.RescuePoint)
        return
    end
    local arena = id and byId(id)
    if not arena then
        MP.reply(src, ('Usage: /arena <1-%d>, or /arena 0 for the lobby.'):format(#arenas), 'error')
        return
    end
    local team = args[2] == 'b' and arena.teamB or arena.teamA
    TriggerClientEvent('mp_arenas:goto', src, choose(team))
    MP.reply(src, ('Arena %d: %s'):format(arena.id, arena.name), 'success')
end)
