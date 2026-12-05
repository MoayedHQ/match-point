fx_version('cerulean')
game('gta5')
lua54('yes')

name('mp_discord')
author('Match Point')
version('1.0.0')
description('Match Point Discord guild member lookups (server only, bot token never leaves the server)')

dependencies({
    'mp_lib',
    'mp_config',
})

server_scripts({
    '@mp_lib/shared/core.lua',
    '@mp_config/server/discord.lua',
    'server/api.lua',
    'server/main.lua',
})
