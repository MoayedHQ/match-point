fx_version('cerulean')
game('gta5')
lua54('yes')

name('mp_jail')
author('Match Point')
version('1.0.0')
description('Match Point administrative jail')

dependencies({
    'mp_base',
    'mp_punishments',
})

server_scripts({
    '@oxmysql/lib/MySQL.lua',
    '@mp_lib/shared/core.lua',
    '@mp_lib/shared/schema.lua',
    '@mp_lib/shared/time.lua',
    '@mp_lib/server/net.lua',
    '@mp_lib/server/db.lua',
    '@mp_config/shared/core.lua',
    '@mp_config/server/punishments.lua',
    'server/main.lua',
})

client_scripts({
    '@mp_lib/client/ui.lua',
    '@mp_config/shared/jail.lua',
    'client/main.lua',
})

ui_page('web/dist/index.html')

files({
    'web/dist/index.html',
    'web/dist/assets/*',
})
