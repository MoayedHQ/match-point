fx_version('cerulean')
game('gta5')
lua54('yes')

name('mp_admin')
author('Match Point')
version('1.1.0')
description('Match Point administration panel and staff actions')

dependencies({
    'mp_base',
    'mp_identity',
    'mp_punishments',
    'mp_jail',
})

shared_scripts({
    '@mp_lib/shared/core.lua',
    '@mp_lib/shared/schema.lua',
    '@mp_lib/shared/time.lua',
    '@mp_config/shared/core.lua',
    '@mp_config/shared/inventory.lua',
    '@mp_config/shared/world.lua',
})

server_scripts({
    '@oxmysql/lib/MySQL.lua',
    '@mp_lib/server/net.lua',
    '@mp_lib/server/db.lua',
    '@mp_config/shared/lobby.lua',
    '@mp_config/shared/arenas.lua',
    'server/main.lua',
    'server/menu.lua',
    'server/ranks.lua',
    'server/radio.lua',
    'server/server.lua',
})

client_scripts({
    '@mp_lib/client/ui.lua',
    '@mp_lib/client/core.lua',
    'client/main.lua',
    'client/menu.lua',
})

ui_page('web/dist/index.html')

files({
    'web/dist/index.html',
    'web/dist/assets/*',
})
