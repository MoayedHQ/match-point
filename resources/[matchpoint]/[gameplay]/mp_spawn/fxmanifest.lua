fx_version('cerulean')
game('gta5')
lua54('yes')

name('mp_spawn')
author('Match Point')
version('1.2.0')
description('Match Point spawning, respawning and first-join flow')

dependencies({
    'mp_base',
    'mp_appearance',
})

loadscreen('loadscreen/index.html')
loadscreen_manual_shutdown('yes')

ui_page('transfer/index.html')

files({
    'loadscreen/*',
    'transfer/*',
})

shared_scripts({
    '@mp_lib/shared/core.lua',
    '@mp_lib/shared/schema.lua',
    '@mp_config/shared/core.lua',
    '@mp_config/shared/spawn.lua',
})

server_scripts({
    '@mp_lib/server/net.lua',
    'server/main.lua',
})

client_scripts({
    '@mp_lib/client/core.lua',
    'client/main.lua',
    'client/zones.lua',
})
