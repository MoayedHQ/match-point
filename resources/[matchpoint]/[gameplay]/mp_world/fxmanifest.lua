fx_version('cerulean')
game('gta5')
lua54('yes')

name('mp_world')
author('Match Point')
version('1.0.0')
description('Match Point world rules: disables GTA weapon wheel, ambient population, scenarios, dispatch and pickups')

dependencies({
    'mp_config',
})

shared_scripts({
    '@mp_config/shared/world.lua',
    '@mp_config/shared/lobby.lua',
})

client_scripts({
    'client/main.lua',
    'client/recoil.lua',
    'client/crouch.lua',
})

server_scripts({
    'server/main.lua',
})
