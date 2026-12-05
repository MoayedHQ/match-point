local base = exports.mp_base
local S = MP.schema

local MANAGE = 'admin.manageRoles'
local LIMIT = S.optional(S.int(0, 315360000))
local NAME = S.string(1, 32, { pattern = '^[%a][%w_]*$' })

MP.callback.register(
    'mp_admin:rankOverview',
    { permission = MANAGE, rate = { 8, 1 }, schema = { S.optional(S.object({}, { strict = false })) } },
    function(src)
        return base:RankOverview(src)
    end
)

MP.callback.register('mp_admin:rankSave', {
    permission = MANAGE,
    rate = { 5, 0.5 },
    schema = {
        S.object({
            name = S.optional(NAME),
            label = S.string(1, 64),
            color = S.string(7, 7),
            priority = S.int(0, 1000),
            inherits = S.optional(S.string(0, 32)),
            permissions = S.array(S.string(3, 64, { pattern = '^[%a][%w_]*%.[%w_%.]+$' }), 200),
            maxBan = LIMIT,
            maxJail = LIMIT,
            queuePoints = S.optional(S.int(0, 1000)),
            reserved = S.optional(S.bool()),
        }),
    },
}, function(src, data)
    return base:RankSave(src, data)
end)

MP.callback.register('mp_admin:rankDelete', {
    permission = MANAGE,
    rate = { 4, 0.5 },
    schema = { S.object({ name = NAME }) },
}, function(src, data)
    return base:RankDelete(src, data.name)
end)

MP.callback.register('mp_admin:rankAssign', {
    permission = MANAGE,
    rate = { 6, 1 },
    schema = {
        S.object({ account = S.int(1, 2147483647), name = S.optional(NAME), days = S.optional(S.int(1, 3650)) }),
    },
}, function(src, data)
    return base:RankAssign(src, data.account, data.name, data.days)
end)
