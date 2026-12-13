Queue = {}

local cfg = MPServerConfig.Queue
local entries = {}
local seats = {}
local joining = {}
local paused = false
local nextId = 0
local lastRefresh = 0
local FONT_TITLE = "font-family='Impact,Haettenschweiler,Arial Narrow,sans-serif'"
local FONT_TEXT = "font-family='Arial,Helvetica,sans-serif'"
local TILE_X = { 48, 252, 456, 660 }

local BANNER = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 900 392'><rect width='900' height='392' rx='22' fill='#101010'/>"
    .. "<polygon points='52,0 124,0 119,10 47,10' fill='#f2d40c'/>"
    .. "<text x='48' y='66' "
    .. FONT_TEXT
    .. " font-size='15' font-weight='700' fill='#f2d40c' letter-spacing='6'>CONNECTION QUEUE</text>"
    .. "<text x='46' y='142' "
    .. FONT_TITLE
    .. " font-size='78' fill='#ececec' letter-spacing='1'>%s</text>"
    .. "<text x='852' y='142' text-anchor='end' "
    .. FONT_TITLE
    .. " font-size='78' fill='#f2d40c'>%d%%</text>"
    .. '%s'
    .. "<rect x='48' y='300' width='804' height='8' rx='4' fill='#1b1b1b'/><rect x='48' y='300' width='%d' height='8' rx='4' fill='#f2d40c'/>"
    .. "<text x='48' y='348' "
    .. FONT_TEXT
    .. " font-size='17' fill='#ececec' fill-opacity='.62'>%s</text></svg>"

local TILE = "<rect x='%d' y='176' width='192' height='96' rx='14' fill='#1b1b1b'/>"
    .. "<text x='%d' y='208' "
    .. FONT_TEXT
    .. " font-size='13' font-weight='700' fill='#ececec' fill-opacity='.62' letter-spacing='3'>%s</text>"
    .. "<text x='%d' y='252' "
    .. FONT_TITLE
    .. " font-size='36' fill='%s'>%s</text>"

local XML = { ['&'] = '&amp;', ['<'] = '&lt;', ['>'] = '&gt;', ["'"] = '&#39;', ['"'] = '&quot;' }

local function xml(text)
    return (tostring(text):gsub('[&<>\'"]', XML))
end

local function maxSlots()
    return GetConvarInt('sv_maxclients', 48)
end

local function joiningCount()
    local count = 0
    for _ in pairs(joining) do
        count = count + 1
    end
    return count
end

local function tierOf(points)
    for _, tier in ipairs(cfg.Tiers) do
        if points >= tier.points then
            return tier.label
        end
    end
    return 'Standard'
end

local function refresh(force)
    local now = os.time()
    if not force and now == lastRefresh then
        return
    end
    lastRefresh = now

    for license, expires in pairs(joining) do
        if expires <= now then
            joining[license] = nil
        end
    end
    for license, seat in pairs(seats) do
        if seat.expires <= now then
            seats[license] = nil
        end
    end

    for _, entry in ipairs(entries) do
        entry.score = entry.points + math.floor((now - entry.enteredAt) / 60) * cfg.AgingPointsPerMinute
    end
    table.sort(entries, function(a, b)
        if a.front ~= b.front then
            return a.front
        end
        if a.score ~= b.score then
            return a.score > b.score
        end
        if a.enteredAt ~= b.enteredAt then
            return a.enteredAt < b.enteredAt
        end
        return a.id < b.id
    end)

    local used = GetNumPlayerIndices() + joiningCount()
    local limit = maxSlots()
    for position, entry in ipairs(entries) do
        entry.position = position
        entry.peak = math.max(entry.peak or 0, position)
        if not entry.granted and now >= entry.readyAt and (entry.reserved or not paused) then
            local cap = entry.reserved and limit or limit - cfg.ReservedSlots
            if used < cap then
                entry.granted = true
                joining[entry.license] = now + cfg.JoinReserveSeconds
                used = used + 1
            end
        end
    end
end

