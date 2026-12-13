local cfg = MPConfig.Ranked
local profiles = Ranked.profiles
local parties = Ranked.parties
local partyOf = Ranked.partyOf
local queue = Ranked.queue
local queued = Ranked.queued
local matches = Ranked.matches
local matchOf = Ranked.matchOf
local modes = Ranked.modes
local nameOf = Ranked.nameOf

local nextPartyId = 0

local function tierOf(rating)
    local current, nextTier = cfg.Tiers[1], nil
    for i, tier in ipairs(cfg.Tiers) do
        if rating >= tier.min then
            current = tier
            nextTier = cfg.Tiers[i + 1]
        end
    end
    return current, nextTier
end

local function profileView(profile)
    local tier, nextTier = tierOf(profile.rating)
    local progress = 1.0
    if nextTier then
        progress = (profile.rating - tier.min) / (nextTier.min - tier.min)
    end
    return {
        rating = profile.rating,
        wins = profile.wins,
        losses = profile.losses,
        draws = profile.draws,
        kills = profile.kills,
        deaths = profile.deaths,
        matches = profile.matches,
        streak = profile.streak or 0,
        bestStreak = profile.bestStreak or 0,
        placement = math.max(0, cfg.PlacementMatches - profile.matches),
        tier = tier.name,
        color = tier.color,
        nextTier = nextTier and nextTier.name or nil,
        nextMin = nextTier and nextTier.min or nil,
        progress = progress,
    }
end

local function avatarOf(src)
    if GetResourceState('mp_hud') ~= 'started' then
        return nil
    end
    local ok, identity = pcall(function()
        return exports.mp_hud:GetIdentity(src)
    end)
    if not ok or type(identity) ~= 'table' or identity.source ~= 'discord' or type(identity.avatar) ~= 'string' then
        return nil
    end
    return identity.avatar
end

local function partyFor(src)
    local id = partyOf[src]
    if id and parties[id] then
        return parties[id]
    end
    nextPartyId = nextPartyId + 1
    local party = { id = nextPartyId, leader = src, members = { src } }
    parties[party.id] = party
    partyOf[src] = party.id
    return party
end

local function viewFor(src)
    local profile = profiles[src]
    if not profile then
        return nil
    end
    local party = partyFor(src)
    local members = {}
    for _, member in ipairs(party.members) do
        local p = profiles[member]
        members[#members + 1] = {
            src = member,
            name = nameOf(member),
            rating = p and p.rating or cfg.StartRating,
            tier = p and tierOf(p.rating).name or cfg.Tiers[1].name,
            leader = member == party.leader,
            self = member == src,
            avatar = avatarOf(member),
        }
    end
    local entry = queued[party.id]
    local now = os.time()
    return {
        profile = profileView(profile),
        party = { leader = party.leader == src, members = members },
        search = entry and { mode = entry.mode, elapsed = now - entry.since } or nil,
        banSeconds = math.max(0, profile.banUntil - now),
        inMatch = matchOf[src] ~= nil,
        modes = Ranked.modeList,
        tiers = cfg.Tiers,
    }
end

local function push(src)
    local view = viewFor(src)
    if view then
        TriggerClientEvent('mp_ranked:state', src, view)
    end
end

local function pushParty(party)
    for _, member in ipairs(party.members) do
        push(member)
    end
end

local function leaveQueue(party)
    local entry = queued[party.id]
    if not entry then
        return
    end
    queued[party.id] = nil
    local list = queue[entry.mode]
    for i, item in ipairs(list) do
        if item == entry then
            table.remove(list, i)
            break
        end
    end
end

local function leaveParty(src)
    local party = parties[partyOf[src]]
    if not party then
        return
    end
    leaveQueue(party)
    for i, member in ipairs(party.members) do
        if member == src then
            table.remove(party.members, i)
            break
        end
    end
    partyOf[src] = nil
    if #party.members == 0 then
        parties[party.id] = nil
        return
    end
    if party.leader == src then
        party.leader = party.members[1]
    end
    pushParty(party)
end

Ranked.tierOf = tierOf
Ranked.avatarOf = avatarOf
Ranked.profileView = profileView
Ranked.partyFor = partyFor
Ranked.viewFor = viewFor
Ranked.push = push
Ranked.pushParty = pushParty
Ranked.leaveQueue = leaveQueue
Ranked.leaveParty = leaveParty
