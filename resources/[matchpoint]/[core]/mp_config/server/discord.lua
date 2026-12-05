MPServerConfig = MPServerConfig or {}

local HOUR, DAY = 3600, 86400

local function convar(name)
    local value = GetConvar(name, '')
    value = value:gsub('^%s+', ''):gsub('%s+$', '')
    return value ~= '' and value or nil
end

local function flag(name, default)
    local value = convar(name)
    if not value then
        return default
    end
    value = value:lower()
    return value == 'true' or value == '1' or value == 'yes' or value == 'on'
end

MPServerConfig.Discord = {
    Enabled = flag('mp_discord_enabled', false),
    GuildId = convar('mp_discord_guild') or '',
    TokenConvar = 'mp_discord_bot_token',
    ApiBase = 'https://discord.com/api/v10',
    RequestTimeout = 6000,
    ResponseCacheSeconds = 30,

    VerificationTTL = 300,
    StaleGrace = 300,
    RefreshInterval = 20,
    StaffRefreshInterval = 10,
    RetryBackoff = { 15, 30, 60, 120 },
    ManualRefreshCooldown = 30,

    InviteUrl = convar('mp_discord_invite'),

    ChatRoles = flag('mp_discord_chat_roles', true),
    RolesCacheSeconds = 600,
    TagCacheSeconds = 600,
    SupportMessage = 'If you believe this is a mistake, contact technical support on Discord.',

    Ranks = {
        owner = {
            label = 'Owner',
            priority = 100,
            roleId = '000000000000000000',
            permissions = {},
        },
        headAdmin = {
            label = 'Head Admin',
            priority = 90,
            roleId = nil,
            inherits = 'admin',
            permissions = { 'player.ban.permanent', 'player.unban', 'report.override' },
        },
        admin = {
            label = 'Admin',
            priority = 80,
            roleId = '000000000000000000',
            inherits = 'moderator',
            maxBan = 30 * DAY,
            maxJail = 24 * HOUR,
            permissions = {
                'player.ban',
                'identity.display.set',
                'identity.overhead.toggle',
                'inventory.give',
                'inventory.manage',
                'player.appearance',
                'world.control',
                'ranked.manage',
                'queue.manage',
                'radio.manage',
                'stats.manage',
                'server.announce',
                'admin.vehicle',
                'admin.clearArea',
                'player.troll',
            },
        },
        moderator = {
            label = 'Moderator',
            priority = 60,
            roleId = '000000000000000000',
            inherits = 'support',
            maxBan = 3 * DAY,
            maxJail = 2 * HOUR,
            permissions = {
                'player.kick',
                'player.jail',
                'player.teleport',
                'player.bring',
                'player.freeze',
                'player.heal',
                'player.revive',
                'player.identifiers',
                'inventory.view',
                'admin.viewLogs',
                'admin.noclip',
                'admin.godmode',
                'admin.blips',
                'combat.view',
            },
        },
        support = {
            label = 'Support',
            priority = 30,
            roleId = '000000000000000000',
            maxBan = 0,
            maxJail = 0,
            permissions = {
                'admin.menu',
                'player.search',
                'player.spectate',
                'player.warn',
                'player.mute',
                'chat.delete',
                'player.message',
                'anticheat.alerts',
                'identity.overhead.staff',
                'report.view',
                'report.handle',
            },
        },
        vip = {
            label = 'VIP',
            priority = 10,
            roleId = '000000000000000000',
            maxBan = 0,
            maxJail = 0,
            permissions = { 'admin.menu', 'admin.noclip' },
        },
        player = {
            label = 'Player',
            priority = 0,
            roleId = nil,
            maxBan = 0,
            maxJail = 0,
            permissions = {},
        },
    },
}
