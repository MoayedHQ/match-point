local cfg = MPConfig.Ranked
local base = exports.mp_base
local DEFAULT_BUCKET = MPConfig.Core.DefaultBucket
local WEAPON = GetHashKey(MPConfig.Ranked.Loadout.weapon)
local function started(name)
    return GetResourceState(name) == 'started'
end
local arenas = Ranked.arenas
local profiles = Ranked.profiles
local matches = Ranked.matches
local matchOf = Ranked.matchOf
local modes = Ranked.modes
local nameOf = Ranked.nameOf
local tierOf = Ranked.tierOf
local push = Ranked.push
local publishTop = Ranked.publishTop
local Delivery = Ranked.delivery

local nextMatchId = 0
local rematches = {}

local function send(match, event, payload)
    for src, p in pairs(match.players) do
        if not p.left then
            TriggerClientEvent(event, src, payload)
        end
    end
end

local function faceOf(src, p)
    if p.avatar == nil then
        local identity = started('mp_hud') and exports.mp_hud:GetIdentity(src) or nil
        p.avatar = identity and identity.source == 'discord' and identity.avatar or false
    end
    return p.avatar or nil
end

local function roster(match, team)
    local out = {}
    for _, src in ipairs(match.teams[team]) do
        local p = match.players[src]
        out[#out + 1] = {
            name = p.name,
            rating = p.rating,
            tier = tierOf(p.rating).name,
            color = tierOf(p.rating).color,
            kills = p.kills,
            deaths = p.deaths,
            alive = p.alive,
            left = p.left,
            streak = p.streak,
            avatar = faceOf(src, p),
            ping = p.left and 0 or GetPlayerPing(src),
            label = started('mp_identity') and exports.mp_identity:GetLabel(src) or nil,
        }
    end
    return out
end

local function matchView(match, extra)
    local view = {
        phase = match.phase,
        round = match.round,
        scoreA = match.score.A,
        scoreB = match.score.B,
        roundsToWin = match.rules.RoundsToWin,
        roundEndsIn = match.roundEnds and math.max(0, match.roundEnds - os.time()) or nil,
        teamA = roster(match, 'A'),
        teamB = roster(match, 'B'),
        delivery = match.delivery and Delivery.static(match) or nil,
        objective = match.obj and Delivery.view(match) or nil,
    }
    for k, v in pairs(extra or {}) do
        view[k] = v
    end
    return view
end

