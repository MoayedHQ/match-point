RegisterCommand('mp_refreshperms', function(rawSource, args)
    local src = math.tointeger(tonumber(rawSource)) or 0
    if src < 0 then
        return
    end
    local target = src
    if args[1] then
        if not Players.hasPermission(src, 'admin.manageRoles') then
            MP.reply(src, 'You can only refresh your own permissions.', 'error')
            return
        end
        local _, online = Players.resolveTarget(args[1])
        if not online then
            MP.reply(src, 'Target must be online.', 'error')
            return
        end
        target = online
    end
    if target == 0 then
        MP.reply(src, 'Usage: mp_refreshperms <target>', 'error')
        return
    end
    local ok, result = Authority.refresh(target, src)
    if not ok then
        MP.reply(src, 'Permission refresh failed: ' .. tostring(result), 'error')
        return
    end
    if target ~= src then
        Audit.log(src, 'permissions.refresh', Players.get(target).accountId, { rank = result })
    end
    MP.reply(src, 'Permissions refreshed. Current rank: ' .. tostring(result), 'success')
end, false)

MP.registerCommand('mp_whois', 'player.search', function(src, args)
    local accountId, onlineSrc = Players.resolveTarget(args[1])
    if not accountId then
        return MP.reply(src, 'Usage: mp_whois <target> (' .. tostring(onlineSrc) .. ')', 'error')
    end
    local account = Accounts.get(accountId)
    if not account then
        return MP.reply(src, 'Account not found.', 'error')
    end
    local rank = account.rank_name or 'unverified'
    if onlineSrc then
        local info = Authority.info(Players.get(onlineSrc))
        rank = ('%s (%s)'):format(info.rank, info.mode)
    end
    MP.reply(
        src,
        ('#%d %s | rank: %s | server id: %s'):format(
            account.id,
            account.name,
            rank,
            onlineSrc and tostring(onlineSrc) or 'offline'
        )
    )
end)
