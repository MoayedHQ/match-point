local config = MPConfig.Identity
local base = exports.mp_base
local KEY_PREFIX = 'mp:id:'
local ENABLED_KEY = 'mp:ovh:enabled'

local names = config.Names
local entries = {}
local byAccount = {}

local function loadStyle(accountId)
    local row = DB.single(
        'SELECT name, color, font, bold, prefix, suffix FROM mp_name_styles WHERE account_id = ?',
        { accountId }
    )
    if not row then
        return nil
    end
    return {
        name = row.name,
        color = row.color,
        font = row.font,
        bold = row.bold ~= 0 and row.bold ~= false,
        prefix = row.prefix,
        suffix = row.suffix,
    }
end

local function baseName(src, accountId)
    local player = base:GetPlayer(src)
    local name = player and player.name or GetPlayerName(src) or ('Player ' .. accountId)
    name = MP.util.sanitizeText(name, names.MaxNameLength) or ''
    if name == '' then
        name = 'Player ' .. accountId
    end
    return name
end

local function publish(src)
    local entry = entries[src]
    if entry then
        local style = entry.style or {}
        GlobalState[KEY_PREFIX .. src] = {
            l = DisplayIds.label(entry.accountId, entry.displayId),
            h = entry.hidden == true,
            n = style.name or entry.name,
            c = style.color or names.DefaultColor,
            f = style.font or names.DefaultFont,
            b = style.bold ~= false,
            p = style.prefix,
            s = style.suffix,
        }
    else
        GlobalState[KEY_PREFIX .. src] = nil
    end
end

local function track(src, accountId)
    local displayId = DB.scalar('SELECT display_id FROM mp_display_ids WHERE account_id = ?', { accountId })
    if displayId == nil then
        print(('^3[mp_identity] could not load display id for #%d, falling back to permanent id^7'):format(accountId))
        displayId = false
    end
    if base:GetSource(accountId) ~= src then
        return
    end
    local style = loadStyle(accountId)
    if base:GetSource(accountId) ~= src then
        return
    end
    local previous = entries[src]
    entries[src] = {
        accountId = accountId,
        displayId = displayId or nil,
        hidden = previous and previous.hidden or false,
        name = baseName(src, accountId),
        style = style,
    }
    byAccount[accountId] = src
    publish(src)
end

local function untrack(src)
    local entry = entries[src]
    if not entry then
        return
    end
    entries[src] = nil
    if byAccount[entry.accountId] == src then
        byAccount[entry.accountId] = nil
    end
    publish(src)
end

AddEventHandler('mp:playerLoaded', function(src, accountId)
    track(src, accountId)
end)
AddEventHandler('mp:playerUnloaded', function(src)
    untrack(src)
end)

local function findAccountByDisplayId(displayId)
    for _, entry in pairs(entries) do
        if entry.displayId == displayId then
            return entry.accountId
        end
    end
    local accountId = DB.scalar('SELECT account_id FROM mp_display_ids WHERE display_id = ?', { displayId })
    return accountId or nil
end

local function getDisplayId(accountId)
    local src = byAccount[accountId]
    if src and entries[src] then
        return entries[src].displayId
    end
    local displayId = DB.scalar('SELECT display_id FROM mp_display_ids WHERE account_id = ?', { accountId })
    return displayId or nil
end

local function logChange(title, actor, accountId, from, to)
    local src = byAccount[accountId]
    local target = src and GetPlayerName(src) or 'Offline player'
    base:LogEvent('character', title, {
        { name = 'By', value = ('%s  #%s'):format(actor.name or 'Console', actor.accountId or 0), inline = true },
        { name = 'Player', value = ('%s  #%s'):format(target, accountId), inline = true },
        { name = 'From', value = from, inline = true },
        { name = 'To', value = to, inline = true },
    })
end

