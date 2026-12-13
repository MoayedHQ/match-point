MPServerConfig = MPServerConfig or {}

MPServerConfig.Permissions = {
    RankSource = MPServerConfig.Discord.Enabled and 'discord' or 'license',
    DefaultRank = 'player',
    FullAccessRank = 'owner',
    AllowEqualTargeting = false,
    ReloadSeconds = 15,

    SelfTargetRanks = { 'owner' },

    NonInheritable = { 'admin.manageRoles' },

    SensitivePermissions = {
        'player.ban',
        'player.ban.permanent',
        'player.unban',
        'admin.manageRoles',
        'identity.display.set',
        'inventory.give',
        'stats.manage',
    },

    AceRanks = {
        Enabled = true,
        Prefix = 'mp.rank.',
    },

    Catalog = {
        {
            group = 'Admin menu',
            items = {
                { key = 'admin.menu', label = 'Open the admin menu' },
                { key = 'admin.manageRoles', label = 'Create ranks and give them to players' },
                { key = 'admin.viewLogs', label = 'View audit logs' },
                { key = 'admin.noclip', label = 'NoClip and super jump' },
                { key = 'admin.godmode', label = 'God mode' },
                { key = 'admin.vehicle', label = 'Spawn, fix, delete and boost vehicles' },
                { key = 'admin.clearArea', label = 'Reset world area' },
                { key = 'admin.blips', label = 'Show player blips on the map (blocked in ranked)' },
                { key = 'server.announce', label = 'Send announcements' },
                { key = 'anticheat.alerts', label = 'Receive anticheat alerts' },
            },
        },
        {
            group = 'Punishments',
            items = {
                { key = 'player.warn', label = 'Warn players' },
                { key = 'player.mute', label = 'Mute players in chat' },
                { key = 'chat.delete', label = 'Delete chat messages' },
                { key = 'player.kick', label = 'Kick players' },
                { key = 'player.jail', label = 'Jail and release players' },
                { key = 'player.ban', label = 'Ban players' },
                { key = 'player.ban.permanent', label = 'Ban permanently' },
                { key = 'player.unban', label = 'Revoke bans' },
            },
        },
        {
            group = 'Player actions',
            items = {
                { key = 'player.search', label = 'Search all players' },
                { key = 'player.message', label = 'Send direct messages' },
                { key = 'player.teleport', label = 'Teleport' },
                { key = 'player.bring', label = 'Bring players' },
                { key = 'player.freeze', label = 'Freeze players' },
                { key = 'player.heal', label = 'Heal players' },
                { key = 'player.revive', label = 'Revive players' },
                { key = 'player.spectate', label = 'Spectate players' },
                { key = 'player.troll', label = 'Troll actions' },
                { key = 'player.appearance', label = 'Open the appearance editor' },
                { key = 'player.identifiers', label = 'View identifiers' },
                { key = 'combat.view', label = 'View combat statistics' },
                { key = 'stats.manage', label = 'Change ranked and war stats' },
            },
        },
        {
            group = 'Identity',
            items = {
                { key = 'identity.display.set', label = 'Change display ids, names and name styles' },
                { key = 'identity.overhead.staff', label = 'Staff overhead ids' },
                { key = 'identity.overhead.toggle', label = 'Toggle overhead ids for everyone' },
            },
        },
        {
            group = 'Inventory',
            items = {
                { key = 'inventory.view', label = 'View inventories' },
                { key = 'inventory.give', label = 'Give items' },
                { key = 'inventory.manage', label = 'Remove items and clear inventories' },
            },
        },
        {
            group = 'Reports',
            items = {
                { key = 'report.view', label = 'View reports' },
                { key = 'report.handle', label = 'Claim and close reports' },
                { key = 'report.override', label = 'Take over reports from other staff' },
            },
        },
        {
            group = 'Server',
            items = {
                { key = 'ranked.manage', label = 'Manage ranked matches' },
                { key = 'coins.manage', label = 'Give and take coins' },
                { key = 'queue.manage', label = 'Manage the connection queue' },
                { key = 'radio.manage', label = 'Block and restrict radio frequencies' },
                { key = 'world.control', label = 'Change time and weather' },
                { key = 'server.control', label = 'Restart the server, schedule hurricanes and manage scripts' },
            },
        },
    },

    Ranks = MPServerConfig.Discord.Ranks,
}