local function aliveTeammates(match, viewer, team)
    local list = {}
    for _, src in ipairs(match.teams[team]) do
        local q = match.players[src]
        if src ~= viewer and q.alive and not q.left then
            list[#list + 1] = { src = src, name = q.name }
        end
    end
    return #list > 0 and list or nil
end

local function broadcast(match, extra)
    for src, p in pairs(match.players) do
        if not p.left then
            local view = matchView(match, extra)
            view.team = p.team
            if match.delivery then
                if not p.alive and match.phase == 'live' and p.respawnAt then
                    view.respawnIn = math.max(1, math.ceil((p.respawnAt - GetGameTimer()) / 1000))
                end
            elseif not p.alive and match.phase ~= 'prep' then
                view.spectate = aliveTeammates(match, src, p.team)
            end
            TriggerClientEvent('mp_ranked:match', src, view)
        end
    end
end

local function restrict(src, value)
    if cfg.Loadout.useInventory then
        return
    end
    if started('mp_anticheat') then
        exports.mp_anticheat:AllowWeapon(src, cfg.Loadout.weapon, value)
    end
    if started('mp_inventory') then
        exports.mp_inventory:SetWeaponsBlocked(src, value, 'ranked')
    end
end

local function stripGear(src)
    local ped = GetPlayerPed(src)
    if ped == 0 then
        return
    end
    if cfg.Loadout.useInventory and started('mp_inventory') then
        return
    end
    RemoveAllPedWeapons(ped, true)
    SetPedArmour(ped, 0)
end

local function giveGear(src)
    local ped = GetPlayerPed(src)
    if ped == 0 then
        return
    end
    if cfg.Loadout.useInventory and started('mp_inventory') then
        exports.mp_inventory:EnsureWeapon(src)
        return
    else
        RemoveAllPedWeapons(ped, true)
        GiveWeaponToPed(ped, WEAPON, cfg.Loadout.ammo, false, true)
        SetCurrentPedWeapon(ped, WEAPON, true)
    end
    SetPedArmour(ped, cfg.Loadout.armour)
end

local function restorePlayer(src)
    matchOf[src] = nil
    if not GetPlayerName(src) then
        return
    end
    restrict(src, false)
    stripGear(src)
    SetPlayerRoutingBucket(src, DEFAULT_BUCKET)
    if started('mp_jail') and exports.mp_jail:IsJailed(src) then
        return
    end
    if started('mp_spawn') then
        exports.mp_spawn:Respawn(src)
    end
end

local function expected(a, b)
    return 1.0 / (1.0 + 10.0 ^ ((b - a) / 400.0))
end

local function teamRating(match, team)
    local sum, count = 0, 0
    for _, src in ipairs(match.teams[team]) do
        sum = sum + match.players[src].rating
        count = count + 1
    end
    return count > 0 and sum / count or cfg.StartRating
end

local function rematchLimited(match)
    if match.mode ~= '1v1' then
        return false
    end
    local a, b = match.players[match.teams.A[1]], match.players[match.teams.B[1]]
    local key = math.min(a.accountId, b.accountId) .. ':' .. math.max(a.accountId, b.accountId)
    local now = os.time()
    local kept = {}
    for _, at in ipairs(rematches[key] or {}) do
        if now - at < 3600 then
            kept[#kept + 1] = at
        end
    end
    kept[#kept + 1] = now
    rematches[key] = kept
    return #kept > cfg.MaxRematchesPerHour
end

local function payWinners(match, winner, matchId)
    if not winner or not matchId or not started('mp_shop') then
        return
    end
    for _, p in pairs(match.players) do
        if p.team == winner and not p.left and not p.removed then
            local ok, paid = pcall(function()
                return exports.mp_shop:Credit(
                    p.accountId,
                    cfg.WinCoins,
                    'ranked_win',
                    ('ranked:%d:%d'):format(matchId, p.accountId)
                )
            end)
            if ok and paid then
                p.coins = cfg.WinCoins
            end
        end
    end
end

local function settle(match, winner)
    local ratedA, ratedB = teamRating(match, 'A'), teamRating(match, 'B')
    local frozen = rematchLimited(match)
    local matchId =
        DB.insert('INSERT INTO mp_rank_matches (mode, arena, winner, score_a, score_b) VALUES (?, ?, ?, ?, ?)', {
            match.mode,
            match.arena.key,
            winner,
            match.score.A,
            match.score.B,
        })
    local queries = {}
    local now = os.time()
    for src, p in pairs(match.players) do
        if p.removed then
            goto continue
        end
        local own, other = ratedA, ratedB
        if p.team == 'B' then
            own, other = ratedB, ratedA
        end
        local outcome = 0.5
        if winner then
            outcome = p.team == winner and 1.0 or 0.0
        end
        if p.left then
            outcome = 0.0
        end
        local k = p.matches < cfg.PlacementMatches and cfg.PlacementKFactor or cfg.KFactor
        local delta = frozen and 0 or math.floor(k * (outcome - expected(own, other)) + 0.5)
        local after = math.max(0, p.rating + delta)
        p.delta = after - p.rating
        p.after = after
        local counted = frozen and 0 or 1
        local won = outcome == 1.0 and counted or 0
        local lost = outcome == 0.0 and counted or 0
        local drew = outcome == 0.5 and counted or 0
        local kills, deaths = p.kills * counted, p.deaths * counted
        local ban = p.left and now + cfg.LeaverBanMinutes * 60 or 0
        local gain = (frozen or drew == 1) and 0 or won
        local keep = (frozen or lost == 0) and 1 or 0
        queries[#queries + 1] = {
            query = [[UPDATE mp_rank_profiles SET rating = GREATEST(0, CAST(rating AS SIGNED) + ?), wins = wins + ?,
                losses = losses + ?, draws = draws + ?, kills = kills + ?, deaths = deaths + ?, matches = matches + ?,
                streak = streak * ? + ?, best_streak = GREATEST(best_streak, streak),
                queue_ban_until = GREATEST(queue_ban_until, ?) WHERE account_id = ?]],
            values = { p.delta, won, lost, drew, kills, deaths, counted, keep, gain, ban, p.accountId },
        }
        if matchId then
            queries[#queries + 1] = {
                query = 'INSERT INTO mp_rank_match_players (match_id, account_id, team, kills, deaths, rating_before, rating_after, left_early) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                values = { matchId, p.accountId, p.team, p.kills, p.deaths, p.rating, after, p.left and 1 or 0 },
            }
        end
        local live = base:GetSource(p.accountId)
        local profile = live and profiles[live] or nil
        if profile and profile.accountId == p.accountId then
            profile.rating = math.max(0, profile.rating + p.delta)
            profile.wins = profile.wins + won
            profile.losses = profile.losses + lost
            profile.draws = profile.draws + drew
            profile.kills = profile.kills + kills
            profile.deaths = profile.deaths + deaths
            profile.matches = profile.matches + counted
            profile.streak = (profile.streak or 0) * keep + gain
            profile.bestStreak = math.max(profile.bestStreak or 0, profile.streak)
            if ban > 0 then
                profile.banUntil = ban
            end
        end
        ::continue::
    end
    if matchId then
        for _, duel in pairs(match.duels or {}) do
            queries[#queries + 1] = {
                query = 'INSERT INTO mp_rank_kills (match_id, killer_id, victim_id, kills) VALUES (?, ?, ?, ?)',
                values = { matchId, duel.killer, duel.victim, math.min(duel.kills, 65535) },
            }
        end
    end
    DB.transaction(queries)
    if not frozen then
        payWinners(match, winner, matchId)
    end
end

local function logMatch(match, winner)
    local rosters = { A = {}, B = {} }
    for _, p in pairs(match.players) do
        local side = rosters[p.team]
        if side then
            side[#side + 1] = ('%s  %+d PTS'):format(p.name or 'Unknown', math.floor(p.delta or 0))
        end
    end
    base:LogEvent('ranked', 'Ranked match finished', {
        { name = 'Mode', value = match.mode, inline = true },
        { name = 'Arena', value = match.arena.key, inline = true },
        { name = 'Score', value = ('%s - %s'):format(match.score.A, match.score.B), inline = true },
        { name = 'Winner', value = winner and ('Team %s'):format(winner) or 'Draw', inline = true },
        { name = 'Team A', value = table.concat(rosters.A, ', ') },
        { name = 'Team B', value = table.concat(rosters.B, ', ') },
    })
end

local function finish(match, winner)
    match.phase = 'finished'
    match.finished = true
    settle(match, winner)
    pcall(logMatch, match, winner)
    broadcast(match, { winner = winner })
    for src, p in pairs(match.players) do
        if not p.left then
            local tier, nextTier = tierOf(p.after)
            local before = p.rating or p.after
            TriggerClientEvent('mp_ranked:result', src, {
                won = winner == p.team,
                draw = winner == nil,
                delta = p.delta,
                rating = p.after,
                tier = tier.name,
                color = tier.color,
                kills = p.kills,
                deaths = p.deaths,
                scoreA = match.score.A,
                scoreB = match.score.B,
                team = p.team,
                coins = p.coins,
                before = before,
                fromTier = tierOf(before).name,
                tierMin = tier.min,
                nextTier = nextTier and nextTier.name or nil,
                nextMin = nextTier and nextTier.min or nil,
            })
        end
    end
    Wait(cfg.ResultSeconds * 1000)
    for src, p in pairs(match.players) do
        if not p.left then
            restorePlayer(src)
            push(src)
        end
    end
    matches[match.id] = nil
    publishTop()
end

local function teamAlive(match, team)
    local count = 0
    for _, src in ipairs(match.teams[team]) do
        if match.players[src].alive then
            count = count + 1
        end
    end
    return count
end

local function teamPresent(match, team)
    for _, src in ipairs(match.teams[team]) do
        if not match.players[src].left then
            return true
        end
    end
    return false
end

local function creditKill(match, victim, ped)
    local fallen = match.players[victim]
    local killer, killerSrc = nil, nil
    local killerEntity = GetPedSourceOfDeath(ped)
    if killerEntity and killerEntity ~= 0 then
        for src, p in pairs(match.players) do
            if src ~= victim and GetPlayerPed(src) == killerEntity then
                killer, killerSrc = p, src
                if p.team ~= fallen.team then
                    p.kills = p.kills + 1
                    if p.accountId and fallen.accountId then
                        local key = ('%d:%d'):format(p.accountId, fallen.accountId)
                        match.duels = match.duels or {}
                        local duel = match.duels[key]
                        if not duel then
                            duel = { killer = p.accountId, victim = fallen.accountId, kills = 0 }
                            match.duels[key] = duel
                        end
                        duel.kills = duel.kills + 1
                    end
                end
                break
            end
        end
    end
    if killer and killer.team ~= fallen.team and started('mp_shop') then
        local effect = exports.mp_shop:GetEquipped(killerSrc, 'kill')
        if effect then
            local coords = GetEntityCoords(ped)
            send(match, 'mp_shop:effect', { key = effect.key, x = coords.x, y = coords.y, z = coords.z })
        end
    end
    send(match, 'mp_ranked:kill', {
        killer = killer and killer.name or nil,
        killerTeam = killer and killer.team or nil,
        victim = fallen.name,
        victimTeam = fallen.team,
        count = killer and killer.kills or nil,
    })
end

local function scan(match)
    for src, p in pairs(match.players) do
        if not p.left then
            if GetPlayerRoutingBucket(src) ~= match.bucket then
                p.left = true
                p.alive = false
                Ranked.unsettled[p.accountId] = match
                restorePlayer(src)
                TriggerClientEvent('mp_ranked:cancelled', src)
            elseif p.alive then
                local ped = GetPlayerPed(src)
                if ped ~= 0 and GetEntityHealth(ped) <= 100 then
                    p.alive = false
                    p.deaths = p.deaths + 1
                    if match.delivery then
                        p.respawnAt = GetGameTimer() + Delivery.rules.RespawnSeconds * 1000
                    end
                    creditKill(match, src, ped)
                    broadcast(match)
                end
            end
        end
    end
end

local function spawnRound(match)
    match.round = match.round + 1
    match.phase = 'prep'
    match.roundEnds = nil
    for _, team in ipairs({ 'A', 'B' }) do
        local points = team == 'A' and match.arena.teamA or match.arena.teamB
        for i, src in ipairs(match.teams[team]) do
            local p = match.players[src]
            p.alive = false
            p.respawnAt, p.gearAt = nil, nil
            if not p.left then
                exports.mp_spawn:Respawn(src, points[((i - 1) % #points) + 1])
            end
        end
    end
    broadcast(match, { prepSeconds = cfg.PrepSeconds })
    Wait(1500)
    for src, p in pairs(match.players) do
        if not p.left then
            giveGear(src)
        end
    end
    Wait((cfg.PrepSeconds * 1000) - 1500)
end

local function holdRound(match)
    local remaining = math.max(1, match.roundEnds - os.time())
    match.phase = 'paused'
    match.roundEnds = nil
    broadcast(match, { roundEndsIn = remaining })
    while match.paused and not match.stop do
        Wait(200)
    end
    match.paused = nil
    match.phase = 'live'
    match.roundEnds = os.time() + remaining
    broadcast(match)
end

local function runRound(match)
    spawnRound(match)
    for _, p in pairs(match.players) do
        if not p.left then
            p.alive = true
        end
    end
    match.phase = 'live'
    match.roundEnds = os.time() + cfg.RoundSeconds
    broadcast(match)
    while true do
        Wait(200)
        if match.stop then
            match.phase = 'round_end'
            match.roundEnds = nil
            return
        end
        if match.paused then
            holdRound(match)
        end
        scan(match)
        local aliveA, aliveB = teamAlive(match, 'A'), teamAlive(match, 'B')
        if match.endRound or aliveA == 0 or aliveB == 0 or os.time() >= match.roundEnds then
            local roundWinner = nil
            if not match.endRound then
                if aliveA > aliveB then
                    roundWinner = 'A'
                elseif aliveB > aliveA then
                    roundWinner = 'B'
                end
            end
            match.endRound = nil
            if roundWinner then
                match.score[roundWinner] = match.score[roundWinner] + 1
            end
            match.phase = 'round_end'
            match.roundEnds = nil
            broadcast(match, { roundWinner = roundWinner })
            return
        end
    end
end

local function pushObjective(match)
    local sign = Delivery.sign(match)
    if sign == match.objSign then
        return
    end
    match.objSign = sign
    send(match, 'mp_ranked:objective', Delivery.view(match))
end

local function reviveFallen(match, now)
    local changed = false
    for _, team in ipairs({ 'A', 'B' }) do
        local points = team == 'A' and match.arena.teamA or match.arena.teamB
        for i, src in ipairs(match.teams[team]) do
            local p = match.players[src]
            if not p.left and not p.alive then
                if p.respawnAt and now >= p.respawnAt then
                    p.respawnAt = nil
                    p.gearAt = now + 1500
                    exports.mp_spawn:Respawn(src, points[((i - 1) % #points) + 1])
                elseif p.gearAt and now >= p.gearAt then
                    local ped = GetPlayerPed(src)
                    if ped ~= 0 and GetEntityHealth(ped) > 100 then
                        p.gearAt = nil
                        giveGear(src)
                        p.alive = true
                        changed = true
                    elseif now >= p.gearAt + 4000 then
                        p.gearAt = nil
                        p.respawnAt = now
                    end
                end
            end
        end
    end
    return changed
end

local function closeDelivery(match, winner)
    match.endRound = nil
    if winner then
        match.score[winner] = match.score[winner] + 1
    end
    match.phase = 'round_end'
    match.roundEnds = nil
    match.obj = nil
    match.overtime = nil
    broadcast(match, { roundWinner = winner })
end

local function runDelivery(match)
    spawnRound(match)
    for _, p in pairs(match.players) do
        if not p.left then
            p.alive = true
        end
    end
    Delivery.start(match)
    match.phase = 'live'
    match.roundEnds = os.time() + match.rules.RoundSeconds
    broadcast(match)
    match.objSign = Delivery.sign(match)
    local last = GetGameTimer()
    while true do
        Wait(200)
        if match.stop then
            match.phase = 'round_end'
            match.roundEnds = nil
            match.obj = nil
            match.overtime = nil
            return
        end
        if match.paused then
            holdRound(match)
            last = GetGameTimer()
        end
        local now = GetGameTimer()
        local dt = math.min(1000, now - last)
        last = now
        scan(match)
        local revived = reviveFallen(match, now)
        local winner, ended = Delivery.tick(match, dt)
        local gone = not teamPresent(match, 'A') or not teamPresent(match, 'B')
        if winner or ended or match.endRound or gone then
            return closeDelivery(match, not match.endRound and winner or nil)
        end
        if os.time() >= match.roundEnds then
            if match.obj.state ~= 'planted' then
                return closeDelivery(match, nil)
            end
            match.overtime = true
        end
        if revived then
            broadcast(match)
        end
        pushObjective(match)
    end
end

local function voidMatch(match)
    match.phase = 'finished'
    match.finished = true
    matches[match.id] = nil
    for src, p in pairs(match.players) do
        if not p.left then
            restorePlayer(src)
            TriggerClientEvent('mp_ranked:cancelled', src)
            MP.reply(src, 'Staff cancelled this match. No rating was changed.', 'warning')
            push(src)
        end
    end
end

local function voteCounts(match)
    local counts = {}
    for src, key in pairs(match.vote.votes) do
        local p = match.players[src]
        if p and not p.left and not p.removed then
            counts[key] = (counts[key] or 0) + 1
        end
    end
    return counts
end

local function voters(match)
    local total, voted = 0, 0
    for src, p in pairs(match.players) do
        if not p.left and not p.removed then
            total = total + 1
            if match.vote.votes[src] then
                voted = voted + 1
            end
        end
    end
    return total, voted
end

local function pick(list)
    return list[math.random(1, #list)]
end

local function resolveVote(match)
    local vote = match.vote
    local counts = voteCounts(match)
    local best = 0
    for _, key in ipairs(vote.choices) do
        best = math.max(best, counts[key] or 0)
    end
    local chosen
    if best == 0 then
        chosen = pick(vote.choices)
    else
        local top, rest = {}, {}
        for _, key in ipairs(vote.choices) do
            if (counts[key] or 0) == best then
                top[#top + 1] = key
            else
                rest[#rest + 1] = key
            end
        end
        if #top == 1 then
            chosen = top[1]
        elseif #rest > 0 then
            chosen = pick(rest)
        else
            chosen = pick(top)
        end
    end
    vote.resolved = true
    match.arena = vote.arenas[chosen]
    return chosen, counts
end

local function runVote(match)
    local vote = match.vote
    local deadline = GetGameTimer() + vote.seconds * 1000
    while GetGameTimer() < deadline and not match.cancelled do
        local total, voted = voters(match)
        if total > 0 and voted >= total then
            break
        end
        Wait(250)
    end
    if match.cancelled then
        return
    end
    local chosen, counts = resolveVote(match)
    send(match, 'mp_ranked:mapChosen', { key = chosen, map = match.arena.name, counts = counts, seconds = vote.reveal })
    if vote.reveal > 0 then
        Wait(vote.reveal * 1000)
    end
end

local function runMatch(match)
    if match.vote then
        runVote(match)
    else
        Wait(cfg.LobbySeconds * 1000)
    end
    if match.cancelled then
        return
    end
    SetRoutingBucketPopulationEnabled(match.bucket, false)
    for src, p in pairs(match.players) do
        if not p.left then
            SetPlayerRoutingBucket(src, match.bucket)
            restrict(src, true)
        end
    end
    local rules = match.rules
    while match.round < rules.MaxRounds and not match.stop do
        if match.delivery then
            runDelivery(match)
        else
            runRound(match)
        end
        if match.stop then
            break
        end
        if match.score.A >= rules.RoundsToWin or match.score.B >= rules.RoundsToWin then
            break
        end
        if not teamPresent(match, 'A') or not teamPresent(match, 'B') then
            break
        end
        Wait(cfg.RoundEndSeconds * 1000)
    end
    if match.stop and match.stop.void then
        voidMatch(match)
        return
    end
    local winner = nil
    if match.stop then
        winner = match.stop.winner
    elseif not teamPresent(match, 'B') then
        winner = 'A'
    elseif not teamPresent(match, 'A') then
        winner = 'B'
    elseif match.score.A > match.score.B then
        winner = 'A'
    elseif match.score.B > match.score.A then
        winner = 'B'
    end
    finish(match, winner)
end

local function voteSetup(list)
    local voteCfg = cfg.MapVote or {}
    if not voteCfg.Enabled or #list < 2 then
        return nil
    end
    local pool = {}
    for i = 1, #list do
        pool[i] = list[i]
    end
    for i = #pool, 2, -1 do
        local j = math.random(1, i)
        pool[i], pool[j] = pool[j], pool[i]
    end
    local count = math.max(2, math.min(tonumber(voteCfg.Choices) or 3, #pool))
    local vote = {
        choices = {},
        arenas = {},
        votes = {},
        resolved = false,
        seconds = math.max(5, tonumber(voteCfg.Seconds) or 15),
        reveal = math.max(0, math.min(10, tonumber(voteCfg.RevealSeconds) or 1)),
    }
    for i = 1, count do
        vote.choices[i] = pool[i].key
        vote.arenas[pool[i].key] = pool[i]
    end
    return vote
end

local previews = {}

local function round1(value)
    return math.floor((tonumber(value) or 0) * 10 + 0.5) / 10
end

local function previewOf(arena)
    if previews[arena.key] then
        return previews[arena.key]
    end
    local c = arena.center
    local function points(list)
        local out = {}
        for i, pt in ipairs(list or {}) do
            out[i] = { round1(pt.x - c.x), round1(pt.y - c.y) }
        end
        return out
    end
    local lights = {}
    for i, l in ipairs(arena.lights or {}) do
        lights[i] = { round1(l[1]), round1(l[2]) }
    end
    local preview = {
        w = round1((arena.halfX or 30) * 2),
        h = round1((arena.halfY or 30) * 2),
        a = points(arena.teamA),
        b = points(arena.teamB),
        f = points(arena.ffa),
        l = lights,
    }
    previews[arena.key] = preview
    return preview
end

local function voterCount(match)
    local total = 0
    for _, p in pairs(match.players) do
        if not p.left and not p.removed then
            total = total + 1
        end
    end
    return total
end

local function foundPayload(match, p)
    local payload = {
        mode = Ranked.modeTitle(match.mode),
        map = match.arena.name,
        seconds = cfg.LobbySeconds,
        team = p.team,
        teamA = roster(match, 'A'),
        teamB = roster(match, 'B'),
    }
    local vote = match.vote
    if vote then
        local choices = {}
        for i, key in ipairs(vote.choices) do
            choices[i] = { key = key, name = vote.arenas[key].name, preview = previewOf(vote.arenas[key]) }
        end
        payload.vote = {
            choices = choices,
            seconds = vote.seconds,
            counts = voteCounts(match),
            resolved = vote.resolved,
            voters = voterCount(match),
            chosen = vote.resolved and match.arena.key or nil,
        }
        if vote.resolved then
            payload.seconds = vote.reveal
        else
            payload.map = nil
        end
    end
    return payload
end

local function logStart(match)
    local rosters = { A = {}, B = {} }
    for _, p in pairs(match.players) do
        local side = rosters[p.team]
        if side then
            side[#side + 1] = ('%s (%d)'):format(p.name or 'Unknown', math.floor(p.rating or 0))
        end
    end
    base:LogLine(
        'ranked',
        ('%s %s found  |  Team A: %s  |  Team B: %s'):format(
            'Ranked',
            match.mode,
            table.concat(rosters.A, ', '),
            #rosters.B > 0 and table.concat(rosters.B, ', ') or 'None'
        )
    )
end

local function startMatch(mode, teamA, teamB)
    nextMatchId = nextMatchId + 1
    local delivery = modes[mode].objective == 'delivery'
    local pool = delivery and Delivery.arenas or arenas
    local vote = voteSetup(pool)
    local match = {
        id = nextMatchId,
        mode = mode,
        arena = vote and vote.arenas[vote.choices[1]] or pool[math.random(1, #pool)],
        delivery = delivery or nil,
        rules = delivery and Delivery.rules or cfg,
        bucket = cfg.BucketBase + nextMatchId,
        vote = vote,
        phase = 'lobby',
        round = 0,
        score = { A = 0, B = 0 },
        teams = { A = {}, B = {} },
        players = {},
    }
    local function add(team, srcs)
        for _, src in ipairs(srcs) do
            local profile = profiles[src]
            match.teams[team][#match.teams[team] + 1] = src
            match.players[src] = {
                team = team,
                accountId = profile.accountId,
                name = nameOf(src),
                rating = profile.rating,
                matches = profile.matches,
                kills = 0,
                deaths = 0,
                alive = false,
                left = false,
                streak = profile.streak or 0,
            }
            matchOf[src] = match
        end
    end
    add('A', teamA)
    add('B', teamB)
    matches[match.id] = match
    logStart(match)
    for src, p in pairs(match.players) do
        TriggerClientEvent('mp_ranked:found', src, foundPayload(match, p))
    end
    CreateThread(function()
        local ok, err = xpcall(runMatch, debug.traceback, match)
        if ok then
            return
        end
        print(('^1[mp_ranked] match %d failed: %s^7'):format(match.id, err))
        matches[match.id] = nil
        for src, p in pairs(match.players) do
            if not p.left then
                restorePlayer(src)
                TriggerClientEvent('mp_ranked:cancelled', src)
                push(src)
            end
        end
    end)
end

local FORFEIT_PHASES = { prep = true, live = true, paused = true, round_end = true }

MP.registerCommand('ff', nil, function(src)
    if src == 0 then
        return
    end
    local match = matchOf[src]
    local p = match and match.players[src]
    if not p or p.left or match.stop or not FORFEIT_PHASES[match.phase] then
        MP.reply(src, 'You can only forfeit during a ranked match.', 'error')
        return
    end
    local other = p.team == 'A' and 'B' or 'A'
    if match.score[p.team] > match.score[other] then
        MP.reply(src, 'Your team is ahead, you cannot forfeit.', 'error')
        return
    end
    match.forfeit = match.forfeit or { A = {}, B = {} }
    local votes = match.forfeit[p.team]
    votes[src] = true
    local agreed, needed = 0, 0
    for _, member in ipairs(match.teams[p.team]) do
        if not match.players[member].left then
            needed = needed + 1
            if votes[member] then
                agreed = agreed + 1
            end
        end
    end
    if agreed < needed then
        for _, member in ipairs(match.teams[p.team]) do
            if not match.players[member].left then
                MP.reply(
                    member,
                    ('%s wants to forfeit (%d/%d). Type /ff to agree.'):format(p.name, agreed, needed),
                    'warning'
                )
            end
        end
        return
    end
    match.stop = { winner = other, forfeit = p.team }
    base:Audit(src, 'ranked.forfeit', p.accountId, { match = match.id, team = p.team })
    for member, q in pairs(match.players) do
        if not q.left then
            MP.reply(
                member,
                q.team == p.team and 'Your team forfeited the match.' or 'The enemy team forfeited the match.',
                q.team == p.team and 'warning' or 'success'
            )
        end
    end
end)

AddEventHandler('weaponDamageEvent', function(sender)
    local src = tonumber(sender)
    local match = src and matchOf[src]
    if not match then
        return
    end
    local p = match.players[src]
    if not p or not p.alive or match.phase ~= 'live' then
        CancelEvent()
    end
end)

Ranked.roster = roster
Ranked.broadcast = broadcast
Ranked.restrict = restrict
Ranked.stripGear = stripGear
Ranked.giveGear = giveGear
Ranked.restorePlayer = restorePlayer
Ranked.voidMatch = voidMatch
Ranked.startMatch = startMatch
Ranked.foundPayload = foundPayload
Ranked.voteCounts = voteCounts