local function styleText(style)
    if type(style) ~= 'table' then
        return 'Default'
    end
    local parts = {}
    if style.prefix and style.prefix ~= '' then
        parts[#parts + 1] = style.prefix
    end
    parts[#parts + 1] = style.name or 'Unnamed'
    if style.suffix and style.suffix ~= '' then
        parts[#parts + 1] = style.suffix
    end
    local text = table.concat(parts, ' ')
    if style.color then
        text = ('%s  (%s)'):format(text, tostring(style.color))
    end
    return text
end

local function setDisplayId(actorSrc, accountId, value)
    if not base:HasPermission(actorSrc, 'identity.display.set') then
        return false, 'forbidden'
    end
    if math.type(accountId) ~= 'integer' then
        return false, 'invalid account'
    end

    local actorAccount = actorSrc ~= 0 and base:GetAccountId(actorSrc) or nil
    if actorAccount ~= accountId then
        local allowed, reason = base:CanTargetAccount(actorSrc, accountId)
        if not allowed then
            return false, reason
        end
    end

    if value ~= nil then
        local ok, normalized = DisplayIds.validate(value, config)
        if not ok then
            return false, normalized
        end
        value = normalized
    end

    local actor = base:GetActor(actorSrc)
    local actorId, actorName = actor.accountId, actor.name
    local outcome = {}
    local committed, err = DB.atomic(function(query)
        local account = query('SELECT id FROM mp_accounts WHERE id = ? FOR UPDATE', { accountId })
        if not account[1] then
            outcome.error = 'account not found'
            return false
        end
        local current = query('SELECT display_id FROM mp_display_ids WHERE account_id = ? FOR UPDATE', { accountId })
        local old = current[1] and current[1].display_id or nil
        outcome.old = old
        if old == value then
            outcome.unchanged = true
            return true
        end

        if value ~= nil then
            local taken = query('SELECT account_id FROM mp_display_ids WHERE display_id = ? FOR UPDATE', { value })
            if taken[1] and taken[1].account_id ~= accountId then
                outcome.error = 'display id is already used by another player'
                return false
            end
            local clash = query('SELECT id FROM mp_accounts WHERE id = ? AND id <> ?', { value, accountId })
            if clash[1] then
                outcome.error = "display id equals another player's permanent id"
                return false
            end
            if old ~= nil then
                query(
                    'UPDATE mp_display_ids SET display_id = ?, updated_by = ? WHERE account_id = ?',
                    { value, actorId, accountId }
                )
            else
                query(
                    'INSERT INTO mp_display_ids (account_id, display_id, updated_by) VALUES (?, ?, ?)',
                    { accountId, value, actorId }
                )
            end
        else
            query('DELETE FROM mp_display_ids WHERE account_id = ?', { accountId })
        end

        query(
            'INSERT INTO mp_audit_logs (actor_account_id, actor_name, action, target_account_id, details) VALUES (?, ?, ?, ?, ?)',
            {
                actorId,
                actorName,
                value ~= nil and 'identity.display_id.set' or 'identity.display_id.reset',
                accountId,
                json.encode({ from = old, to = value }),
            }
        )
        return true
    end)

    if outcome.error then
        return false, outcome.error
    end
    if not committed then
        if DB.isDuplicate(tostring(err)) then
            return false, 'display id is already used by another player'
        end
        return false, 'could not save display id, try again'
    end
    if outcome.unchanged then
        return true, { old = outcome.old, new = value, unchanged = true }
    end

    local src = byAccount[accountId]
    if src and entries[src] then
        entries[src].displayId = value
        publish(src)
    end
    logChange('Player ID changed', actor, accountId, tostring(outcome.old or 'Default'), tostring(value or 'Default'))
    return true, { old = outcome.old, new = value }
end

local function getNameStyle(accountId)
    local src = byAccount[accountId]
    if src and entries[src] then
        return entries[src].style
    end
    return loadStyle(accountId)
end

local function setNameStyle(actorSrc, accountId, style)
    if not base:HasPermission(actorSrc, 'identity.display.set') then
        return false, 'forbidden'
    end
    if math.type(accountId) ~= 'integer' then
        return false, 'invalid account'
    end
    local actorAccount = actorSrc ~= 0 and base:GetAccountId(actorSrc) or nil
    if actorAccount ~= accountId then
        local allowed, reason = base:CanTargetAccount(actorSrc, accountId)
        if not allowed then
            return false, reason
        end
    end

    local clean
    if style ~= nil then
        local ok, result = NameStyles.validate(style, config)
        if not ok then
            return false, result
        end
        clean = result
    end

    local actor = base:GetActor(actorSrc)
    local old = getNameStyle(accountId)
    local committed = DB.atomic(function(query)
        local account = query('SELECT id FROM mp_accounts WHERE id = ? FOR UPDATE', { accountId })
        if not account[1] then
            return false
        end
        if clean then
            query(
                [[
                INSERT INTO mp_name_styles (account_id, name, color, font, bold, prefix, suffix, updated_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE name = VALUES(name), color = VALUES(color), font = VALUES(font), bold = VALUES(bold),
                    prefix = VALUES(prefix), suffix = VALUES(suffix), updated_by = VALUES(updated_by)
            ]],
                {
                    accountId,
                    clean.name,
                    clean.color,
                    clean.font,
                    clean.bold and 1 or 0,
                    clean.prefix,
                    clean.suffix,
                    actor.accountId,
                }
            )
        else
            query('DELETE FROM mp_name_styles WHERE account_id = ?', { accountId })
        end
        query(
            'INSERT INTO mp_audit_logs (actor_account_id, actor_name, action, target_account_id, details) VALUES (?, ?, ?, ?, ?)',
            {
                actor.accountId,
                actor.name,
                clean and 'identity.display.set' or 'identity.name.reset',
                accountId,
                json.encode({ from = old or false, to = clean or false }),
            }
        )
        return true
    end)
    if not committed then
        return false, 'could not save name, try again'
    end

    local src = byAccount[accountId]
    if src and entries[src] then
        entries[src].style = clean
        publish(src)
    end
    logChange('Player name changed', actor, accountId, styleText(old), styleText(clean))
    return true, { old = old, new = clean }
end

local function setHidden(src, hidden)
    local entry = entries[src]
    if not entry then
        return false
    end
    entry.hidden = hidden == true
    publish(src)
    return true
end

exports('GetDisplayId', getDisplayId)
exports('GetLabel', function(src)
    local entry = entries[src]
    return entry and DisplayIds.label(entry.accountId, entry.displayId) or nil
end)
exports('FindAccountByDisplayId', findAccountByDisplayId)
exports('GetNameStyle', getNameStyle)
exports('SetNameStyle', setNameStyle)
exports('GetNameOptions', function()
    return {
        fonts = names.Fonts,
        maxName = names.MaxNameLength,
        maxEmoji = names.MaxEmojiLength,
        defaultColor = names.DefaultColor,
        defaultFont = names.DefaultFont,
    }
end)
exports('SetDisplayId', setDisplayId)
exports('SetOverheadHidden', setHidden)
exports('IsOverheadEnabled', function()
    return GlobalState[ENABLED_KEY] ~= false
end)

MP.registerCommand('ids', 'identity.overhead.toggle', function(src, args)
    local mode = args[1] and args[1]:lower()
    local enabled
    if mode == 'on' then
        enabled = true
    elseif mode == 'off' then
        enabled = false
    else
        enabled = GlobalState[ENABLED_KEY] == false
    end
    GlobalState[ENABLED_KEY] = enabled
    base:Audit(src, 'identity.overhead.toggle', nil, { enabled = enabled })
    MP.reply(src, 'Overhead ids are now ' .. (enabled and 'enabled' or 'disabled') .. ' for everyone.', 'success')
end)

local staffMode = {}

MP.registerCommand('idsstaff', 'identity.overhead.staff', function(src)
    if src == 0 then
        return
    end
    staffMode[src] = not staffMode[src] or nil
    TriggerClientEvent('mp_identity:staffMode', src, staffMode[src] == true)
    MP.reply(src, 'Staff overhead mode ' .. (staffMode[src] and 'enabled' or 'disabled') .. '.', 'info')
end)

local rankedFlagged = {}

AddEventHandler('mp:playerUnloaded', function(src)
    staffMode[src] = nil
    rankedFlagged[src] = nil
end)

CreateThread(function()
    while true do
        Wait(5000)
        for src in pairs(rankedFlagged) do
            if not staffMode[src] then
                rankedFlagged[src] = nil
            end
        end
        if
            next(staffMode)
            and GetResourceState('mp_ranked') == 'started'
            and GetResourceState('mp_anticheat') == 'started'
        then
            for src in pairs(staffMode) do
                local ok, inMatch = pcall(function()
                    return exports.mp_ranked:IsInMatch(src)
                end)
                if ok and inMatch then
                    if not rankedFlagged[src] then
                        rankedFlagged[src] = true
                        exports.mp_anticheat:Report(src, 'ranked_staff_esp', { mode = 'staff_overhead' }, 5)
                    end
                else
                    rankedFlagged[src] = nil
                end
            end
        end
    end
end)
AddEventHandler('mp:playerRankChanged', function(src)
    if staffMode[src] and not base:HasPermission(src, 'identity.overhead.staff') then
        staffMode[src] = nil
        TriggerClientEvent('mp_identity:staffMode', src, false)
    end
end)

CreateThread(function()
    if not MP.awaitBase() then
        print('^1[mp_identity] mp_base did not become ready^7')
        return
    end
    local ok, err = base:SchemaReady()
    if not ok then
        print(('^1[mp_identity] database not ready: %s^7'):format(tostring(err)))
        return
    end
    if DisplayIds.rangeOverlapsPermanent(config) then
        print(
            '^3[mp_identity] warning: CustomIdRange overlaps PermanentIdStart; future permanent ids may collide with custom ids^7'
        )
    end
    if GlobalState[ENABLED_KEY] == nil then
        GlobalState[ENABLED_KEY] = config.Overhead.Enabled ~= false
    end
    for _, player in ipairs(base:GetLoadedPlayers()) do
        track(player.src, player.accountId)
    end
end)

AddEventHandler('onResourceStop', function(resource)
    if resource ~= MP.resource then
        return
    end
    for src in pairs(entries) do
        GlobalState[KEY_PREFIX .. src] = nil
    end
end)
