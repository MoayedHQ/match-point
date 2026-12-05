Combat = {}

local cfg = MPServerConfig.Security.Combat
local base = exports.mp_base

local ready = false
local pending = {}
local weaponNames = {}

local function unsigned(hash)
    hash = tonumber(hash) or 0
    if hash < 0 then
        hash = hash + 4294967296
    end
    return math.tointeger(hash) or 0
end

for _, item in pairs(MPConfig.Items or {}) do
    if type(item) == 'table' and type(item.weapon) == 'string' then
        weaponNames[unsigned(GetHashKey(item.weapon))] = item.label or item.weapon
    end
end

weaponNames[unsigned(GetHashKey('WEAPON_PISTOL'))] = weaponNames[unsigned(GetHashKey('WEAPON_PISTOL'))] or 'Pistol'
weaponNames[unsigned(GetHashKey('WEAPON_UNARMED'))] = 'Unarmed'

local function bump(accountId, key, amount)
    local entry = pending[accountId]
    if not entry then
        entry = {
            hits = 0,
            head_hits = 0,
            kills = 0,
            head_kills = 0,
            player_kills = 0,
            long_kills = 0,
            kill_distance = 0.0,
            deaths = 0,
        }
        pending[accountId] = entry
    end
    entry[key] = entry[key] + (amount or 1)
end

local function round(value)
    return math.floor(value * 10 + 0.5) / 10
end

local function flush()
    if not ready or not next(pending) then
        return
    end
    local batch = pending
    pending = {}
    local queries = {}
    for accountId, s in pairs(batch) do
        queries[#queries + 1] = {
            query = [[
                INSERT INTO mp_combat_stats (account_id, hits, head_hits, kills, head_kills, player_kills, long_kills, kill_distance, deaths)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE hits = hits + VALUES(hits), head_hits = head_hits + VALUES(head_hits), kills = kills + VALUES(kills),
                    head_kills = head_kills + VALUES(head_kills), player_kills = player_kills + VALUES(player_kills),
                    long_kills = long_kills + VALUES(long_kills), kill_distance = kill_distance + VALUES(kill_distance), deaths = deaths + VALUES(deaths)
            ]],
            values = {
                accountId,
                s.hits,
                s.head_hits,
                s.kills,
                s.head_kills,
                s.player_kills,
                s.long_kills,
                s.kill_distance,
                s.deaths,
            },
        }
    end
    if not DB.transaction(queries) then
        for accountId, s in pairs(batch) do
            for key, value in pairs(s) do
                bump(accountId, key, value)
            end
        end
    end
end

local logged = {}
local loggedCount = 0

local function placeOf(src)
    if GetResourceState('mp_ranked') == 'started' and exports.mp_ranked:IsInMatch(src) then
        return 'Ranked match'
    end
    return ('World %s'):format(GetPlayerRoutingBucket(src))
end

