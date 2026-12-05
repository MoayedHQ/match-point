fx_version('cerulean')
game('gta5')
lua54('yes')

name('mp_notify')
author('Match Point')
version('1.0.0')
description('Match Point notifications and NUI focus coordination')

ui_page('web/dist/index.html')

client_scripts({
    '@mp_lib/client/ui.lua',
    'client/main.lua',
})

files({
    'web/dist/index.html',
    'web/dist/assets/*',
})
