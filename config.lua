SceneConfig = {
    Locale = 'en', -- 'de' or 'en'
    Command = 'scene', -- /scene, /scene play <id>, /scene stop
    -- Optional self-service IDs. Server-side PlayScene can always select a stored scene.
    PublicScenes = {}, -- e.g. {intro = true}
    -- Upload your own tracks to sn-scene/music/ first (.ogg, .mp3 or .wav).
    -- Use the exact case, lowercase extension, and keep IDs stable across edits.
    Music = {
        -- arrival = {label = 'Arrival', file = 'arrival.mp3'},
    },
    -- Optional shortcuts in Media > Logos. Files in logos/ can also be entered
    -- by name without a config entry. Use lowercase file extensions.
    Logos = {
        'vimp.webp',
    },
    MaxScenes = 100,
    LoadTimeout = 30000,
    PreloadTimeout = 20 * 60 * 1000, -- release unused model and animation requests after 20 min
    EditorIdleTimeout = 1800000,
    HudResource = 'sn-hud', -- optional ToggleHud/GetTheme provider, false to disable
    HideHud = true,
    LoadingMask = true, -- cover model and seat setup on real playback
}
