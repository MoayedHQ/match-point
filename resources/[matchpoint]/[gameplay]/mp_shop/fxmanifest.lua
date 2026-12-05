fx_version('cerulean')
game('gta5')
lua54('yes')

name('mp_shop')
author('Match Point')
version('1.0.0')
description('Match Point coins, store commands and cosmetic shop')

dependencies({
    'oxmysql',
    'mp_base',
})

shared_scripts({
    '@mp_lib/shared/core.lua',
    '@mp_lib/shared/schema.lua',
    '@mp_config/shared/core.lua',
    '@mp_config/shared/ranked.lua',
    '@mp_config/shared/inventory.lua',
    '@mp_config/shared/spawn.lua',
    '@mp_config/shared/lobby.lua',
    '@mp_config/shared/shop.lua',
})

server_scripts({
    '@oxmysql/lib/MySQL.lua',
    '@mp_lib/server/net.lua',
    '@mp_lib/server/db.lua',
    'server/coins.lua',
    'server/commands.lua',
    'server/shop.lua',
    'server/vehicles.lua',
})

client_scripts({
    '@mp_lib/client/ui.lua',
    '@mp_lib/client/core.lua',
    'client/main.lua',
    'client/cosmetics.lua',
    'client/vehicles.lua',
})

ui_page('web/dist/index.html')

files({
    'web/dist/index.html',
    'web/dist/assets/*',
    'web/images/*',
})