local function detach(entry)
    for i, other in ipairs(entries) do
        if other == entry then
            table.remove(entries, i)
            return
        end
    end
end

local function findEntry(id)
    for _, entry in ipairs(entries) do
        if entry.id == id then
            return entry
        end
    end
    return nil
end

local function manualPoints(accountId)
    if not accountId then
        return 0
    end
    local points = DB.scalar(
        [[
        SELECT points FROM mp_queue_priority
        WHERE account_id = ? AND (expires_at IS NULL OR expires_at > NOW())
    ]],
        { accountId }
    )
    return tonumber(points) or 0
end

local function formatTime(seconds)
    return ('%02d:%02d'):format(math.floor(seconds / 60), seconds % 60)
end

local function banner(progress, stats, status)
    local tiles = {}
    for i, item in ipairs(stats) do
        local x = TILE_X[i]
        tiles[i] = TILE:format(x, x + 18, xml(item[1]), x + 18, i == 1 and '#f2d40c' or '#ececec', xml(item[2]))
    end
    local svg = BANNER:format(xml(MPConfig.Core.ServerName), progress, table.concat(tiles), math.max(8, math.floor(progress * 8.04)), xml(status))
    local encoded = svg:gsub('[%%#<>"%s]', function(c)
        return ('%%%02X'):format(c:byte())
    end)
    return 'data:image/svg+xml;charset=utf-8,' .. encoded
end

