PermissionEngine = {}

local Engine = {}
Engine.__index = Engine

local SNOWFLAKE = '^%d+$'
local RANK_NAME = '^[%a][%w_]*$'
local PERMISSION_NAME = '^[%a][%w_]*%.[%w_%.]+$'

local function isSnowflake(value)
    return type(value) == 'string' and #value >= 17 and #value <= 20 and value:match(SNOWFLAKE) ~= nil
end

PermissionEngine.isSnowflake = isSnowflake

function PermissionEngine.isPlaceholder(roleId)
    return type(roleId) == 'string' and #roleId > 0 and roleId == roleId:sub(1, 1):rep(#roleId)
end

function PermissionEngine.build(config)
    local self = setmetatable({
        ranks = {},
        ordered = {},
        byRoleId = {},
        sensitive = {},
        errors = {},
        warnings = {},
        defaultRank = config.DefaultRank,
        allowEqual = config.AllowEqualTargeting == true,
        fullRank = config.FullAccessRank,
    }, Engine)

    local function fail(msg)
        self.errors[#self.errors + 1] = msg
    end
    local function warn(msg)
        self.warnings[#self.warnings + 1] = msg
    end

    local nonInheritable = {}
    for _, perm in ipairs(config.NonInheritable or {}) do
        nonInheritable[perm] = true
    end
    for _, perm in ipairs(config.SensitivePermissions or {}) do
        self.sensitive[perm] = true
    end

    local defs = config.Ranks or {}
    local priorities = {}
    for name, def in pairs(defs) do
        if type(name) ~= 'string' or not name:match(RANK_NAME) then
            fail(('invalid rank name %s'):format(tostring(name)))
        elseif math.type(def.priority) ~= 'integer' or def.priority < 0 then
            fail(('rank %s needs an integer priority >= 0'):format(name))
        elseif priorities[def.priority] then
            fail(('ranks %s and %s share priority %d'):format(name, priorities[def.priority], def.priority))
        else
            priorities[def.priority] = name
        end
        for _, perm in ipairs(def.permissions or {}) do
            if type(perm) ~= 'string' or not perm:match(PERMISSION_NAME) then
                fail(('rank %s has invalid permission %s'):format(tostring(name), tostring(perm)))
            end
        end
    end

    if not defs[self.defaultRank] then
        fail(('default rank %s is not defined'):format(tostring(self.defaultRank)))
    end

    local everything = {}
    for _, group in ipairs(config.Catalog or {}) do
        for _, item in ipairs(group.items) do
            everything[item.key] = true
        end
    end
    for _, def in pairs(defs) do
        for _, perm in ipairs(def.permissions or {}) do
            everything[perm] = true
        end
    end

    local resolved = {}
    local function resolve(name, visiting)
        if resolved[name] then
            return resolved[name]
        end
        local def = defs[name]
        if visiting[name] then
            fail(('rank inheritance cycle at %s'):format(name))
            return {}
        end
        visiting[name] = true
        local set = {}
        if def.inherits ~= nil then
            local parent = defs[def.inherits]
            if not parent then
                fail(('rank %s inherits unknown rank %s'):format(name, tostring(def.inherits)))
            elseif (parent.priority or 0) >= (def.priority or 0) then
                fail(('rank %s must inherit from a lower priority rank'):format(name))
            else
                for perm in pairs(resolve(def.inherits, visiting)) do
                    if not nonInheritable[perm] then
                        set[perm] = true
                    end
                end
            end
        end
        for _, perm in ipairs(def.permissions or {}) do
            set[perm] = true
        end
        resolved[name] = set
        return set
    end

    for name, def in pairs(defs) do
        if type(name) == 'string' and math.type(def.priority) == 'integer' then
            local roleId = def.roleId
            if roleId ~= nil then
                if type(roleId) ~= 'string' then
                    fail(('rank %s roleId must be a string snowflake (numbers lose precision)'):format(name))
                    roleId = nil
                elseif not isSnowflake(roleId) then
                    fail(('rank %s roleId %q is not a valid snowflake'):format(name, roleId))
                    roleId = nil
                elseif self.byRoleId[roleId] then
                    fail(('roleId %s is mapped to both %s and %s'):format(roleId, self.byRoleId[roleId], name))
                    roleId = nil
                else
                    if PermissionEngine.isPlaceholder(roleId) then
                        warn(('rank %s still uses placeholder roleId %s'):format(name, roleId))
                    end
                    self.byRoleId[roleId] = name
                end
            end
            self.ranks[name] = {
                name = name,
                label = def.label or name,
                priority = def.priority,
                roleId = roleId,
                color = def.color,
                maxBan = def.maxBan,
                maxJail = def.maxJail,
                queuePoints = def.queuePoints,
                reserved = def.reserved == true,
                set = name == config.FullAccessRank and everything or resolve(name, {}),
            }
            self.ordered[#self.ordered + 1] = self.ranks[name]
        end
    end
    table.sort(self.ordered, function(a, b)
        return a.priority > b.priority
    end)
    return self
end

function Engine:ok()
    return #self.errors == 0
end

function Engine:get(name)
    return name and self.ranks[name] or nil
end

function Engine:priority(name)
    local rank = name and self.ranks[name]
    return rank and rank.priority or 0
end

function Engine:has(name, permission)
    local rank = name and self.ranks[name]
    return rank ~= nil and rank.set[permission] == true
end

function Engine:isSensitive(permission)
    return self.sensitive[permission] == true
end

function Engine:permissionsOf(name)
    local rank = name and self.ranks[name]
    local out = {}
    if not rank then
        return out
    end
    for perm in pairs(rank.set) do
        out[#out + 1] = perm
    end
    table.sort(out)
    return out
end

function Engine:list()
    local out = {}
    for i = #self.ordered, 1, -1 do
        local r = self.ordered[i]
        out[#out + 1] = { name = r.name, label = r.label, level = r.priority, color = r.color }
    end
    return out
end

function Engine:ranksWith(permission)
    local out = {}
    for _, rank in ipairs(self.ordered) do
        if rank.set[permission] then
            out[#out + 1] = rank.name
        end
    end
    return out
end

function Engine:rankFromRoles(roleIds)
    local best
    for _, roleId in ipairs(roleIds or {}) do
        local name = type(roleId) == 'string' and self.byRoleId[roleId]
        if name and (not best or self.ranks[name].priority > self.ranks[best].priority) then
            best = name
        end
    end
    return best or self.defaultRank
end

function Engine:higher(a, b)
    if a == nil then
        return b
    end
    if b == nil then
        return a
    end
    return self:priority(a) >= self:priority(b) and a or b
end

function Engine:evaluate(state, now, timing)
    local rank, mode = self.defaultRank, 'unverified'
    if state.verifiedAt then
        local age = now - state.verifiedAt
        if age <= timing.ttl then
            rank, mode = state.discordRank or self.defaultRank, 'fresh'
        elseif age <= timing.ttl + timing.grace then
            rank, mode = state.discordRank or self.defaultRank, 'stale'
        else
            mode = 'expired'
        end
    end
    if state.aceRank and self:priority(state.aceRank) > self:priority(rank) then
        return state.aceRank, 'ace'
    end
    return rank, mode
end

function Engine:allows(state, permission, now, timing)
    local rank, mode = self:evaluate(state, now, timing)
    if not self:has(rank, permission) then
        return false, 'missing_permission'
    end
    if mode == 'stale' and self:isSensitive(permission) then
        return false, 'verification_stale'
    end
    return true
end

function Engine:protectionPriority(state)
    local rank = state.verifiedAt and (state.discordRank or self.defaultRank) or self.defaultRank
    return math.max(self:priority(rank), self:priority(state.aceRank))
end

function Engine:canTarget(actorPriority, targetPriority)
    if self.allowEqual then
        return actorPriority >= targetPriority
    end
    return actorPriority > targetPriority
end
