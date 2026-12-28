fx_version 'cerulean'
game 'common'
lua54 'yes'

name 'sn-scene'
author 'Sixnature (Schnuble)'
description 'SN Scene Creator — standalone in-game cutscene editor with a timeline'
version '1.1.0'

shared_scripts {
    'debug_config.lua', 'sn_debug.lua',
    'config.lua', 'schema.lua' }
server_scripts { 'config/permissions.lua', 'server/storage.lua', 'server/main.lua' }
client_scripts { 'client/strings.lua', 'client/input.lua', 'client/camera.lua', 'client/driving.lua', 'client/actors.lua', 'client/preload.lua', 'client/stage.lua',
    'client/timecycle.lua', 'client/environment.lua', 'client/main.lua' }

ui_page 'web/index.html'
files {
    'web/index.html',
    'web/assets/app.js',
    'web/assets/app.css',
    'web/assets/dm-sans-latin-wght-normal.woff2',
    'web/dm-sans.LICENSE.txt',
    'web/THIRD-PARTY.txt',
    'web/fonts/*.woff2',
    'web/fonts/*.ttf',
    'web/fonts/*.txt',
    'logos/*.png',
    'logos/*.jpg',
    'logos/*.jpeg',
    'logos/*.webp',
    'music/*.mp3',
    'music/*.ogg',
    'music/*.wav'
}
