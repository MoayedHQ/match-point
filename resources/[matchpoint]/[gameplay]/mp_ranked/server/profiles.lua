local cfg = MPConfig.Ranked
local base = exports.mp_base
local function started(name)
    return GetResourceState(name) == 'started'
end
local profiles = Ranked.profiles
local matches = Ranked.matches
local matchOf = Ranked.matchOf
local tierOf = Ranked.tierOf
local push = Ranked.push
local S = MP.schema

local TOP_KEY = 'mp:ranked:top3'
local BOARD_KEY = 'mp:ranked:top50'
local BOARD_SIZE = 50

local function savedProfile(accountId)
    DB.update('INSERT IGNORE INTO mp_rank_profiles (account_id, rating) VALUES (?, ?)', { accountId, cfg.StartRating })
    return DB.single(
        'SELECT rating, wins, losses, draws, kills, deaths, matches, streak, best_streak, queue_ban_until FROM mp_rank_profiles WHERE account_id = ?',
        { accountId }
    )
end

local function loadProfile(src, accountId)
    if not Ranked.migrated then
        return
    end
    local row = savedProfile(accountId)
    if not row or not GetPlayerName(src) then
        return
    end
    profiles[src] = {
        accountId = accountId,
        rating = row.rating,
        wins = row.wins,
        losses = row.losses,
        draws = row.draws,
        kills = row.kills,
        deaths = row.deaths,
        matches = row.matches,
        streak = tonumber(row.streak) or 0,
        bestStreak = tonumber(row.best_streak) or 0,
        banUntil = tonumber(row.queue_ban_until) or 0,
    }
    push(src)
end

local dashboardCache = nil
local dashboardAt = 0

local function publishTop()
    if not Ranked.migrated then
        return
    end
    dashboardCache = nil
    local rows = DB.query(
        [[
        SELECT p.account_id, p.rating, p.wins, p.losses, p.kills, p.deaths, a.name, a.avatar FROM mp_rank_profiles p
        JOIN mp_accounts a ON a.id = p.account_id
        WHERE p.matches > 0 ORDER BY p.rating DESC, p.wins DESC, p.account_id ASC LIMIT ?
    ]],
        { BOARD_SIZE }
    )
    if not rows then
        return
    end
    local podium, board = {}, {}
    for i, row in ipairs(rows) do
        local tier = tierOf(row.rating)
        board[i] = {
            rank = i,
            name = row.name,
            rating = row.rating,
            wins = row.wins,
            losses = row.losses,
            kills = row.kills,
            deaths = row.deaths,
            tier = tier.name,
            color = tier.color,
            avatar = row.avatar,
        }
        if i <= 3 then
            local look = started('mp_appearance') and exports.mp_appearance:GetAppearance(row.account_id) or nil
            podium[i] = {
                rank = i,
                accountId = row.account_id,
                name = row.name,
                rating = row.rating,
                wins = row.wins,
                tier = tier.name,
                color = tier.color,
                appearance = look or nil,
                avatar = row.avatar,
            }
        end
    end
    GlobalState[TOP_KEY] = podium
    GlobalState[BOARD_KEY] = board
end

local function leaderboard()
    return DB.query([[
        SELECT p.account_id AS id, a.name, a.avatar, p.rating, p.wins, p.losses FROM mp_rank_profiles p
        JOIN mp_accounts a ON a.id = p.account_id
        WHERE p.matches > 0 ORDER BY p.rating DESC, p.wins DESC, p.account_id ASC LIMIT 10
    ]]) or {}
end

