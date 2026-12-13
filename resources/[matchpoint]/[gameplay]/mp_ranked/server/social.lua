local cfg = MPConfig.Ranked
local base = exports.mp_base
local S = MP.schema

local function started(name)
    return GetResourceState(name) == 'started'
end

local profiles = Ranked.profiles
local parties = Ranked.parties
local partyOf = Ranked.partyOf
local invites = Ranked.invites
local queued = Ranked.queued
local matchOf = Ranked.matchOf
local nameOf = Ranked.nameOf
local tierOf = Ranked.tierOf
local partyFor = Ranked.partyFor
local push = Ranked.push
local pushParty = Ranked.pushParty
local leaveParty = Ranked.leaveParty

local function friendsOf(accountId)
    local rows = DB.query(
        [[
        SELECT f.friend_id AS id, f.status, a.name, a.avatar, COALESCE(p.rating, ?) AS rating
        FROM mp_friends f JOIN mp_accounts a ON a.id = f.friend_id
        LEFT JOIN mp_rank_profiles p ON p.account_id = f.friend_id
        WHERE f.account_id = ? ORDER BY f.status, a.name LIMIT ?
    ]],
        { cfg.StartRating, accountId, cfg.MaxFriends * 2 }
    ) or {}
    for _, row in ipairs(rows) do
        local src = base:GetSource(row.id)
        row.src = src or nil
        row.online = src ~= nil and src ~= false
        row.busy = row.online and matchOf[src] ~= nil or false
        row.tier = tierOf(row.rating).name
    end
    return rows
end

local function notifyFriends(accountId)
    local src = base:GetSource(accountId)
    if src then
        TriggerClientEvent('mp_ranked:friends', src, friendsOf(accountId))
    end
end

local function resolveAccount(text)
    local byDisplay = started('mp_identity') and exports.mp_identity:FindAccountByDisplayId(text) or nil
    if byDisplay then
        return byDisplay
    end
    local number = math.tointeger(tonumber(text))
    if number then
        return DB.scalar('SELECT id FROM mp_accounts WHERE id = ?', { number }) or nil
    end
    return nil
end

MP.callback.register('mp_ranked:friendAdd', {
    rate = { 4, 1 },
    schema = { S.object({ text = S.string(1, 32) }) },
}, function(src, data)
    local accountId = profiles[src] and profiles[src].accountId
    if not accountId then
        return false, 'loading'
    end
    local target = resolveAccount(data.text)
    if not target then
        return false, 'player_not_found'
    end
    if target == accountId then
        return false, 'cannot_add_self'
    end
    local count = DB.scalar('SELECT COUNT(*) FROM mp_friends WHERE account_id = ?', { accountId })
    if (tonumber(count) or 0) >= cfg.MaxFriends then
        return false, 'friends_full'
    end
    local existing =
        DB.scalar('SELECT status FROM mp_friends WHERE account_id = ? AND friend_id = ?', { accountId, target })
    if existing then
        return false, 'already_added'
    end
    local done = DB.transaction({
        {
            query = "INSERT INTO mp_friends (account_id, friend_id, status) VALUES (?, ?, 'outgoing')",
            values = { accountId, target },
        },
        {
            query = "INSERT INTO mp_friends (account_id, friend_id, status) VALUES (?, ?, 'incoming')",
            values = { target, accountId },
        },
    })
    if not done then
        return false, 'database_error'
    end
    notifyFriends(target)
    return true, friendsOf(accountId)
end)

MP.callback.register('mp_ranked:friendRespond', {
    rate = { 6, 1 },
    schema = { S.object({ id = S.int(1, 2147483647), accept = S.bool() }) },
}, function(src, data)
    local accountId = profiles[src] and profiles[src].accountId
    if not accountId then
        return false, 'loading'
    end
    local status =
        DB.scalar('SELECT status FROM mp_friends WHERE account_id = ? AND friend_id = ?', { accountId, data.id })
    if status ~= 'incoming' then
        return false, 'no_request'
    end
    local queries
    if data.accept then
        queries = {
            {
                query = "UPDATE mp_friends SET status = 'accepted' WHERE (account_id = ? AND friend_id = ?) OR (account_id = ? AND friend_id = ?)",
                values = { accountId, data.id, data.id, accountId },
            },
        }
    else
        queries = {
            {
                query = 'DELETE FROM mp_friends WHERE (account_id = ? AND friend_id = ?) OR (account_id = ? AND friend_id = ?)',
                values = { accountId, data.id, data.id, accountId },
            },
        }
    end
    if not DB.transaction(queries) then
        return false, 'database_error'
    end
    notifyFriends(data.id)
    return true, friendsOf(accountId)
end)

