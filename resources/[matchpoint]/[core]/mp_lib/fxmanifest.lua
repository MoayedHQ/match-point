fx_version('cerulean')
game('gta5')
lua54('yes')

name('mp_lib')
author('Match Point')
version('1.0.0')
description('Match Point shared library')

server_scripts({
    'server/restarter.lua',
    'server/version.lua',
})

files({
    'shared/*.lua',
    'client/*.lua',
})
