local cfg = MPConfig.Ranked
local base = exports.mp_base
local function started(name)
    return GetResourceState(name) == 'started'
end
local profiles = Ranked.profiles
local parties = Ranked.parties
local partyOf = Ranked.partyOf
local queued = Ranked.queued
local matches = Ranked.matches
local matchOf = Ranked.matchOf
local modes = Ranked.modes
local nameOf = Ranked.nameOf
local push = Ranked.push
local pushParty = Ranked.pushParty
local leaveQueue = Ranked.leaveQueue
local resolveAccount = Ranked.resolveAccount
local roster = Ranked.roster
local broadcast = Ranked.broadcast
local restrict = Ranked.restrict
local giveGear = Ranked.giveGear
local restorePlayer = Ranked.restorePlayer
local voidMatch = Ranked.voidMatch

local function liveMatch(id)
    local match = matches[id]
    if not match or match.finished then
        return nil
    end
    return match
end

local function adminPlayers(match, team)
    local out = {}
    for _, src in ipairs(match.teams[team]) do
        local p = match.players[src]
        out[#out + 1] = {
            id = src,
            accountId = p.accountId,
            name = p.name,
            rating = p.rating,
            kills = p.kills,
            deaths = p.deaths,
            alive = p.alive,
            left = p.left,
            label = not p.left and started('mp_identity') and exports.mp_identity:GetLabel(src) or nil,
        }
    end
    return out
end

local function removeFromMatch(match, id)
    local p = match.players[id]
    p.left = true
    p.alive = false
    p.removed = true
    if match.phase == 'lobby' then
        matchOf[id] = nil
    else
        restorePlayer(id)
    end
    TriggerClientEvent('mp_ranked:cancelled', id)
    MP.reply(id, 'Staff removed you from this match. Your rating was not changed.', 'warning')
    push(id)
end

local foundPayload = Ranked.foundPayload

exports('AdminMatches', function()
    local out = {}
    for _, match in pairs(matches) do
        if not match.finished then
            out[#out + 1] = {
                id = match.id,
                mode = Ranked.modeTitle(match.mode),
                arena = match.arena.name,
                phase = match.phase,
                paused = match.paused == true,
                round = match.round,
                scoreA = match.score.A,
                scoreB = match.score.B,
                teamA = adminPlayers(match, 'A'),
                teamB = adminPlayers(match, 'B'),
            }
        end
    end
    table.sort(out, function(a, b)
        return a.id < b.id
    end)
    return out
end)

exports('AdminStop', function(id, winner)
    local match = liveMatch(id)
    if not match then
        return false, 'match_not_found'
    end
    if match.stop then
        return false, 'already_stopping'
    end
    if match.phase == 'lobby' then
        match.cancelled = true
        match.stop = { void = true }
        voidMatch(match)
        return true
    end
    match.stop = winner and { winner = winner } or { void = true }
    return true
end)

exports('AdminPause', function(id, value)
    local match = liveMatch(id)
    if not match then
        return false, 'match_not_found'
    end
    if match.phase ~= 'live' and match.phase ~= 'paused' then
        return false, 'not_live'
    end
    match.paused = value == true or nil
    return true
end)

exports('AdminEndRound', function(id)
    local match = liveMatch(id)
    if not match then
        return false, 'match_not_found'
    end
    if match.phase ~= 'live' then
        return false, 'not_live'
    end
    match.endRound = true
    return true
end)

exports('AdminScore', function(id, team, delta)
    local match = liveMatch(id)
    if not match then
        return false, 'match_not_found'
    end
    match.score[team] = math.max(0, match.score[team] + delta)
    broadcast(match)
    return true
end)

exports('AdminKick', function(id, player)
    local match = liveMatch(id)
    if not match then
        return false, 'match_not_found'
    end
    local p = match.players[player]
    if not p then
        return false, 'not_in_match'
    end
    if p.left then
        return false, 'already_left'
    end
    removeFromMatch(match, player)
    if match.phase == 'lobby' then
        match.cancelled = true
        match.stop = { void = true }
        voidMatch(match)
    else
        broadcast(match)
    end
    return true
end)

exports('AdminReplace', function(id, player, text, actor)
    local match = liveMatch(id)
    if not match then
        return false, 'match_not_found'
    end
    local out = match.players[player]
    if not out then
        return false, 'not_in_match'
    end
    if out.left then
        return false, 'already_left'
    end
    local account = resolveAccount(text)
    local src = account and base:GetSource(account) or nil
    if not src then
        return false, 'player_not_found'
    end
    if src ~= actor then
        local allowed, why = base:CanTarget(actor, src)
        if not allowed then
            return false, why
        end
    end
    local profile = profiles[src]
    if not profile then
        return false, 'profile_loading'
    end
    if matchOf[src] or (started('mp_jail') and exports.mp_jail:IsJailed(src)) then
        return false, 'target_busy'
    end
    if not exports.mp_spawn:IsSpawned(src) or (started('mp_appearance') and exports.mp_appearance:IsEditing(src)) then
        return false, 'target_not_ready'
    end

    local partyId = partyOf[src]
    if partyId and queued[partyId] then
        leaveQueue(parties[partyId])
        pushParty(parties[partyId])
    end

    local wasAlive = out.alive
    local team = out.team
    local slot = 1
    for i, entry in ipairs(match.teams[team]) do
        if entry == player then
            slot = i
        end
    end
    removeFromMatch(match, player)

    local p = {
        team = team,
        accountId = profile.accountId,
        name = nameOf(src),
        rating = profile.rating,
        matches = profile.matches,
        kills = 0,
        deaths = 0,
        alive = false,
        left = false,
    }
    match.teams[team][slot] = src
    match.players[src] = p
    matchOf[src] = match
    push(src)

    if match.phase == 'lobby' then
        for other, q in pairs(match.players) do
            if not q.left then
                TriggerClientEvent('mp_ranked:found', other, foundPayload(match, q))
            end
        end
        return true
    end

    SetPlayerRoutingBucket(src, match.bucket)
    restrict(src, true)
    local points = team == 'A' and match.arena.teamA or match.arena.teamB
    exports.mp_spawn:Respawn(src, points[((slot - 1) % #points) + 1])
    local round = match.round
    SetTimeout(1500, function()
        if match.players[src] ~= p or p.left or match.finished or match.round ~= round then
            return
        end
        giveGear(src)
        if wasAlive and (match.phase == 'live' or match.phase == 'paused') then
            p.alive = true
        end
        broadcast(match)
    end)
    broadcast(match)
    return true
end)