MP.callback.register('mp_ranked:friendRemove', {
    rate = { 6, 1 },
    schema = { S.object({ id = S.int(1, 2147483647) }) },
}, function(src, data)
    local accountId = profiles[src] and profiles[src].accountId
    if not accountId then
        return false, 'loading'
    end
    DB.update(
        'DELETE FROM mp_friends WHERE (account_id = ? AND friend_id = ?) OR (account_id = ? AND friend_id = ?)',
        { accountId, data.id, data.id, accountId }
    )
    notifyFriends(data.id)
    return true, friendsOf(accountId)
end)

local inviteCooldown = {}

local function sendInvite(src, targetAccount)
    local accountId = profiles[src] and profiles[src].accountId
    if not accountId then
        return false, 'loading'
    end
    if not targetAccount then
        return false, 'player_not_found'
    end
    if targetAccount == accountId then
        return false, 'cannot_invite_self'
    end
    local target = base:GetSource(targetAccount)
    if not target or not profiles[target] then
        return false, 'player_offline'
    end
    if matchOf[target] then
        return false, 'player_in_match'
    end
    local party = partyFor(src)
    if party.leader ~= src then
        return false, 'not_leader'
    end
    if queued[party.id] then
        return false, 'already_searching'
    end
    if partyOf[target] == party.id then
        return false, 'already_in_party'
    end
    if #party.members >= cfg.MaxPartySize then
        return false, 'party_full'
    end
    local now = os.time()
    local sent = inviteCooldown[src]
    if not sent then
        sent = {}
        inviteCooldown[src] = sent
    end
    if sent[targetAccount] and sent[targetAccount] > now then
        return false, 'invite_cooldown'
    end
    local pending = invites[target]
    if pending and pending.expires >= now and pending.from ~= src then
        return false, 'player_busy'
    end
    sent[targetAccount] = now + (cfg.InviteCooldownSeconds or 20)
    invites[target] = { party = party.id, from = src, expires = now + cfg.InviteSeconds }
    TriggerClientEvent(
        'mp_ranked:invite',
        target,
        { name = nameOf(src), avatar = Ranked.avatarOf(src), seconds = cfg.InviteSeconds }
    )
    return true
end

AddEventHandler('playerDropped', function()
    inviteCooldown[source] = nil
end)

MP.callback.register('mp_ranked:invite', {
    rate = { 5, 1 },
    schema = { S.object({ id = S.int(1, 2147483647) }) },
}, function(src, data)
    return sendInvite(src, data.id)
end)

MP.callback.register('mp_ranked:inviteId', {
    rate = { 3, 1 },
    schema = { S.object({ text = S.string(1, 32) }) },
}, function(src, data)
    if not (profiles[src] and profiles[src].accountId) then
        return false, 'loading'
    end
    return sendInvite(src, resolveAccount(data.text))
end)

MP.callback.register('mp_ranked:inviteRespond', {
    rate = { 5, 1 },
    schema = { S.object({ accept = S.bool() }) },
}, function(src, data)
    local invite = invites[src]
    invites[src] = nil
    if not invite or invite.expires < os.time() then
        return false, 'invite_expired'
    end
    if not data.accept then
        return true
    end
    local party = parties[invite.party]
    if not party or matchOf[src] then
        return false, 'invite_expired'
    end
    if queued[party.id] then
        return false, 'already_searching'
    end
    if #party.members >= cfg.MaxPartySize then
        return false, 'party_full'
    end
    leaveParty(src)
    party.members[#party.members + 1] = src
    partyOf[src] = party.id
    pushParty(party)
    base:LogLine(
        'ranked',
        ('%s joined the party of %s  |  %d members'):format(nameOf(src), nameOf(party.leader), #party.members)
    )
    return true
end)

MP.callback.register('mp_ranked:leaveParty', { rate = { 4, 1 } }, function(src)
    if matchOf[src] then
        return false, 'in_match'
    end
    leaveParty(src)
    push(src)
    return true
end)

Ranked.friendsOf = friendsOf
Ranked.resolveAccount = resolveAccount
