fx_version('cerulean')
game('gta5')
lua54('yes')

name('mp_ranked')
author('Match Point')
version('1.0.0')
description('Match Point ranked lobby, parties, friends, matchmaking and matches')

data_file('DLC_ITYP_REQUEST')('stream/mp_package.ytyp')

dependencies({
    'oxmysql',
    'mp_base',
    'mp_arenas',
    'mp_spawn',
})

shared_scripts({
    '@mp_lib/shared/core.lua',
    '@mp_lib/shared/schema.lua',
    '@mp_config/shared/core.lua',
    '@mp_config/shared/ranked.lua',
    '@mp_config/shared/arenas.lua',
})

server_scripts({
    '@oxmysql/lib/MySQL.lua',
    '@mp_lib/server/net.lua',
    '@mp_lib/server/db.lua',
    'server/state.lua',
    'server/party.lua',
    'server/profiles.lua',
    'server/social.lua',
    'server/delivery.lua',
    'server/match.lua',
    'server/matchmaking.lua',
    'server/admin.lua',
    'server/main.lua',
})

client_scripts({
    '@mp_lib/client/ui.lua',
    '@mp_lib/client/core.lua',
    'client/state.lua',
    'client/lobby.lua',
    'client/spectate.lua',
    'client/match.lua',
    'client/delivery.lua',
    'client/podium.lua',
    'client/main.lua',
})

ui_page('web/dist/index.html')

files({
    'web/dist/index.html',
    'web/dist/assets/*',
})
