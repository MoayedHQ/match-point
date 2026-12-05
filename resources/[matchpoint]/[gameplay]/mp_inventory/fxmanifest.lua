fx_version('cerulean')
game('gta5')
lua54('yes')

name('mp_inventory')
author('Match Point')
version('1.0.0')
description('Match Point server-authoritative inventory')

data_file('DLC_ITYP_REQUEST')('stream/mp_shield_props.ytyp')

dependencies({
    'mp_base',
})

shared_scripts({
    '@mp_lib/shared/core.lua',
    '@mp_lib/shared/schema.lua',
    '@mp_config/shared/core.lua',
    '@mp_config/shared/inventory.lua',
})

server_scripts({
    '@oxmysql/lib/MySQL.lua',
    '@mp_lib/server/net.lua',
    '@mp_lib/server/db.lua',
    'shared/core.lua',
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
    'web/images/*.png',
})
