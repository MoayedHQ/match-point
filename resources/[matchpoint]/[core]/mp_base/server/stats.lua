Stats = {}

local SAMPLE_INTERVAL = 300000
local CLEAN_INTERVAL = 86400000
local CACHE_SECONDS = 20
local PAGE_SIZE = 50

local cache = nil
local cachedAt = 0

local function onlineCount()
    local count = 0
    for _, session in pairs(Players.all()) do
        if session.state == 'loaded' then
            count = count + 1
        end
    end
    return count
end

local function number(sql, params)
    return tonumber(DB.scalar(sql, params)) or 0
end

function Stats.closeStale()
    return DB.update("UPDATE mp_player_sessions SET left_at = NOW(), reason = 'Server restart' WHERE left_at IS NULL")
        ~= nil
end

function Stats.open(session)
    DiscordLog.connection(true, session)
    MySQL.insert('INSERT INTO mp_player_sessions (account_id, name) VALUES (?, ?)', { session.accountId, session.name })
end

function Stats.close(session, reason)
    local text = MP.util.sanitizeText(tostring(reason or ''), 120)
    DiscordLog.connection(false, session, text)
    MySQL.update('UPDATE mp_player_sessions SET left_at = NOW(), reason = ? WHERE account_id = ? AND left_at IS NULL', {
        text ~= '' and text or nil,
        session.accountId,
    })
end

function Stats.dashboard()
    local now = os.time()
    if cache and now - cachedAt < CACHE_SECONDS then
        cache.online = onlineCount()
        return cache
    end
    local online = onlineCount()
    cache = {
        online = online,
        maxPlayers = GetConvarInt('sv_maxclients', 48),
        peakToday = math.max(
            online,
            number('SELECT COALESCE(MAX(online), 0) FROM mp_online_samples WHERE sampled_at >= CURDATE()')
        ),
        joinsToday = number('SELECT COUNT(*) FROM mp_player_sessions WHERE joined_at >= CURDATE()'),
        joinsYesterday = number(
            'SELECT COUNT(*) FROM mp_player_sessions WHERE joined_at >= CURDATE() - INTERVAL 1 DAY AND joined_at < CURDATE()'
        ),
        uniqueToday = number('SELECT COUNT(DISTINCT account_id) FROM mp_player_sessions WHERE joined_at >= CURDATE()'),
        newToday = number('SELECT COUNT(*) FROM mp_accounts WHERE created_at >= CURDATE()'),
        newYesterday = number(
            'SELECT COUNT(*) FROM mp_accounts WHERE created_at >= CURDATE() - INTERVAL 1 DAY AND created_at < CURDATE()'
        ),
        avgSession = number([[
            SELECT COALESCE(AVG(TIMESTAMPDIFF(SECOND, joined_at, left_at)), 0) FROM mp_player_sessions
            WHERE left_at IS NOT NULL AND joined_at >= NOW() - INTERVAL 7 DAY
        ]]),
        matchesToday = number('SELECT COUNT(*) FROM mp_rank_matches WHERE created_at >= CURDATE()'),
        onlineSeries = DB.query([[
            SELECT CAST(UNIX_TIMESTAMP(sampled_at) AS UNSIGNED) * 1000 AS t, online AS v FROM mp_online_samples
            WHERE sampled_at >= NOW() - INTERVAL 1 DAY ORDER BY sampled_at
        ]]) or {},
        dailyJoins = DB.query([[
            SELECT DATE_FORMAT(joined_at, '%Y-%m-%d') AS day, COUNT(*) AS joins, COUNT(DISTINCT account_id) AS players
            FROM mp_player_sessions WHERE joined_at >= CURDATE() - INTERVAL 13 DAY
            GROUP BY day ORDER BY day
        ]]) or {},
        punishments = DB.query([[
            SELECT type, COUNT(*) AS total FROM mp_punishments
            WHERE created_at >= NOW() - INTERVAL 30 DAY GROUP BY type ORDER BY total DESC
        ]]) or {},
        topPlaytime = DB.query([[
            SELECT id AS accountId, name, playtime_seconds AS seconds FROM mp_accounts
            WHERE playtime_seconds > 0 ORDER BY playtime_seconds DESC LIMIT 5
        ]]) or {},
    }
    cachedAt = now
    return cache
end

function Stats.sessions(filters)
    local where, params = {}, {}
    if filters.query then
        where[#where + 1] = "s.name LIKE ? ESCAPE '\\\\'"
        params[#params + 1] = '%' .. filters.query:gsub('[\\%%_]', '\\%0') .. '%'
    end
    if filters.view == 'online' then
        where[#where + 1] = 's.left_at IS NULL'
    end
    if filters.view == 'staff' then
        local staff = Authority.engine:ranksWith('admin.menu')
        if #staff == 0 then
            return {}
        end
        where[#where + 1] = ('r.rank_name IN (%s)'):format(DB.placeholders(#staff))
        for _, name in ipairs(staff) do
            params[#params + 1] = name
        end
    end
    if filters.beforeId then
        where[#where + 1] = 's.id < ?'
        params[#params + 1] = filters.beforeId
    end
    params[#params + 1] = PAGE_SIZE
    return DB.query(
        ([[
        SELECT s.id, s.account_id AS accountId, s.name, s.reason, r.rank_name AS rankName,
            CAST(UNIX_TIMESTAMP(s.joined_at) AS UNSIGNED) * 1000 AS joinedAt,
            CAST(UNIX_TIMESTAMP(s.left_at) AS UNSIGNED) * 1000 AS leftAt,
            TIMESTAMPDIFF(SECOND, s.joined_at, COALESCE(s.left_at, NOW())) AS duration
        FROM mp_player_sessions s
        LEFT JOIN mp_role_state r ON r.account_id = s.account_id
        %s ORDER BY s.id DESC LIMIT ?
    ]]):format(#where > 0 and ('WHERE ' .. table.concat(where, ' AND ')) or ''),
        params
    )
end

function Stats.start()
    CreateThread(function()
        while true do
            local bucket = os.time() - os.time() % 300
            MySQL.insert(
                'INSERT IGNORE INTO mp_online_samples (sampled_at, online) VALUES (FROM_UNIXTIME(?), ?)',
                { bucket, onlineCount() }
            )
            Wait(SAMPLE_INTERVAL)
        end
    end)
    CreateThread(function()
        while true do
            MySQL.update('DELETE FROM mp_online_samples WHERE sampled_at < NOW() - INTERVAL 30 DAY')
            MySQL.update('DELETE FROM mp_player_sessions WHERE joined_at < NOW() - INTERVAL 180 DAY')
            Wait(CLEAN_INTERVAL)
        end
    end)
end
