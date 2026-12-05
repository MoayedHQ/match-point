local cfg = MPConfig.Ranked
local base = exports.mp_base
local DEFAULT_BUCKET = MPConfig.Core.DefaultBucket
local profiles = Ranked.profiles
local partyOf = Ranked.partyOf
local invites = Ranked.invites
local queued = Ranked.queued
local matches = Ranked.matches
local matchOf = Ranked.matchOf
local profileView = Ranked.profileView
local viewFor = Ranked.viewFor
local push = Ranked.push
local leaveParty = Ranked.leaveParty
local loadProfile = Ranked.loadProfile
local publishTop = Ranked.publishTop
local leaderboard = Ranked.leaderboard
local friendsOf = Ranked.friendsOf
local restrict = Ranked.restrict
local stripGear = Ranked.stripGear

MP.callback.register('mp_ranked:open', { rate = { 6, 1 } }, function(src)
    local view = viewFor(src)
    if not view then
        return false, 'loading'
    end
    view.friends = friendsOf(profiles[src].accountId)
    view.leaderboard = leaderboard()
    view.boards = Ranked.dashboard()
    return true, view
end)

exports('GetMatchId', function(src)
    local match = matchOf[src]
    return match and match.id or nil
end)

exports('MatchAllowsVehicles', function(src)
    local match = matchOf[src]
    return match ~= nil and match.phase == 'live' and match.arena.vehicles == true
end)

exports('IsInMatch', function(src)
    return matchOf[src] ~= nil
end)

exports('IsSearching', function(src)
    local id = partyOf[src]
    return id ~= nil and queued[id] ~= nil
end)

exports('GetProfile', function(src)
    return profiles[src] and profileView(profiles[src]) or nil
end)

AddEventHandler('mp:playerLoaded', function(src, accountId)
    loadProfile(src, accountId)
end)

AddEventHandler('mp_appearance:saved', function(src)
    if Ranked.migrated then
        CreateThread(publishTop)
    end
end)

local avatarRefresh = false

AddEventHandler('mp:avatarChanged', function(src)
    if profiles[src] then
        push(src)
    end
    if avatarRefresh then
        return
    end
    avatarRefresh = true
    SetTimeout(5000, function()
        avatarRefresh = false
        if Ranked.migrated then
            publishTop()
        end
    end)
end)

AddEventHandler('mp:playerUnloaded', function(src)
    local match = matchOf[src]
    if match then
        local p = match.players[src]
        p.left = true
        p.alive = false
        matchOf[src] = nil
        if match.phase == 'lobby' then
            match.cancelled = true
            matches[match.id] = nil
            for other, q in pairs(match.players) do
                if not q.left then
                    matchOf[other] = nil
                    TriggerClientEvent('mp_ranked:cancelled', other)
                    push(other)
                end
            end
        else
            Ranked.unsettled[p.accountId] = match
        end
    end
    leaveParty(src)
    invites[src] = nil
    profiles[src] = nil
    if match then
        local ban = os.time() + cfg.LeaverBanMinutes * 60
        DB.update(
            'UPDATE mp_rank_profiles SET queue_ban_until = GREATEST(queue_ban_until, ?) WHERE account_id = ?',
            { ban, match.players[src].accountId }
        )
    end
end)

CreateThread(function()
    if not MP.awaitBase() then
        return
    end
    local ok, err = base:SchemaReady()
    if not ok then
        print(('^1[mp_ranked] database not ready: %s^7'):format(tostring(err)))
        return
    end
    Ranked.migrated = true
    Ranked.backfillStreaks()
    for _, player in ipairs(base:GetLoadedPlayers()) do
        loadProfile(player.src, base:GetAccountId(player.src))
    end
    publishTop()
end)

AddEventHandler('onResourceStop', function(resource)
    if resource ~= MP.resource then
        return
    end
    for src in pairs(matchOf) do
        restrict(src, false)
        stripGear(src)
        SetPlayerRoutingBucket(src, DEFAULT_BUCKET)
    end
end)
