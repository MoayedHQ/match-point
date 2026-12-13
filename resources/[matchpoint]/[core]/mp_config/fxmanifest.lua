fx_version('1.1.0')
game('gta5')
lua54('yes')

name('mp_config')
author('Match Point')
version('1.0.1')
description('Match Point configuration (shared files are sent to clients, server files are not)')

files({
    'shared/*.lua',
    'brand/*',
})