local function buildCard(entry, now)
    local progress = math.floor(((entry.peak - entry.position + 1) / math.max(entry.peak, 1)) * 100 + 0.5)
    local countdown = entry.readyAt - now
    if countdown > 0 then
        progress = math.min(progress, math.floor((1 - countdown / cfg.MinWaitSeconds) * 100))
    end
    progress = math.max(0, math.min(100, progress))
    local status
    if paused then
        status = 'Staff paused the queue. Your place is safe.'
    elseif countdown > 0 then
        status = ('Preparing your connection  %ds'):format(countdown)
    else
        status = cfg.Tips[math.floor(now / 12) % #cfg.Tips + 1]
    end
    local stats = {
        { 'POSITION', ('%d / %d'):format(entry.position, #entries) },
        { 'WAITING', formatTime(now - entry.enteredAt) },
        { 'PRIORITY', tierOf(entry.points) },
        { 'ONLINE', ('%d / %d'):format(GetNumPlayerIndices(), maxSlots()) },
    }
    local body = {
        {
            type = 'Image',
            url = banner(progress, stats, status),
            size = 'stretch',
            altText = ('Connection queue. Position %s. %s'):format(stats[1][2], status),
        },
    }
    local card = {
        type = 'AdaptiveCard',
        version = '1.2',
        ['$schema'] = 'http://adaptivecards.io/schemas/adaptive-card.json',
        body = body,
    }
    local invite = MPServerConfig.Discord.InviteUrl
    if invite then
        card.actions = { { type = 'Action.OpenUrl', title = 'Join our Discord', url = invite } }
    end
    return json.encode(card)
end

local function waitLoop(src, entry, deferrals)
    local shownAt = 0
    while true do
        if entry.removed then
            return false, 'Staff removed you from the queue.'
        end
        if entry.granted then
            return true
        end
        if not GetPlayerName(src) then
            seats[entry.license] = { enteredAt = entry.enteredAt, expires = os.time() + cfg.SeatGraceSeconds }
            return false
        end
        local now = os.time()
        if now < entry.readyAt or now - shownAt >= cfg.CardInterval then
            shownAt = now
            deferrals.presentCard(buildCard(entry, now))
        end
        Wait(1000)
        refresh(false)
    end
end

function Queue.wait(src, license, accountId, name, deferrals)
    local rankPoints, reserved = Authority.queueStanding(accountId, cfg.RankPointsMultiplier)
    if #entries >= cfg.MaxSize and not reserved then
        return false, 'The queue is full right now. Please try again shortly.'
    end
    local seat = seats[license]
    seats[license] = nil
    nextId = nextId + 1
    local entry = {
        id = nextId,
        license = license,
        accountId = accountId,
        name = name,
        rankPoints = rankPoints,
        points = math.max(manualPoints(accountId), rankPoints),
        reserved = reserved,
        front = false,
        enteredAt = seat and seat.enteredAt or os.time(),
        readyAt = os.time() + cfg.MinWaitSeconds,
    }
    entries[#entries + 1] = entry
    refresh(true)
    local ok, admitted, reason = pcall(waitLoop, src, entry, deferrals)
    detach(entry)
    if not ok then
        error(admitted, 0)
    end
    return admitted, reason
end

function Queue.state()
    refresh(true)
    local now = os.time()
    local list = {}
    for i, entry in ipairs(entries) do
        list[i] = {
            id = entry.id,
            position = entry.position,
            accountId = entry.accountId,
            name = entry.name,
            points = entry.points,
            tier = tierOf(entry.points),
            waited = now - entry.enteredAt,
            reserved = entry.reserved,
            front = entry.front,
        }
    end
    return {
        paused = paused,
        online = GetNumPlayerIndices(),
        joining = joiningCount(),
        maxSlots = maxSlots(),
        reservedSlots = cfg.ReservedSlots,
        maxPoints = cfg.MaxPoints,
        tiers = cfg.Tiers,
        entries = list,
    }
end

function Queue.setPaused(value)
    paused = value == true
    refresh(true)
    return true
end

function Queue.entryAccount(id)
    local entry = findEntry(id)
    if not entry then
        return false
    end
    return true, entry.accountId
end

function Queue.remove(id)
    local entry = findEntry(id)
    if not entry then
        return false, 'entry_not_found'
    end
    entry.removed = true
    return true
end

function Queue.front(id)
    local entry = findEntry(id)
    if not entry then
        return false, 'entry_not_found'
    end
    entry.front = true
    refresh(true)
    return true
end

local function applyLive(accountId, points)
    for _, entry in ipairs(entries) do
        if entry.accountId == accountId then
            entry.points = math.max(points, entry.rankPoints)
        end
    end
    refresh(true)
end

function Queue.setPriority(accountId, points, days, note, grantedBy)
    if math.type(points) ~= 'integer' or points < 1 or points > cfg.MaxPoints then
        return false, 'invalid_points'
    end
    local expires = days and 'DATE_ADD(NOW(), INTERVAL ? DAY)' or 'NULL'
    local params = { accountId, points, note, grantedBy }
    if days then
        params[5] = days
    end
    local result = DB.query(
        ([[
        INSERT INTO mp_queue_priority (account_id, points, note, granted_by, expires_at)
        VALUES (?, ?, ?, ?, %s)
        ON DUPLICATE KEY UPDATE points = VALUES(points), note = VALUES(note),
            granted_by = VALUES(granted_by), expires_at = VALUES(expires_at)
    ]]):format(expires),
        params
    )
    if result == nil then
        return false, 'database_error'
    end
    applyLive(accountId, points)
    return true
end

function Queue.removePriority(accountId)
    if DB.update('DELETE FROM mp_queue_priority WHERE account_id = ?', { accountId }) == nil then
        return false, 'database_error'
    end
    applyLive(accountId, 0)
    return true
end

function Queue.priorities()
    if DB.update('DELETE FROM mp_queue_priority WHERE expires_at IS NOT NULL AND expires_at <= NOW()') == nil then
        return nil
    end
    return DB.query([[
        SELECT q.account_id AS accountId, a.name, q.points, q.note,
            CAST(UNIX_TIMESTAMP(q.expires_at) AS UNSIGNED) * 1000 AS expiresAt
        FROM mp_queue_priority q
        JOIN mp_accounts a ON a.id = q.account_id
        ORDER BY q.points DESC, q.account_id ASC
        LIMIT 200
    ]])
end

AddEventHandler('playerJoining', function()
    local license = GetPlayerIdentifierByType(source, MPConfig.Core.PrimaryIdentifier)
    if license then
        joining[license] = nil
    end
end)
