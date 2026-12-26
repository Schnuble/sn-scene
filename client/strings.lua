local de = {
    fly = 'WASD · Maus / IJKL · Leertaste / Strg Höhe · Shift / Alt Tempo · +/− FOV · Enter übernehmen · Esc zurück',
    place = 'Auf Fläche zielen · R/F oder Mausrad drehen · Bild ↑/↓ Höhe · Klick / E bestätigen · Esc zurück',
    preview = 'Vorschau · Esc zurück',
    skip = 'Esc zum Überspringen',
    busy = 'Bitte zu Fuß andere Menüs und Kameras schließen.',
    forbidden = 'Dafür fehlt dir die Berechtigung.',
    invalid = 'Ungültige Szene oder Szenen-ID.',
    invalid_title = 'Bitte Text, Position und Zeit der Einblendung prüfen.',
    invalid_music = 'Bitte Musiktitel, Lautstärke und Zeiten prüfen.',
    invalid_timecycle = 'Bitte Effektname oder 32-Bit-Hash, Stärke und Übergangszeiten prüfen.',
    walk_failed = 'Laufweg konnte nicht gestartet werden.',
    missing = 'Keine passende Szene gefunden.',
    storage = 'Szenenspeicher nicht verfügbar.',
    timeout = 'Zeitüberschreitung beim Laden oder Bearbeiten.',
    failed = 'Szene konnte nicht abgespielt werden.',
    usage = '/%s · /%s play <id> · /%s stop'
}
local en = {
    fly = 'WASD · Mouse / IJKL · Space / Ctrl height · Shift / Alt speed · +/− FOV · Enter apply · Esc back',
    place = 'Aim at surface · R/F or wheel rotate · PgUp/PgDn height · Click / E confirm · Esc back',
    preview = 'Preview · Esc to return',
    skip = 'Esc to skip',
    busy = 'Close other menus and cameras and try again on foot.',
    forbidden = 'Permission denied.',
    invalid = 'Invalid scene or ID.',
    invalid_title = 'Check the title text, position and timing.',
    invalid_music = 'Check the track, volume and timing.',
    invalid_timecycle = 'Check the effect name or 32-bit hash, strength and transition times.',
    walk_failed = 'Could not start walking route.',
    missing = 'No matching scene found.',
    storage = 'Scene storage is unavailable.',
    timeout = 'Loading or editing timed out.',
    failed = 'Could not play this scene.',
    usage = '/%s · /%s play <id> · /%s stop'
}
SceneText = SceneConfig.Locale=='en' and en or de
SceneText.usage=SceneText.usage:format(SceneConfig.Command,SceneConfig.Command,SceneConfig.Command)
