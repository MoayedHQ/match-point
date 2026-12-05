fx_version('cerulean')
game('gta5')
lua54('yes')

name('mp_lobbymap')
author('Match Point')
version('1.0.0')
description('Match Point sky lobby map, screens and fall guard')

dependencies({
    'mp_config',
})

this_is_a_map('yes')

data_file('DLC_ITYP_REQUEST')('stream/mp_lobby.ytyp')

shared_scripts({
    '@mp_config/shared/lobby.lua',
})

client_scripts({
    'client/main.lua',
})

files({
    'web/screens.html',
    'web/anton.woff2',
    'web/barlow700.woff2',
    'web/island.svg',
})