local function logKill(src, attackerAccount, entity, victimSrc, victimAccount, weapon, distance, head)
    if not cfg.LogKills or (not victimAccount and not cfg.LogNpcKills) then
        return
    end
    local now = GetGameTimer()
    if logged[entity] and now - logged[entity] < 3000 then
        return
    end
    if loggedCount > 512 then
        logged = {}
        loggedCount = 0
    end
    logged[entity] = now
    loggedCount = loggedCount + 1

    local victim = 'NPC'
    if victimAccount then
        victim = ('%s #%s'):format(GetPlayerName(victimSrc) or 'Unknown', victimAccount)
    end
    local parts = {
        ('%s #%s killed %s'):format(GetPlayerName(src) or 'Unknown', attackerAccount, victim),
        weaponNames[weapon] or ('Weapon %s'):format(weapon),
        ('%.1f m'):format(distance),
    }
    if head then
        parts[#parts + 1] = 'Headshot'
    end
    parts[#parts + 1] = placeOf(src)
    base:LogLine('kills', table.concat(parts, '  |  '))
end

local KILL_REPEAT_MS = 4000
local KILL_WINDOW_MS = 10000
local KILL_WINDOW_MAX = 12
local recentKills = {}

local function killAllowed(src, entity)
    local now = GetGameTimer()
    local entry = recentKills[src]
    if not entry or now - entry.since > KILL_WINDOW_MS then
        entry = { since = now, count = 0, victims = {} }
        recentKills[src] = entry
    end
    local last = entry.victims[entity]
    if last and now - last < KILL_REPEAT_MS then
        return false
    end
    if entry.count >= KILL_WINDOW_MAX then
        return false
    end
    entry.count = entry.count + 1
    entry.victims[entity] = now
    return true
end

AddEventHandler('playerDropped', function()
    recentKills[source] = nil
end)

local function onDamage(sender, data)
    if not ready or WasEventCanceled() or type(data) ~= 'table' then
        return
    end
    local src = math.tointeger(tonumber(sender))
    if not src then
        return
    end
    local attackerAccount = base:GetAccountId(src)
    if not attackerAccount then
        return
    end
    local entity = data.hitGlobalId and NetworkGetEntityFromNetworkId(data.hitGlobalId) or 0
    if entity == 0 or GetEntityType(entity) ~= 1 then
        return
    end
    local attackerPed = GetPlayerPed(src)
    if attackerPed == 0 or entity == attackerPed then
        return
    end

    local head = data.hitComponent == cfg.HeadComponent
    bump(attackerAccount, 'hits')
    if head then
        bump(attackerAccount, 'head_hits')
    end
    if data.willKill ~= true or not killAllowed(src, entity) then
        return
    end

    local victimAccount, victimSrc = nil, nil
    if IsPedAPlayer(entity) then
        local owner = NetworkGetEntityOwner(entity)
        if owner and GetPlayerPed(owner) == entity then
            victimSrc = owner
            victimAccount = base:GetAccountId(owner)
        end
    end
    local a, v = GetEntityCoords(attackerPed), GetEntityCoords(entity)
    local distance = #(a - v)
    bump(attackerAccount, 'kills')
    bump(attackerAccount, 'kill_distance', distance)
    if head then
        bump(attackerAccount, 'head_kills')
    end
    if distance >= cfg.LongKillDistance then
        bump(attackerAccount, 'long_kills')
    end
    if victimAccount then
        bump(attackerAccount, 'player_kills')
        bump(victimAccount, 'deaths')
    end
    local weapon = unsigned(data.weaponType)
    logKill(src, attackerAccount, entity, victimSrc, victimAccount, weapon, distance, head)
    local values = {
        attackerAccount,
        victimAccount,
        weapon,
        round(distance),
        head and 1 or 0,
        GetPlayerRoutingBucket(src),
        round(a.x),
        round(a.y),
        round(a.z),
        round(v.x),
        round(v.y),
        round(v.z),
    }
    CreateThread(function()
        DB.insert(
            [[
            INSERT INTO mp_combat_kills (attacker_account, victim_account, weapon, distance, headshot, bucket,
                attacker_x, attacker_y, attacker_z, victim_x, victim_y, victim_z)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ]],
            values
        )
    end)
end

local function ratio(a, b)
    a, b = tonumber(a) or 0, tonumber(b) or 0
    if b <= 0 then
        return 0
    end
    return a / b
end

local function rates(row)
    return {
        headKill = ratio(row.head_kills, row.kills),
        headHit = ratio(row.head_hits, row.hits),
        longKill = ratio(row.long_kills, row.kills),
        avgDistance = ratio(row.kill_distance, row.kills),
        kd = ratio(row.player_kills, math.max(1, tonumber(row.deaths) or 0)),
    }
end

function Combat.profile(accountId)
    if not ready then
        return nil
    end
    flush()
    local row = DB.single(
        'SELECT hits, head_hits, kills, head_kills, player_kills, long_kills, kill_distance, deaths FROM mp_combat_stats WHERE account_id = ?',
        { accountId }
    ) or {
        hits = 0,
        head_hits = 0,
        kills = 0,
        head_kills = 0,
        player_kills = 0,
        long_kills = 0,
        kill_distance = 0,
        deaths = 0,
    }
    local server = DB.single([[
        SELECT SUM(hits) AS hits, SUM(head_hits) AS head_hits, SUM(kills) AS kills, SUM(head_kills) AS head_kills,
            SUM(player_kills) AS player_kills, SUM(long_kills) AS long_kills, SUM(kill_distance) AS kill_distance, SUM(deaths) AS deaths
        FROM mp_combat_stats
    ]]) or {}
    local mine, avg = rates(row), rates(server)
    avg.kd = 1.0

    local flags = {}
    local f = cfg.Flags
    if (tonumber(row.kills) or 0) >= cfg.MinKillsForFlags then
        if mine.headKill >= f.HeadKillRate then
            flags[#flags + 1] = { key = 'headKill', value = mine.headKill, limit = f.HeadKillRate }
        end
        if mine.longKill >= f.LongKillRate then
            flags[#flags + 1] = { key = 'longKill', value = mine.longKill, limit = f.LongKillRate }
        end
        if mine.kd >= f.KillDeathRatio then
            flags[#flags + 1] = { key = 'kd', value = mine.kd, limit = f.KillDeathRatio }
        end
    end
    if (tonumber(row.hits) or 0) >= cfg.MinHitsForFlags and mine.headHit >= f.HeadHitRate then
        flags[#flags + 1] = { key = 'headHit', value = mine.headHit, limit = f.HeadHitRate }
    end

    local recent = DB.query(
        [[
        SELECT k.id, UNIX_TIMESTAMP(k.created_at) * 1000 AS at, k.attacker_account, k.victim_account, k.weapon, k.distance, k.headshot,
            k.attacker_x, k.attacker_y, k.attacker_z, k.victim_x, k.victim_y, k.victim_z,
            a.name AS attacker_name, v.name AS victim_name
        FROM mp_combat_kills k
        LEFT JOIN mp_accounts a ON a.id = k.attacker_account
        LEFT JOIN mp_accounts v ON v.id = k.victim_account
        WHERE k.attacker_account = ? OR k.victim_account = ?
        ORDER BY k.id DESC LIMIT ?
    ]],
        { accountId, accountId, cfg.RecentKills }
    ) or {}

    for _, kill in ipairs(recent) do
        kill.weaponName = weaponNames[unsigned(kill.weapon)]
    end
    return {
        totals = row,
        rates = mine,
        server = avg,
        flags = flags,
        recent = recent,
        longKillDistance = cfg.LongKillDistance,
    }
end

function Combat.start()
    if not cfg.Enabled then
        return
    end
    ready = true
    DB.update('DELETE FROM mp_combat_kills WHERE created_at < NOW() - INTERVAL ? DAY', { cfg.RetentionDays })
    CreateThread(function()
        while true do
            Wait(cfg.FlushSeconds * 1000)
            flush()
        end
    end)
end

Combat.flush = flush

AddEventHandler('weaponDamageEvent', onDamage)
