fx_version('cerulean')
game('gta5')
lua54('yes')

name('mp_arenas')
author('Match Point')
version('1.0.0')
description('Match Point competitive arena maps, spawn data and test teleport')

this_is_a_map('yes')

data_file('DLC_ITYP_REQUEST')('stream/mp_a1.ytyp')
data_file('DLC_ITYP_REQUEST')('stream/mp_a2.ytyp')
data_file('DLC_ITYP_REQUEST')('stream/mp_a3.ytyp')
data_file('DLC_ITYP_REQUEST')('stream/mp_a4.ytyp')
data_file('DLC_ITYP_REQUEST')('stream/mp_a5.ytyp')
data_file('DLC_ITYP_REQUEST')('stream/mp_a6.ytyp')
data_file('DLC_ITYP_REQUEST')('stream/mp_a7.ytyp')
data_file('DLC_ITYP_REQUEST')('stream/mp_a8.ytyp')
data_file('DLC_ITYP_REQUEST')('stream/lf_a9.ytyp')

dependencies({
    'mp_base',
})

shared_scripts({
    '@mp_lib/shared/core.lua',
    '@mp_lib/shared/schema.lua',
    '@mp_config/shared/core.lua',
    '@mp_config/shared/lobby.lua',
    '@mp_config/shared/arenas.lua',
})

server_scripts({
    '@mp_lib/server/net.lua',
    'server/main.lua',
})

client_scripts({
    '@mp_lib/client/core.lua',
    'client/main.lua',
})
