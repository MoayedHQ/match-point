local base = exports.mp_base
local S = MP.schema

local PERMISSION = 'radio.manage'

local function radio()
    return GetResourceState('mp_radio') == 'started'
end

MP.callback.register('mp_admin:radioState', { permission = PERMISSION, rate = { 6, 2 } }, function()
    if not radio() then
        return false, 'radio_unavailable'
    end
    return true, { channels = exports.mp_radio:List() }
end)

local actions = {}

function actions.set(src, data)
    if not data.mode then
        return false, 'invalid_request'
    end
    return exports.mp_radio:SetChannel(data.frequency, data.mode, data.label, base:GetAccountId(src))
end

function actions.remove(_, data)
    return exports.mp_radio:RemoveChannel(data.frequency)
end

function actions.grant(src, data)
    if not data.target then
        return false, 'invalid_request'
    end
    local accountId, problem = base:ResolveTarget(data.target)
    if not accountId then
        return false, problem
    end
    local ok, why = exports.mp_radio:Grant(data.frequency, accountId, base:GetAccountId(src))
    return ok, why, accountId
end

function actions.revoke(_, data)
    if not data.account then
        return false, 'invalid_request'
    end
    local ok, why = exports.mp_radio:Revoke(data.frequency, data.account)
    return ok, why, data.account
end

MP.callback.register('mp_admin:radioAction', {
    permission = PERMISSION,
    rate = { 8, 2 },
    schema = {
        S.object({
            action = S.enum({ 'set', 'remove', 'grant', 'revoke' }),
            frequency = S.int(1, 65535),
            mode = S.optional(S.enum({ 'blocked', 'restricted' })),
            label = S.optional(S.string(0, 32)),
            target = S.optional(S.string(1, 32)),
            account = S.optional(S.int(1, 2147483647)),
        }),
    },
}, function(src, data)
    if not radio() then
        return false, 'radio_unavailable'
    end
    local ok, why, accountId = actions[data.action](src, data)
    if not ok then
        return false, why
    end
    base:Audit(src, 'radio.' .. data.action, accountId, {
        frequency = ('%.1f'):format(data.frequency / 10),
        mode = data.mode,
        label = data.label,
    })
    return true
end)
