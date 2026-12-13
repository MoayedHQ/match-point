fx_version('cerulean')
game('gta5')
lua54('yes')

name('mp_appearance')
author('Match Point')
version('1.1.0')
description('Match Point character appearance and clothing editor')

data_file('DLC_ITYP_REQUEST')('stream/mp_studio.ytyp')

dependencies({
    'mp_base',
})

shared_scripts({
    '@mp_lib/shared/core.lua',
    '@mp_lib/shared/schema.lua',
    '@mp_config/shared/core.lua',
    '@mp_config/shared/appearance.lua',
    'shared/model.lua',
})

server_scripts({
    '@oxmysql/lib/MySQL.lua',
    '@mp_lib/server/net.lua',
    '@mp_lib/server/db.lua',
    'server/main.lua',
})

client_scripts({
    '@mp_lib/client/ui.lua',
    '@mp_lib/client/core.lua',
    'client/apply.lua',
    'client/editor.lua',
    'client/capture.lua',
})

ui_page('web/dist/index.html')

files({
    'web/dist/index.html',
    'web/dist/assets/*',
})
