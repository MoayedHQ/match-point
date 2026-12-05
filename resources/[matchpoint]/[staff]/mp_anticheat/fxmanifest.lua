fx_version('cerulean')
game('gta5')
lua54('yes')

name('mp_anticheat')
author('Match Point')
version('1.0.0')
description('Match Point security layer: violation logging, event blocking and server-side checks')

dependencies({
    'mp_base',
})

ui_page('web/index.html')

files({
    'web/index.html',
})

client_scripts({
    'client/main.lua',
})

server_scripts({
    '@oxmysql/lib/MySQL.lua',
    '@mp_lib/shared/core.lua',
    '@mp_lib/shared/schema.lua',
    '@mp_lib/server/net.lua',
    '@mp_lib/server/db.lua',
    '@mp_config/shared/core.lua',
    '@mp_config/shared/inventory.lua',
    '@mp_config/server/security.lua',
    'server/scoring.lua',
    'server/combat.lua',
    'server/main.lua',
})
