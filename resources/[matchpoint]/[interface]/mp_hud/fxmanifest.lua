fx_version('cerulean')
game('gta5')
lua54('yes')

name('mp_hud')
author('Match Point')
version('1.1.0')
description('Match Point HUD (player, weapon, vehicle) with Discord identity')

dependencies({
    'mp_base',
    'mp_discord',
})

shared_scripts({
    '@mp_lib/shared/core.lua',
    '@mp_config/shared/core.lua',
    '@mp_config/shared/personal.lua',
    '@mp_config/shared/hud.lua',
})

server_scripts({
    '@mp_lib/shared/schema.lua',
    '@mp_lib/server/net.lua',
    'server/main.lua',
})

client_scripts({
    'client/main.lua',
    'client/crosshair.lua',
})

ui_page('web/dist/index.html')

files({
    'web/dist/index.html',
    'web/dist/*.png',
    'web/dist/*.webp',
    'web/dist/assets/*.js',
    'web/dist/assets/*.css',
    'web/dist/assets/*.png',
    'web/dist/assets/*.woff',
    'web/dist/assets/*.woff2',
})
