fx_version('cerulean')
game('gta5')
lua54('yes')

name('mp_base')
author('Match Point')
version('1.0.0')
description('Match Point core: accounts, sessions, permissions, audit and database schema')

dependencies({
    'oxmysql',
    'mp_lib',
    'mp_config',
})

shared_scripts({
    '@mp_lib/shared/core.lua',
    '@mp_lib/shared/schema.lua',
    '@mp_lib/shared/time.lua',
    '@mp_config/shared/core.lua',
    '@mp_config/shared/personal.lua',
    '@mp_config/shared/identity.lua',
})

server_scripts({
    '@oxmysql/lib/MySQL.lua',
    '@mp_lib/server/net.lua',
    '@mp_lib/server/db.lua',
    '@mp_config/server/discord.lua',
    '@mp_config/server/discord_logs.lua',
    '@mp_config/server/permissions.lua',
    '@mp_config/server/queue.lua',
    'server/schema.lua',
    'server/permission_engine.lua',
    'server/accounts.lua',
    'server/settings.lua',
    'server/discordlog.lua',
    'server/logrooms.lua',
    'server/audit.lua',
    'server/players.lua',
    'server/ranks.lua',
    'server/authority.lua',
    'server/queue.lua',
    'server/stats.lua',
    'server/commands.lua',
    'server/main.lua',
})

client_scripts({
    '@mp_lib/client/core.lua',
    'client/main.lua',
})
