fx_version('cerulean')
game('gta5')
lua54('yes')

name('mp_punishments')
author('Match Point')
version('1.0.0')
description('Match Point punishments: bans, warnings, kicks and connection ban checks')

dependencies({
    'mp_base',
})

client_scripts({
    '@mp_lib/client/ui.lua',
    'client/main.lua',
})

server_scripts({
    '@oxmysql/lib/MySQL.lua',
    '@mp_lib/shared/core.lua',
    '@mp_lib/shared/schema.lua',
    '@mp_lib/shared/time.lua',
    '@mp_lib/server/net.lua',
    '@mp_lib/server/db.lua',
    '@mp_config/shared/core.lua',
    '@mp_config/server/discord.lua',
    '@mp_config/server/punishments.lua',
    'server/main.lua',
})

ui_page('web/dist/index.html')

files({
    'web/dist/index.html',
    'web/dist/assets/*',
})
