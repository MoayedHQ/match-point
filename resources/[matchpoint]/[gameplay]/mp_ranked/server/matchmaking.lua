local cfg = MPConfig.Ranked
local base = exports.mp_base
local S = MP.schema
local function started(name)
    return GetResourceState(name) == 'started'
end
local profiles = Ranked.profiles
local parties = Ranked.parties
local queue = Ranked.queue
local queued = Ranked.queued
local matchOf = Ranked.matchOf
local modes = Ranked.modes
local modeKeys = Ranked.modeKeys
local partyFor = Ranked.partyFor
local push = Ranked.push
local pushParty = Ranked.pushParty
local leaveQueue = Ranked.leaveQueue
local startMatch = Ranked.startMatch

local function collect(entries, size)
    local out, picked = {}, {}
    for _, entry in ipairs(entries) do
        local count = #parties[entry.party].members
        if #out + count <= size then
            for _, src in ipairs(parties[entry.party].members) do
                out[#out + 1] = src
            end
            picked[#picked + 1] = entry
        end
        if #out == size then
            return out, picked
        end
    end
    return nil
end

local function tryMode(key)
    local list = queue[key]
    local size = modes[key].size
    local now = os.time()
    for _, seed in ipairs(list) do
        local waited = now - seed.since
        local window = math.min(
            cfg.SearchWindowMax,
            cfg.SearchWindow + cfg.SearchWindowGrowth * math.floor(waited / cfg.SearchWindowGrowthSeconds)
        )
        local near = { seed }
        for _, other in ipairs(list) do
            if other ~= seed and math.abs(other.rating - seed.rating) <= window then
                near[#near + 1] = other
            end
        end
        local teamA, pickedA = collect(near, size)
        if teamA then
            local used = {}
            for _, entry in ipairs(pickedA) do
                used[entry] = true
            end
            local rest = {}
            for _, entry in ipairs(near) do
                if not used[entry] then
                    rest[#rest + 1] = entry
                end
            end
            local teamB, pickedB = collect(rest, size)
            if teamB then
                for _, entry in ipairs(pickedA) do
                    leaveQueue(parties[entry.party])
                end
                for _, entry in ipairs(pickedB) do
                    leaveQueue(parties[entry.party])
                end
                startMatch(key, teamA, teamB)
                for _, src in ipairs(teamA) do
                    push(src)
                end
                for _, src in ipairs(teamB) do
                    push(src)
                end
                return true
            end
        end
    end
    return false
end

CreateThread(function()
    while true do
        Wait(2000)
        for _, key in ipairs(modeKeys) do
            local guard = 0
            while guard < 64 do
                guard = guard + 1
                local ok, found = xpcall(tryMode, debug.traceback, key)
                if not ok then
                    print(('^1[mp_ranked] matchmaking failed for %s: %s^7'):format(key, found))
                end
                if not ok or not found then
                    break
                end
            end
        end
    end
end)

local function canQueue(src, party, mode)
    if not party or party.leader ~= src then
        return false, 'not_leader'
    end
    if queued[party.id] then
        return false, 'already_searching'
    end
    if #party.members > mode.size then
        return false, 'party_too_big'
    end
    local now = os.time()
    local total = 0
    for _, member in ipairs(party.members) do
        local profile = profiles[member]
        if not profile then
            return false, 'profile_loading'
        end
        if matchOf[member] then
            return false, 'in_match'
        end
        local open = Ranked.unsettled[profile.accountId]
        if open then
            if Ranked.matches[open.id] == open then
                return false, 'in_match'
            end
            Ranked.unsettled[profile.accountId] = nil
        end
        if profile.banUntil > now then
            return false, 'queue_banned'
        end
        if started('mp_jail') and exports.mp_jail:IsJailed(member) then
            return false, 'member_jailed'
        end
        if started('mp_spawn') and not exports.mp_spawn:IsSpawned(member) then
            return false, 'not_spawned'
        end
        if started('mp_appearance') and exports.mp_appearance:IsEditing(member) then
            return false, 'editing'
        end
        total = total + profile.rating
    end
    return true, total / #party.members
end

MP.callback.register('mp_ranked:queue', {
    rate = { 4, 1 },
    schema = { S.object({ mode = S.enum(modeKeys) }) },
}, function(src, data)
    local party = partyFor(src)
    local ok, result = canQueue(src, party, modes[data.mode])
    if not ok then
        return false, result
    end
    local entry = { party = party.id, mode = data.mode, since = os.time(), rating = result }
    queued[party.id] = entry
    table.insert(queue[data.mode], entry)
    pushParty(party)
    base:LogLine(
        'ranked',
        ('%s started searching %s  |  Party of %d  |  Rating %d'):format(
            Ranked.nameOf(src),
            data.mode,
            #party.members,
            math.floor(result)
        )
    )
    return true
end)

MP.callback.register('mp_ranked:cancel', { rate = { 4, 1 } }, function(src)
    local party = partyFor(src)
    if party.leader ~= src then
        return false, 'not_leader'
    end
    if queued[party.id] then
        base:LogLine('ranked', ('%s cancelled the search'):format(Ranked.nameOf(src)))
    end
    leaveQueue(party)
    pushParty(party)
    return true
end)

MP.callback.register('mp_ranked:vote', {
    rate = { 6, 1 },
    schema = { S.object({ key = S.string(1, 32) }) },
}, function(src, data)
    local match = Ranked.matchOf[src]
    if not match or match.phase ~= 'lobby' or not match.vote or match.vote.resolved then
        return false, 'vote_closed'
    end
    local p = match.players[src]
    if not p or p.left or p.removed then
        return false, 'vote_closed'
    end
    if not match.vote.arenas[data.key] then
        return false, 'invalid_map'
    end
    if match.vote.votes[src] == data.key then
        return true, data.key
    end
    match.vote.votes[src] = data.key
    local counts = Ranked.voteCounts(match)
    for other, q in pairs(match.players) do
        if not q.left and not q.removed then
            TriggerClientEvent('mp_ranked:votes', other, { counts = counts })
        end
    end
    return true, data.key
end)
