Scoring = {}

function Scoring.new()
    return { events = {}, score = 0, notifiedAt = 0, storedMinute = 0, storedCount = 0 }
end

function Scoring.add(entry, now, severity, window)
    local kept, total = {}, 0
    for _, event in ipairs(entry.events) do
        if now - event.t < window then
            kept[#kept + 1] = event
            total = total + event.s
        end
    end
    kept[#kept + 1] = { t = now, s = severity }
    entry.events = kept
    entry.score = total + severity
    return entry.score
end

function Scoring.allowStore(entry, now, limit)
    local minute = now // 60
    if entry.storedMinute ~= minute then
        entry.storedMinute = minute
        entry.storedCount = 0
    end
    if entry.storedCount >= limit then
        return false
    end
    entry.storedCount = entry.storedCount + 1
    return true
end
