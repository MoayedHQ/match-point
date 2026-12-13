Queue = {}

local cfg = MPServerConfig.Queue
local entries = {}
local seats = {}
local joining = {}
local paused = false
local nextId = 0
local lastRefresh = 0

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

local function buildMessage(entry, now)
    local countdown = entry.readyAt - now
    local status
    if paused then
        status = 'The queue is paused by staff. Your place is safe.'
    elseif countdown > 0 then
        status = ('Preparing your connection... %ds'):format(countdown)
    else
        status = 'Please wait, you will join automatically.'
    end
    return ((MPConfig.Core.ServerName ~= '' and (MPConfig.Core.ServerName .. ' | ') or '') .. 'You are in queue: %d / %d | Waiting %s | Priority: %s | Online: %d / %d\n%s'):format(
        entry.position,
        #entries,
        formatTime(now - entry.enteredAt),
        tierOf(entry.points),
        GetNumPlayerIndices(),
        maxSlots(),
        status
    )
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
            deferrals.update(buildMessage(entry, now))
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