local function bestTeams()
    local rows = DB.query([[
        SELECT t.members, t.mode, COUNT(*) AS games, SUM(t.won) AS wins FROM (
            SELECT GROUP_CONCAT(mp.account_id ORDER BY mp.account_id) AS members, m.mode,
                IF(m.winner = mp.team, 1, 0) AS won
            FROM mp_rank_match_players mp
            JOIN mp_rank_matches m ON m.id = mp.match_id
            WHERE m.mode <> '1v1'
            GROUP BY mp.match_id, mp.team, m.mode, m.winner
            HAVING COUNT(*) >= 2
        ) t
        GROUP BY t.members, t.mode ORDER BY wins DESC, games ASC LIMIT 5
    ]]) or {}
    local ids, marks = {}, {}
    for _, row in ipairs(rows) do
        for id in tostring(row.members):gmatch('%d+') do
            if not marks[id] then
                marks[id] = true
                ids[#ids + 1] = math.tointeger(tonumber(id))
            end
        end
    end
    local names = {}
    if #ids > 0 then
        local holes = {}
        for i = 1, #ids do
            holes[i] = '?'
        end
        for _, row in
            ipairs(
                DB.query('SELECT id, name FROM mp_accounts WHERE id IN (' .. table.concat(holes, ',') .. ')', ids) or {}
            )
        do
            names[tostring(row.id)] = row.name
        end
    end
    local out = {}
    for i, row in ipairs(rows) do
        local members = {}
        for id in tostring(row.members):gmatch('%d+') do
            members[#members + 1] = names[id] or 'Unknown'
        end
        out[i] = { names = members, mode = row.mode, games = tonumber(row.games) or 0, wins = tonumber(row.wins) or 0 }
    end
    return out
end

local function dashboard()
    local now = os.time()
    if dashboardCache and now - dashboardAt < 30 then
        return dashboardCache
    end
    local boards = cfg.Leaderboards or {}
    local function top(order, where)
        local rows = DB.query(([[
            SELECT p.account_id AS id, a.name, a.avatar, p.rating, p.wins, p.losses, p.kills, p.deaths, p.matches,
                p.streak, p.best_streak AS best FROM mp_rank_profiles p
            JOIN mp_accounts a ON a.id = p.account_id
            WHERE %s ORDER BY %s, p.account_id ASC LIMIT 10
        ]]):format(where or 'p.matches > 0', order)) or {}
        for _, row in ipairs(rows) do
            local tier = tierOf(row.rating)
            row.tier = tier.name
            row.color = tier.color
        end
        return rows
    end
    dashboardCache = {
        rating = top('p.rating DESC, p.wins DESC'),
        kills = top('p.kills DESC, p.deaths ASC'),
        wins = top('p.wins DESC, p.losses ASC'),
        streak = top('p.streak DESC, p.best_streak DESC, p.rating DESC', 'p.streak > 0'),
        kd = top(
            '(p.kills / GREATEST(p.deaths, 1)) DESC, p.kills DESC',
            ('p.matches >= %d'):format(math.max(1, math.tointeger(boards.KdMinMatches) or 3))
        ),
        teams = bestTeams(),
        matches = tonumber(DB.scalar('SELECT COUNT(*) FROM mp_rank_matches')) or 0,
    }
    dashboardAt = now
    return dashboardCache
end

exports('Dashboard', dashboard)

MP.callback.register('mp_ranked:dashboard', { rate = { 4, 1 } }, function()
    return true, dashboard()
end)

local arenaNames = {}
for _, arena in ipairs(MPConfig.Arenas or {}) do
    arenaNames[arena.key] = arena.name
end

local PROFILE_TTL = 10
local HISTORY_LIMIT = 200
local RECENT_LIMIT = 20
local profileCache = {}

local function num(value)
    return tonumber(value) or 0
end

local function holes(count)
    local out = {}
    for i = 1, count do
        out[i] = '?'
    end
    return table.concat(out, ',')
end

local function rivals(column, other, accountId)
    local rows = DB.query(
        ([[
        SELECT k.%s AS id, a.name, SUM(k.kills) AS kills FROM mp_rank_kills k
        JOIN mp_accounts a ON a.id = k.%s
        WHERE k.%s = ? GROUP BY k.%s, a.name ORDER BY kills DESC, id ASC LIMIT 5
    ]]):format(other, other, column, other),
        { accountId }
    ) or {}
    local out = {}
    for i, row in ipairs(rows) do
        out[i] = { id = num(row.id), name = row.name, kills = num(row.kills) }
    end
    return out
end

local function outcomeOf(row)
    if num(row.left_early) == 1 then
        return 'L'
    end
    if not row.winner or row.winner == '' then
        return 'D'
    end
    return row.winner == row.team and 'W' or 'L'
end

local function rosterFor(ids, accountId)
    local out = {}
    if #ids == 0 then
        return out
    end
    local rows = DB.query(
        ([[
        SELECT mp.match_id, mp.account_id, mp.team, mp.kills, mp.deaths, mp.rating_after, a.name FROM mp_rank_match_players mp
        JOIN mp_accounts a ON a.id = mp.account_id
        WHERE mp.match_id IN (%s) ORDER BY mp.kills DESC, mp.deaths ASC
    ]]):format(holes(#ids)),
        ids
    ) or {}
    for _, row in ipairs(rows) do
        local key = num(row.match_id)
        out[key] = out[key] or {}
        if num(row.account_id) ~= accountId then
            out[key][#out[key] + 1] = {
                id = num(row.account_id),
                name = row.name,
                team = row.team,
                kills = num(row.kills),
                deaths = num(row.deaths),
                tier = tierOf(num(row.rating_after)).name,
            }
        end
    end
    return out
end

local function buildProfile(accountId)
    local row = DB.single(
        [[
        SELECT p.rating, p.wins, p.losses, p.draws, p.kills, p.deaths, p.matches, a.name, a.avatar FROM mp_rank_profiles p
        JOIN mp_accounts a ON a.id = p.account_id WHERE p.account_id = ?
    ]],
        { accountId }
    )
    if not row then
        return nil
    end
    local rating, wins = num(row.rating), num(row.wins)
    local tier, nextTier = tierOf(rating)
    local position = nil
    if num(row.matches) > 0 then
        position = num(DB.scalar(
            [[
            SELECT COUNT(*) FROM mp_rank_profiles WHERE matches > 0 AND
            (rating > ? OR (rating = ? AND wins > ?) OR (rating = ? AND wins = ? AND account_id < ?))
        ]],
            { rating, rating, wins, rating, wins, accountId }
        )) + 1
    end
    local history = DB.query(
        [[
        SELECT m.id, m.mode, m.arena, m.winner, m.score_a, m.score_b, FLOOR(UNIX_TIMESTAMP(m.created_at)) AS at,
            mp.team, mp.kills, mp.deaths, mp.rating_before, mp.rating_after, mp.left_early
        FROM mp_rank_match_players mp JOIN mp_rank_matches m ON m.id = mp.match_id
        WHERE mp.account_id = ? ORDER BY m.id DESC LIMIT ?
    ]],
        { accountId, HISTORY_LIMIT }
    ) or {}

    local peak, bestKills, leftEarly = rating, 0, 0
    local streak, streakKind, bestStreak, run = 0, nil, 0, 0
    local modeStats, arenaStats = {}, {}
    local trend = {}
    for i = #history, 1, -1 do
        local h = history[i]
        local outcome = outcomeOf(h)
        peak = math.max(peak, num(h.rating_after))
        bestKills = math.max(bestKills, num(h.kills))
        if num(h.left_early) == 1 then
            leftEarly = leftEarly + 1
        end
        if outcome == 'W' then
            run = run + 1
        else
            run = 0
        end
        bestStreak = math.max(bestStreak, run)
        local m = modeStats[h.mode] or { key = h.mode, games = 0, wins = 0, kills = 0, deaths = 0 }
        m.games = m.games + 1
        m.kills = m.kills + num(h.kills)
        m.deaths = m.deaths + num(h.deaths)
        if outcome == 'W' then
            m.wins = m.wins + 1
        end
        modeStats[h.mode] = m
        local a = arenaStats[h.arena] or { key = h.arena, name = arenaNames[h.arena] or h.arena, games = 0, wins = 0 }
        a.games = a.games + 1
        if outcome == 'W' then
            a.wins = a.wins + 1
        end
        arenaStats[h.arena] = a
        if i <= 30 then
            trend[#trend + 1] = num(h.rating_after)
        end
    end
    for _, h in ipairs(history) do
        local outcome = outcomeOf(h)
        if outcome == 'D' then
            break
        end
        if not streakKind then
            streakKind = outcome
        end
        if outcome ~= streakKind then
            break
        end
        streak = streak + 1
    end

    local ids = {}
    for i = 1, math.min(RECENT_LIMIT, #history) do
        ids[i] = num(history[i].id)
    end
    local rosters = rosterFor(ids, accountId)
    local recent = {}
    local recentKills, recentDeaths, recentDelta = 0, 0, 0
    for i = 1, #ids do
        local h = history[i]
        local mine = h.team == 'B' and num(h.score_b) or num(h.score_a)
        local theirs = h.team == 'B' and num(h.score_a) or num(h.score_b)
        local allies, enemies = {}, {}
        for _, other in ipairs(rosters[ids[i]] or {}) do
            local list = other.team == h.team and allies or enemies
            list[#list + 1] = other
        end
        local delta = num(h.rating_after) - num(h.rating_before)
        recentKills = recentKills + num(h.kills)
        recentDeaths = recentDeaths + num(h.deaths)
        recentDelta = recentDelta + delta
        recent[i] = {
            id = ids[i],
            mode = h.mode,
            arena = arenaNames[h.arena] or h.arena,
            outcome = outcomeOf(h),
            left = num(h.left_early) == 1,
            at = num(h.at),
            score = mine,
            against = theirs,
            kills = num(h.kills),
            deaths = num(h.deaths),
            delta = delta,
            rating = num(h.rating_after),
            allies = allies,
            enemies = enemies,
        }
    end

    local modesOut, arenasOut = {}, {}
    for _, mode in ipairs(Ranked.modeList) do
        local m = modeStats[mode.key] or { key = mode.key, games = 0, wins = 0, kills = 0, deaths = 0 }
        m.label = Ranked.modeTitle(mode.key)
        modesOut[#modesOut + 1] = m
    end
    for _, a in pairs(arenaStats) do
        arenasOut[#arenasOut + 1] = a
    end
    table.sort(arenasOut, function(x, y)
        return x.games > y.games
    end)

    return {
        id = accountId,
        name = row.name,
        avatar = row.avatar,
        rating = rating,
        tier = tier.name,
        color = tier.color,
        nextTier = nextTier and nextTier.name or nil,
        nextMin = nextTier and nextTier.min or nil,
        tierMin = tier.min,
        position = position,
        wins = wins,
        losses = num(row.losses),
        draws = num(row.draws),
        kills = num(row.kills),
        deaths = num(row.deaths),
        matches = num(row.matches),
        peak = peak,
        bestKills = bestKills,
        leftEarly = leftEarly,
        bestStreak = bestStreak,
        streak = streak,
        streakKind = streakKind,
        trend = trend,
        form = { kills = recentKills, deaths = recentDeaths, delta = recentDelta, games = #ids },
        modes = modesOut,
        arenas = arenasOut,
        recent = recent,
        victims = rivals('killer_id', 'victim_id', accountId),
        nemeses = rivals('victim_id', 'killer_id', accountId),
        now = os.time(),
    }
end

local function playerProfile(accountId)
    local now = os.time()
    local hit = profileCache[accountId]
    if hit and now - hit.at < PROFILE_TTL then
        return hit.data
    end
    for key, entry in pairs(profileCache) do
        if now - entry.at >= PROFILE_TTL then
            profileCache[key] = nil
        end
    end
    local data = buildProfile(accountId)
    if data then
        profileCache[accountId] = { at = now, data = data }
    end
    return data
end

MP.callback.register('mp_ranked:profile', {
    rate = { 6, 2 },
    schema = { S.object({ id = S.optional(S.int(1, 2147483647)) }) },
}, function(src, data)
    if not Ranked.migrated then
        return false, 'profile_loading'
    end
    local accountId = data.id or base:GetAccountId(src)
    if not accountId then
        return false, 'profile_loading'
    end
    local out = playerProfile(accountId)
    if not out then
        return false, 'player_not_found'
    end
    return true, out
end)

local STAT_FIELDS =
    { rating = true, wins = true, losses = true, draws = true, kills = true, deaths = true, matches = true }
local STAT_SELECT =
    'SELECT rating, wins, losses, draws, kills, deaths, matches FROM mp_rank_profiles WHERE account_id = ?'

exports('AdminStats', function(accountId)
    if not Ranked.migrated then
        return nil
    end
    local row = DB.single(STAT_SELECT, { accountId })
    if not row then
        return nil
    end
    row.tier = tierOf(row.rating).name
    return row
end)

exports('AdminSetStats', function(accountId, field, mode, amount)
    if not Ranked.migrated then
        return false, 'ranked service unavailable'
    end
    if not STAT_FIELDS[field] or (mode ~= 'set' and mode ~= 'add') or math.type(amount) ~= 'integer' then
        return false, 'invalid_request'
    end
    local src = base:GetSource(accountId)
    if src and matchOf[src] then
        return false, 'player is in a ranked match, try after it ends'
    end
    if
        not DB.update(
            'INSERT IGNORE INTO mp_rank_profiles (account_id, rating) VALUES (?, ?)',
            { accountId, cfg.StartRating }
        )
    then
        return false, 'database unavailable'
    end
    local expression = mode == 'set' and 'GREATEST(0, ?)' or ('GREATEST(0, CAST(%s AS SIGNED) + ?)'):format(field)
    local changed = DB.update(
        ('UPDATE mp_rank_profiles SET %s = %s WHERE account_id = ?'):format(field, expression),
        { amount, accountId }
    )
    if not changed then
        return false, 'database unavailable'
    end
    local row = DB.single(STAT_SELECT, { accountId })
    if not row then
        return false, 'database unavailable'
    end
    local profile = src and profiles[src]
    if profile then
        for key in pairs(STAT_FIELDS) do
            profile[key] = row[key]
        end
        push(src)
    end
    CreateThread(publishTop)
    row.tier = tierOf(row.rating).name
    return true, row
end)

Ranked.loadProfile = loadProfile
Ranked.publishTop = publishTop
Ranked.leaderboard = leaderboard
Ranked.dashboard = dashboard

function Ranked.backfillStreaks()
    local pending = tonumber(
        DB.scalar([[SELECT COUNT(*) FROM mp_rank_profiles WHERE matches > 0 AND wins > 0 AND best_streak = 0]])
    ) or 0
    if pending == 0 then
        return
    end
    local rows = DB.query([[
        SELECT mp.account_id, mp.team, mp.left_early, m.winner FROM mp_rank_match_players mp
        JOIN mp_rank_matches m ON m.id = mp.match_id ORDER BY mp.match_id ASC
    ]]) or {}
    local runs = {}
    for _, row in ipairs(rows) do
        local run = runs[row.account_id]
        if not run then
            run = { streak = 0, best = 0 }
            runs[row.account_id] = run
        end
        if tonumber(row.left_early) == 1 then
            run.streak = 0
        elseif row.winner == row.team then
            run.streak = run.streak + 1
            run.best = math.max(run.best, run.streak)
        elseif row.winner ~= nil then
            run.streak = 0
        end
    end
    local queries = {}
    for accountId, run in pairs(runs) do
        if run.best > 0 then
            queries[#queries + 1] = {
                query = 'UPDATE mp_rank_profiles SET streak = ?, best_streak = ? WHERE account_id = ? AND best_streak = 0',
                values = { run.streak, run.best, accountId },
            }
        end
    end
    if #queries > 0 then
        DB.transaction(queries)
    end
end
