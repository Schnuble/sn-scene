Config = Config or {}
Config.Permissions = {
    edit = {
        permission = 'scene.edit',
        label = 'Szenen bearbeiten',
        description = '/scene öffnet den Editor zum Laden, Testen und Speichern von Szenen.'
    },
    delete = {
        permission = 'scene.delete',
        label = 'Szenen löschen',
        description = 'Sensibel. Löscht gespeicherte Szenen im Editor. Erfordert zusätzlich das Bearbeitungsrecht.'
    },
    play = {
        permission = 'scene.play',
        label = 'Szenen abspielen',
        description = '/scene play startet auch nicht öffentlich freigegebene Szenen für dich selbst.'
    }
}

exports('GetGamePermissions', function() return Config.Permissions end)
