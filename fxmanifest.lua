fx_version 'cerulean'
game 'common'
lua54 'yes'

name 'sn-scene'
author 'Sixnature (Schnuble)'
description 'SN Scene Creator — standalone in-game cutscene editor with a timeline'
version '1.0.1'

shared_scripts {
    'debug_config.lua', 'sn_debug.lua',
    'config.lua', 'schema.lua' }
server_scripts { 'server/storage.lua', 'server/main.lua' }
client_scripts { 'client/strings.lua', 'client/input.lua', 'client/camera.lua', 'client/actors.lua', 'client/stage.lua',
    'client/timecycle.lua', 'client/environment.lua', 'client/main.lua' }

ui_page 'web/index.html'
files {
    'web/index.html',
    'web/assets/app.js',
    'web/assets/app.css',
    'web/assets/dm-sans-latin-wght-normal.woff2',
    'web/dm-sans.LICENSE.txt',
    'web/THIRD-PARTY.txt',
    'music/*.mp3',
    'music/*.ogg',
    'music/*.wav'
}
