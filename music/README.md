# Musik für sn-scene

Lege eigene, für die Verteilung freigegebene Audiodateien in diesem Ordner ab. Verwende die Endungen `.ogg`, `.mp3` oder `.wav` und höchstens 4 MiB pro Datei. Auch ungenutzte Audiodateien mit diesen Endungen werden über das Manifest verteilt.

Trage pro Song in der vorhandenen Tabelle `Music` in `../config.lua` eine Zeile ein, zum Beispiel

```lua
arrival = { label = 'Ankunft', file = 'arrival.ogg' },
```

Der Dateiname muss exakt passen. Die ID links bleibt beim Austausch der Datei gleich. Nach dem Neuladen der Ressource steht der Titel in `/scene` unter **Medien → Musik** zur Auswahl.
