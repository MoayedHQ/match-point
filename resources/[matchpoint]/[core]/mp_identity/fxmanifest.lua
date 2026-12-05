fx_version('cerulean')
game('gta5')
lua54('yes')

name('mp_identity')
author('Match Point')
version('1.0.0')
description('Match Point identity: custom display ids, names and overhead labels')

dependencies({
    'mp_base',
})

shared_scripts({
    '@mp_lib/shared/core.lua',
    '@mp_lib/shared/schema.lua',
    '@mp_config/shared/core.lua',
    '@mp_config/shared/identity.lua',
    'shared/display.lua',
})

server_scripts({
    '@oxmysql/lib/MySQL.lua',
    '@mp_lib/server/net.lua',
    '@mp_lib/server/db.lua',
    'server/main.lua',
})

ui_page('web/tags.html')

files({
    'web/tags.html',
    'web/anton.woff2',
    'web/barlow700.woff2',
})

client_scripts({
    '@mp_lib/client/core.lua',
    'client/overhead.lua',
})
