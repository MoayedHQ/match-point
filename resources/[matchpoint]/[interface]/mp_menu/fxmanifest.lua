fx_version('cerulean')
game('gta5')
lua54('yes')

name('mp_menu')
author('Match Point')
version('1.0.0')
description('Match Point main menu')

dependencies({
    'mp_base',
})

shared_scripts({
    '@mp_lib/shared/core.lua',
    '@mp_lib/shared/schema.lua',
    '@mp_config/shared/core.lua',
    '@mp_config/shared/personal.lua',
    '@mp_config/shared/menu.lua',
    '@mp_config/shared/spawn.lua',
})

server_scripts({
    '@mp_lib/server/net.lua',
    'server/main.lua',
})

client_scripts({
    '@mp_lib/client/ui.lua',
    '@mp_lib/client/core.lua',
    'client/main.lua',
})

ui_page('web/dist/index.html')

files({
    'web/dist/index.html',
    'web/dist/assets/*',
})
