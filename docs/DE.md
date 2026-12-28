# SN Scene Creator

[English](https://github.com/Schnuble/sn-scene#readme) · [Download](https://github.com/Schnuble/sn-scene/releases/download/v1.1.0/sn-scene-1.1.0.zip) · [Lizenz](https://github.com/Schnuble/sn-scene/blob/v1.1.0/LICENSE)

Mit dem **SN Scene Creator** von **Sixnature (Schnuble)** erstellst du Zwischensequenzen direkt im Spiel. Eine Ressource kann für einen einzelnen Spieler eine gespeicherte Kamerafahrt starten und das Ergebnis über ein Ereignis empfangen. Der Editor nutzt dieselbe Kamera und dieselben Darsteller wie die Wiedergabe. Er benötigt weder einen Framework-Login noch einen DB-Adapter.

[Die Flughafenszene im Spiel ansehen](https://github.com/Schnuble/sn-scene/blob/v1.1.0/docs/images/arrival.webp)

## Neu in 1.1.0

Du kannst animierte Logos einblenden, Titel und Untertitel separat gestalten, Fahrern Straßenrouten zuweisen und Modelle und Animationen vor dem Start laden. Der Server speichert die Szenen als JSON-Dateien.

**Update von 1.0.x** — Sichere zuerst Datenbank, Einstellungen und Medien. Behalte beim ersten Start den Ressourcennamen und die bisherige `vimp_db` bei. Fehlt der Szenenindex, übernimmt der Server gültige Szenen aus dem bisherigen KVP-Speicher. Übertrage angepasste ACE-Namen aus `SceneConfig.Permissions` nach `config/permissions.lua`. Übernimm deine Einstellungen in die neue Konfiguration, damit `PreloadTimeout` erhalten bleibt.

## Installation

1. Ab VI:MP 0.3.8-beta.2 das Release-Archiv vollständig in `resources` entpacken. `fxmanifest.lua` liegt direkt in `resources/sn-scene`. Für die deutsche Oberfläche in `config.lua` den Wert `Locale = 'de'` setzen. Die ZIP enthält die fertige Oberfläche und alle benötigten Skripte einschließlich `debug_config.lua` und `sn_debug.lua`.
2. Im folgenden Beispiel die Kennung durch eine echte, serverseitig geprüfte Lizenz ersetzen. Wer bereits eine passende ACE-Gruppe hat, kann die drei Rechte einzeln dieser Gruppe geben.
3. Die Konfiguration beim nächsten Serverstart einlesen. Falls der optionale HUD-Anbieter verwendet wird, diesen vorher starten.

```cfg
add_ace group.scene_author scene.edit allow
add_ace group.scene_author scene.play allow
add_ace group.scene_author scene.delete allow
add_principal identifier.license:<lizenz> group.scene_author
ensure sn-scene
```

| ACE | Berechtigung |
| --- | --- |
| `scene.edit` | `/scene` öffnet den Editor. Liste lesen, Entwurf bearbeiten, Vorschau, speichern und kopieren |
| `scene.delete` | Gespeicherte Szene löschen, erfordert zusätzlich `scene.edit` |
| `scene.play` | `/scene play <id>` für sich selbst und `/scene stop` auch bei gesperrtem Überspringen |

Die Rechte prüft der Server. Alle Editor-Benutzer teilen sich dieselbe Bibliothek. Das Bearbeitungsrecht umfasst auch das Überschreiben bereits gespeicherter Szenen. Bei konkurrierenden Änderungen schützt die Revision vor dem Verlust neuerer Fassungen. Im Konfliktfall den Entwurf als Kopie sichern oder die aktuelle Fassung neu laden.

## Der erste Flug

1. Zu Fuß im Freien mit Platz nach vorne stehen und andere Menüs schließen. Mit `/scene` den Editor öffnen.
2. Unter **Szene → Vorlage · Helikopterflug** einen Entwurf erzeugen. Das Spieler-Double fliegt im Buzzard 45 m über dem Ausgangspunkt 96 m in Blickrichtung. Das Beispiel braucht zwölf Sekunden und wechselt von einer festen Kamera über eine Verfolgung zu einer am Fahrzeug befestigten Kamera.
3. **Vorschau** spielt ab dem Anfang. Der kleine Play-Knopf auf der Zeitleiste startet am gewählten Zeitpunkt. Esc beendet die Vorschau. Die Vorlage belegt erst mit **Speichern** einen Eintrag.
4. Unter **Szene** die ID beispielsweise auf `intro` setzen, speichern, den Editor schließen und mit `/scene play intro` testen.

IDs bestehen aus 1–40 Zeichen der Menge `a-z`, `0-9`, `_` und `-`. Eine gespeicherte ID bleibt fest. Zum Umbenennen der ID eine Kopie anlegen. Die Koordinaten der Vorlage stehen nach der Erstellung absolut in der Welt. Ein anderer Spieler sieht beim späteren Abspielen denselben Ort.

## Vorlage „Ankunft in Vice City“

Mit `/scene` den Reiter **Szene** öffnen, **Vorlage · Ankunft in Vice City** wählen und **Vorschau** drücken. Die 30 Sekunden lange Szene spielt immer am Vice City International Airport. Die reale Spielfigur bleibt am Ausgangsort. Für den ersten Sichttest empfiehlt sich die Nähe des Vorfelds bei `(-2860.3, -273.1, 4.7)`, damit die Umgebung bereits geladen ist.

| Zeit | Einstellung |
| --- | --- |
| 0–7 s | Die Kamera begleitet die Shamal über der rechten Tragfläche und verfolgt den Anflug vom Boden aus. |
| 7–13,5 s | Schnitt zum abgestellten Jet. Die Kamera fährt vom Gepäck zu den Wartenden. Das Bodenpersonal verschränkt die Arme, eine Reisende fotografiert und der Begleiter jubelt. |
| 13,5–17,6 s | Blick durch die Beifahrerseite auf das Spieler-Double, dann eine Nahaufnahme am Vorderrad. Der Einstieg ist im Schnitt ausgelassen. Fahrer und Double sitzen von Anfang an im Auto. |
| 17,6–30 s | Die Banshee fährt mit KI-Fahrer an. Die seitliche Kamera wechselt in die Verfolgung und steigt über der Ausfahrt auf. Ab Sekunde 25 erscheint „Willkommen in Vice City“ mit farbigem Ortsnamen und Untertitel. |

Die Vorlage wird als neuer Entwurf geöffnet. **Speichern** legt die erste freie ID wie `ankunft_1` an. Nach dem Schließen des Editors spielt `/scene play ankunft_1` die gespeicherte Fassung ab. Für weitere Kopien die tatsächlich angezeigte ID einsetzen. Ein automatischer Start bei der Charaktererstellung ist nicht eingerichtet.

Im Reiter **Elemente** lassen sich Personen, Requisiten und Fahrzeuge austauschen. Den letzten Flugpunkt vor dem Schnitt und den Sprung zum Standplatz zusammen mit dem Kameraschnitt bei 7 s verschieben. Der erste Wegpunkt der Banshee bestimmt die Wartezeit bis zur Abfahrt. Die Kamera folgt danach dem tatsächlichen Fahrzeug. Die KI kann vom geplanten Weg abweichen.

Die Quelldatei `templates/ankunft.json` wird beim UI-Build eingebunden. Für den Server reicht das fertige Paket. Änderungen am JSON wirken nach dem Neubau auf neue Entwürfe. Gespeicherte Kopien bleiben erhalten.

Der Drehort basiert auf „Runway“ aus den GTA VI Landmarks Data von [gtadb.org](https://gtadb.org/) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), übernommen aus der VI:MP-Konfiguration `synctest/config.lua`. Kameras, Höhen, Positionen und Fahrwege wurden für diese Vorlage neu gesetzt. Die Modellnamen stammen aus dem lokalen Modellkatalog von `sn-native-target`, die Szenario-Hashes aus den Animationslisten von Sixnature. Die Vorlage benötigt keine dieser Ressourcen.

## Texte, Logos und Musik

Optional kann `ensure sn-audio` vor `ensure sn-scene` stehen. Dann übernimmt die gemeinsame Audioressource die Wiedergabe über `PlayTimed` und erhält jede Sekunde die Szenenzeit über `Sync`. Die Titel bleiben im Ordner `sn-scene/music`. Ohne den Dienst läuft derselbe Player lokal in der Szene. Die Quellen des Players stehen in `ui/vendor/`. Musik wird nicht mitgeliefert.

`music_output` kennzeichnet einen ausgefallenen oder blockierten Audioausgang. Die F8-Diagnose `snaudio` misst mit gestarteter Audioressource eine Sekunde lang Wiedergabeuhr und Ausgabeposition. Wenn beide bei null bleiben, kann selbst eine erfolgreich dekodierte Datei stumm bleiben.

### Eine Einblendung platzieren

1. In `/scene` unter **Medien → Einblendungen** die Abspielposition wählen und **+ Text** drücken. **Abspann** setzt einen editierbaren Titel in die letzten fünf Sekunden der aktuellen Szene. Bei kürzeren Szenen nutzt er die verfügbare Zeit.
2. Titel und Untertitel eintragen. Eine der beiden Zeilen kann leer bleiben. Für jede Zeile lässt sich die Schrift separat wählen. DM Sans ist die Vorgabe. Unbounded, Barlow Condensed und Mr Dafoe sind ebenfalls lokal enthalten. Im Eingabefeld einzelne Wörter markieren und eine Farbe anklicken. Für eine eigene Farbe einen Hexwert wie `#FFB264` eingeben und den Pinsel drücken. **Farbe entfernen** setzt die Auswahl zurück.
3. Position, Start, Ende und beide Blenden in Sekunden wählen. Eine Blende mit Dauer 0 schaltet sofort um. Mit **Text zeigen** springt die Kamera zu einem Zeitpunkt, an dem der Text voll sichtbar ist.
4. Die Zeitleiste zeigt die Bereiche für oben, Mitte und unten getrennt an. Bis zu 24 Einblendungen sind möglich. Auf derselben Position dürfen sie sich nicht überschneiden. **Vorschau** zeigt den Text im gesamten Spielbild.

Die JSON-Daten speichern Zeiten in Millisekunden. Farbige Passagen sehen dort z. B. wie `Willkommen in [Vice City](#86DBC1)` aus. Die Felder zeigen den lesbaren Text. Für Titel und Untertitel gelten 256 bzw. 512 UTF-8-Bytes einschließlich Farbangaben. Die NUI zeichnet Text ohne Spielbildkopie. Reine Text- und Lautstärkeänderungen bauen die Darsteller nicht neu auf.

### Eigene Logos einblenden

Teste zuerst das mitgelieferte animierte Beispiel über **Medien → Logos → Auswählen → vimp.webp → Logo hinzufügen**. Die [Vorschau](https://github.com/Schnuble/sn-scene/blob/v1.1.0/docs/images/logos.png) zeigt den Editor mit einem eingerahmten Logo und zwei unterschiedlichen Schriften.

1. Bilder direkt in `resources/sn-scene/logos/` ablegen. PNG, JPG, JPEG und WebP einschließlich animierter WebP sind möglich. Pro Datei gelten höchstens 4 MiB. VI:MP verteilt die Bilder an alle verbundenen Spieler.
2. Die Dateiendung kleinschreiben und die Schreibweise des Namens beim Eintragen genau übernehmen. Zulässig sind bis zu 128 ASCII-Zeichen inklusive Endung. Mit Buchstabe, Ziffer oder Unterstrich beginnen. Danach sind auch Leerzeichen, Bindestriche und einzelne Punkte möglich. Unterordner und URLs sind gesperrt.
3. `sn-scene` neu starten. In **Medien → Logos** z. B. `Studio Intro.webp` eintippen. Das kleine Vorschaubild prüfen und **Logo hinzufügen** wählen. Der Editor benötigt dafür keinen neuen Web-Build. VI:MP stellt keine Ordnerliste bereit. Für die Schaltfläche **Auswählen** lassen sich häufig verwendete Namen optional in der vorhandenen `SceneConfig.Logos`-Liste in `config.lua` eintragen.
4. Eine der neun Positionen wählen, Größe und Rahmen einstellen. **Kontur**, **Ecken**, **Glas** und **Leuchten** verwenden die gewählte Rahmenfarbe. **Ohne** erhält eine freie Silhouette. Die Bildproportionen bleiben erhalten.
5. Start, Ende sowie Dauer der Ein- und Ausblendung in Sekunden festlegen. Zur Auswahl stehen **Blende**, **Zoom**, **Aufsteigen** und **Wischen**. **Logo zeigen** springt in die Einblendung. Die vollständige Vorschau zeigt sie über dem Spielbild.

Bis zu 24 Logos können neben den Texten laufen. Am selben Anker dürfen Logos zeitlich aneinander anschließen. Für gleichzeitige Logos verschiedene Anker wählen. Bei großen Bildern die Abstände im Vollbild prüfen. Die Szenenuhr steuert die Sichtbarkeit und die Übergänge. Das eingebettete WebP spielt der Browser mit seinem eigenen Bildtakt und der in der Datei hinterlegten Wiederholung ab. Die Zeitleiste spult die Einzelbilder einer WebP-Datei nicht vor oder zurück.

Die Szene speichert den Dateinamen. Beim Sichern und Umziehen des Servers auch `logos/` mitnehmen. Fehlt ein Bild, weist der Editor darauf hin. Bei der Wiedergabe laufen die übrigen Medien weiter.

### Eigene Musik bereitstellen

1. Vor dem Start der Ressource die eigene Audiodatei nach `resources/sn-scene/music/` hochladen. Verwende nur Musik, die du an die Clients verteilen darfst. VI:MP verteilt alle Dateien mit den Endungen `.mp3`, `.ogg` und `.wav`. Pro Datei sind höchstens 4 MiB möglich.
2. In `resources/sn-scene/config.lua` die vorhandene Tabelle `Music` befüllen. Eine stabile ID verweist auf den exakten Dateinamen.

```lua
Music = {
    arrival = {label = 'Arrival', file = 'arrival.mp3'},
},
```

3. Die Ressource nach Änderungen neu laden und unter **Medien → Musik** den Titel wählen. Eine Szene unterstützt einen Musiktitel mit eigener Lautstärke, Start- und Endzeit sowie zwei unabhängigen Blenden. **Im Song ab** bestimmt, an welcher Stelle der Datei die Musik einsetzt.
4. Beispiel für die Ausfahrt am Flughafen — Start bei 17,6 s, Ende bei 30 s, Song ab 12 s, Lautstärke 35 %, Einblenden 1 s, Ausblenden 2 s. Bei **Ab hier abspielen** ab Sekunde 25 beginnt die Musik dann bei 19,4 s im Song.

Die Zeit läuft ab der ersten Kameraeinstellung nach dem Laden der Darsteller. Beim Verschieben der Zeitleiste bleibt die Musik stumm. Sie läuft in der Vorschau und bei regulärer Wiedergabe einmal bis zum gesetzten Ende oder Dateiende. Bei Abbruch stoppt sie sofort. Entfernte Titel lassen sich im Editor ersetzen, die übrige Szene bleibt abspielbar. **Keine Musik** entfernt die Zuordnung.

Die NUI lädt den gewählten Titel einmal aus dem lokalen Ressourcenpaket und springt nach dem Lesen der Metadaten an die aktuelle Szenenzeit. Das funktioniert auch ohne HTTP-Teilabrufe. Bei einem Wiedergabe- oder Decoderfehler des eingebetteten Players (z. B. `MediaError 3`) übernimmt Web Audio automatisch. Es dekodiert dieselben Daten im Speicher und setzt an der inzwischen erreichten Stelle ein. Ein Zeitsprung verwendet den vorhandenen Audiopuffer erneut. Bei Abbruch und am Ende gibt die NUI den Puffer und die Audioverbindung frei.

Im Client-Log zeigt `[sn-scene] music_media` den Grund für den Wechsel, `[sn-scene] music_web_audio` die erfolgreiche Dekodierung und die Dauer in Sekunden. Falls auch der zweite Versuch scheitert, zeigt der Editor nach der Vorschau die betroffene Datei und den Fehler. Bei **HTTP 404** Dateiname, Großschreibung und Paket prüfen. Bei **Songstart liegt außerhalb des Titels** den Wert **Im Song ab** verkleinern. Der VI:MP-Paketcheck kann für jedes ungenutzte Audioformat `unmatched_manifest_glob` melden.

Erlaubt sind lokale Dateien mit Endung `.ogg`, `.mp3` oder `.wav` und höchstens 4 MiB pro Datei im aktuellen VI:MP-Build. Nutze maximal 128 Zeichen aus englischen Buchstaben, Ziffern, Leerzeichen, Unterstrich, Bindestrich und Punkt. Beginne mit Buchstabe, Ziffer oder Unterstrich, vermeide doppelte Punkte und beachte die Großschreibung. Die ID nutzt 1–40 Kleinbuchstaben, Ziffern, Unterstriche oder Bindestriche. Im Editor gibt es keinen Datei-Upload und keine externen Audio-URLs.

## Vorlage „Orbit & Laufweg“

Auf einer ebenen, freien Fläche `/scene` öffnen und **Szene → Vorlage · Orbit & Laufweg → Vorschau** wählen. Der Entwurf entsteht an deinem Standort und lässt sich unter eigener ID speichern. Vor dir sollten mindestens acht Meter Laufweg und rund um den Weg vier Meter für die Kamera frei sein.

Die Kamera umrundet das Spieler-Double in zwölf Sekunden. Das Double wartet eine Sekunde, geht dann fünf Meter und bleibt stehen. Der Entwurf verwendet **Vice City Glow**. Zum Vergleichen unter **Look** die Effekte zurücksetzen.

### Eine Kamera kreisen lassen

1. Im Reiter **Kamera** einen Kamerapunkt auswählen und **Position → Orbit** wählen. Beim Wechsel aus einer freien Ansicht liegt der erste Mittelpunkt fünf Meter in Blickrichtung.
2. Unter **Mittelpunkt** einen festen Punkt oder ein Element auswählen. **Am Spieler** setzt einen festen Weltpunkt an deiner aktuellen Position. Bei einer Figur, einem Objekt oder einem Fahrzeug verschiebt der Zielversatz das Zentrum relativ zum Element. Die Kamera folgt dessen tatsächlicher Position.
3. **Radius** bestimmt den horizontalen Abstand (0,25 bis 1.000 m). **Höhe über Ziel** ist der vertikale Abstand zum Mittelpunkt (−500 bis 500 m). Bei einem Zielversatz von 1 m nach oben und einer Höhe von 0,55 m liegt die Kamera 1,55 m über dem Ursprung der Figur.
4. **Geschwindigkeit** bestimmt den Winkel pro Sekunde (−360 bis 360). Bei 30°/s dauert eine Runde zwölf Sekunden. Negative Werte kehren die Drehrichtung um. Bei 0°/s folgt die Kamera dem Ziel aus dem **Startwinkel**. Dieser gilt ab der Zeit des Kamerapunkts und wird in Weltkoordinaten gemessen. 0° liegt auf der negativen Y-Achse, 90° auf der positiven X-Achse.

**Halten & Schnitt** lässt die Kamera bis zum nächsten Schnitt gleichmäßig kreisen. Mit **Linear** oder **Sanft** zwischen zwei Orbitpunkten desselben Ziels lassen sich Radius, Höhe und Zielversatz während der Fahrt ändern. Der zweite Startwinkel wird über den kürzesten Korrekturweg erreicht. Die Kamera weicht Wänden und Hindernissen nicht automatisch aus.

### Laufwege für NPCs und Spieler-Double

1. Unter **Elemente** eine Figur **zu Fuß** auswählen. **Start · 0 s → Platzieren** setzt die Anfangsposition.
2. Optional **Warten** wählen und die Zeit einstellen, bis zu der die Figur stehen bleibt. Der Wartepunkt behält die Position seines Vorgängers.
3. Mit **+ Wegpunkt → Platzieren** das nächste Ziel festlegen. Pro Wegpunkt **Ankunft (s)** und **Gangart** (Gehen, Laufen oder Sprinten) wählen. Bis zu 48 Weg- und Wartepunkte pro Figur sind möglich. Die angezeigte Zeit ist eine Schätzung.
4. Eine **Aktion** kann ab dem letzten Wegpunkt beginnen. Bei einem verlängerten Weg verschiebt der Editor eine zu frühe Aktion nach hinten. Ein Fahrzeugsitz entfernt den Laufweg der Figur.

Beim Verschieben des Zeitreglers wird die geplante Position auf der Verbindungslinie angezeigt. In der Vorschau und während der Wiedergabe erhält das lokale Double oder der NPC den nativen Auftrag `TaskGoToCoordAnyMeans`. Das Spiel bestimmt die tatsächlichen Schritte und den Weg um Hindernisse. Zur geplanten Ankunftszeit beginnt der nächste Abschnitt, auch wenn die Figur ihr Ziel noch nicht erreicht hat. Bei Umwegen mehr Zeit einplanen. Den echten Spieler bewegt der Laufweg nicht.

## Look, Wetter und Uhrzeit

Unter **Look → Umgebung** stehen bei **Start · 0 s** die Ausgangswerte für die Szene. Ohne weitere Punkte bleibt eine fest eingestellte Uhrzeit oder Wetterlage konstant. **Speichern** übernimmt die Einstellungen für die spätere Wiedergabe.

### Zeit und Wetter auf der Zeitleiste

1. Als Startwerte zum Beispiel **23:45** und **Sonnig** einstellen. Den Abspielkopf auf Sekunde 5 setzen.
2. **+ Uhrzeitpunkt** wählen, die Zielzeit auf **00:15** stellen und **Vorwärts** auswählen. **+ Wetterpunkt** an derselben Stelle setzen und **Gewitter** wählen. Bei **Linear** ist es nach 2,5 Sekunden Mitternacht und die Wettermischung liegt bei 50 Prozent.
3. Die Übergangsart gilt jeweils vom vorherigen Punkt bis zum gewählten Ziel. **Sanft** beschleunigt und bremst ab. **Halten & Schnitt** wechselt erst am Ziel. Für einen späteren Übergangsbeginn einen Punkt mit dem bisherigen Wert an den gewünschten Anfang setzen.
4. Die Zeitrichtung **Vorwärts**, **Rückwärts** oder **Kürzester Weg** gilt pro Uhrzeitpunkt. Wetter und Uhrzeit haben je bis zu 48 eigene Punkte. **Weltzeit** oder **Weltwetter** entfernt die Punkte der jeweiligen Spur.

Zeitleiste, Freecam, **Ab hier abspielen** und die reguläre Wiedergabe verwenden dieselbe Szenenzeit. Die Uhr wird sekundengenau berechnet. Das Wetter wird über `SetCurrWeatherState` gemischt. Fehlt diese Funktion, wechselt die Wetterlage am Zielpunkt. In der gespeicherten Szene stehen die Startwerte in `time` und `weather`, die nachfolgenden Punkte in `timeKeys` und `weatherKeys`. Das Feld `t` enthält Millisekunden ab Szenenbeginn.

### Native Timecycle-Effekte

Unter **Look → Timecycle** den Schalter **Native Effekte** einschalten. Die erste Einstellung gilt ab 0 s. Das Menü **Vorlage** bietet Arcade, Nachtsicht, Bloom, gedämpfte Farben, Sonnenuntergang, Nebel, Rückblende und Party. Die Namen stammen aus dem [GTA-VI-Katalog von rage.tools](https://rage.tools/#/gta6/timecycles). Die sichtbare Wirkung hängt auch von Umgebung und Beleuchtung ab.

Für einen eigenen Effekt unter **Name oder Hash** den Namen oder den 32-Bit-Hash des Modifiers eingeben und mit Enter oder beim Feldwechsel übernehmen. Für Nachtsicht sind `POSTFX_NightVision`, `0x8074D52B`, `2155140395` und `-2139826901` gleichwertig. Bei Namen mit Leerzeichen direkt am Anfang oder Ende den Hash verwenden. Der von GTA während der Wiedergabe gemeldete Index ist keine gültige Alternative zum Hash.

Für eine zehn Sekunden lange Szene kannst du diesen Ablauf ausprobieren.

| Start | Vorlage | Stärke | Übergang | Ergebnis |
| --- | --- | --- | --- | --- |
| 0 s | Arcade | 100 % | 1 s | Aus dem normalen Bild einblenden |
| 4 s | Nachtsicht | 40 % | 1,5 s | Von Arcade zu Nachtsicht wechseln |
| 8 s | Aus | – | 1 s | Ab 9 s ist wieder das normale Bild zu sehen |

Setze den Zeitzeiger an die gewünschte Stelle und wähle **+ Effektpunkt**. Jeder Übergang beginnt am jeweiligen Punkt. 0 s ergibt einen Schnitt. Mit derselben Vorlage am nächsten Punkt lässt sich nur die Stärke ändern. **Endblende** legt fest, wie lange der letzte aktive Effekt vor Szenenende ausblendet. Wenn der letzte Punkt bereits **Aus** ist, gilt dessen eigene Übergangszeit. Bei sehr kurzen Abschnitten kürzt die Wiedergabe die Blenden passend zum verfügbaren Zeitraum. Der Schalter **Native Effekte** deaktiviert die ganze Spur und behält ihre Punkte.

Für den direkten Mix zweier Effekte die Vorschau am oder vor dem Wechsel starten. GTA mischt die Effekte mit `SetTransitionTimecycleModifier`. Für das Beispiel oben ab 4 s abspielen und bei 5,5 s die volle Zielstärke prüfen. Beim manuellen Spulen, beim Einstieg mitten im Übergang oder auf Clients ohne diese Funktion führt die Blende über das normale Spielbild. So bleibt die Vorschau am gewählten Zeitpunkt stehen. Einblenden, Ausblenden und reine Stärkeänderungen folgen immer der Szenenuhr.

Die optionale Spur `timecycle` enthält `enabled`, `fadeOutMs` und bis zu 48 Einträge in `keys`. Jeder Eintrag enthält die Startzeit `t` in Millisekunden, `modifier` (Name, Hash oder leer für Aus), `strength` von 0 bis 1 und `blendMs` in Millisekunden. Die Punkte müssen in zeitlicher Reihenfolge vor dem Szenenende liegen. Bestehende Szenen ohne diese Spur brauchen keine Änderung.

Die Spur verwendet den lokalen Timecycle-Platz des Spiels. Ist er bereits durch eine andere Ressource belegt, bleibt deren Effekt erhalten. Einen laufenden Lab-Effekt vor dem Test mit `tc off` freigeben. Bei einem fehlenden Native oder einem vom Spiel abgelehnten Hash steht ein Hinweis im Editor und in F8. Die übrigen Szenenspuren laufen weiter.

### Fester Look

Für einen ersten Vergleich die Vorlage **Ankunft in Vice City** öffnen. Unter **Look** die Uhrzeit auf 18 Uhr und 30 Minuten stellen, **Leicht bewölkt** wählen und **Goldene Stunde** anklicken. Mit **Farben zurücksetzen** lässt sich derselbe Schnitt bei unverändertem Wetter und Licht vergleichen.

| Einstellung | Wirkung |
| --- | --- |
| Tageszeit | Weltzeit oder Startzeit im 24-Stunden-Format mit optionalen Zielzeiten |
| Wetter | Weltwetter oder eine von 15 Wetterlagen mit optionalen Übergängen |
| Farben | Noir, Goldene Stunde, Kühle Nacht und Vice City Glow setzen die Regler. Sättigung 0–200 %, Kontrast und Helligkeit 25–200 %, Sepia 0–100 % |
| Leuchten | Weicher, leicht getönter Lichtschein um helle Bildbereiche, 0–100 % |
| Vignette | Verdunkelt den Bildrand um bis zu 100 % |
| Kinobalken | Maskiert oben und unten auf 2,39:1. Auf breiteren Displays bleibt die volle Bildhöhe erhalten |
| Bewegungsunschärfe anpassen | Steuert die native Szenenkamera über `SetCamMotionBlurStrength`. 0 % schaltet die zusätzliche Unschärfe ab. Die sichtbare Wirkung hängt auch von den Grafikeinstellungen ab |

**Effekte zurücksetzen** entfernt Farben und Bildeffekte. Für die normale Umgebung **Weltzeit** und **Weltwetter** wählen. Änderungen an Zeit und Wetter betreffen nur den jeweiligen Client. Beim Verlassen des Editors oder beim Ende der Wiedergabe übernimmt die Ressource die aktuellen Werte von `sn-world`, falls verfügbar. Andernfalls stellt sie die zuvor gelesene Uhrzeit und den Wettertyp wieder her. Ein laufender Wetterübergang lässt sich dabei nicht fortsetzen.

**Vice City Glow** ist eine Annäherung. Das Preset setzt Sättigung auf 128 %, Kontrast auf 108 %, Helligkeit auf 104 %, Sepia auf 6 %, Leuchten auf 50 % und native Bewegungsunschärfe auf 24 %. Der genaue Modifier des Story-Effekts ist in der geprüften Version nicht bestätigt. **Farben zurücksetzen** deaktiviert auch das Leuchten. Die Bewegungsunschärfe hat ihren eigenen Schalter. Die Timecycle-Spur lässt sich unabhängig von den Farbreglern und Bildeffekten aktivieren und abschalten.

Farbregler und Leuchten verwenden gemeinsam eine lokale Bildquelle über [VI:MP Game View](https://github.com/VI-MP/VI-MP/blob/develop/docs/NUI.md). Das gefilterte Bild erreicht maximal 1280 × 720 bei 30 FPS und benötigt die ins Spiel gerenderte NUI in SDR. Bei HDR10, Overlay oder ausgefallener Bildübertragung bleibt das normale Spielbild sichtbar. Die übrigen Einstellungen funktionieren unabhängig davon. Bei neutralen Farben und 0 % Leuchten läuft keine Bildabfrage. Das Spielbild wird weder aufgezeichnet noch übertragen.

## Kamerafahrten und Darsteller

**Kamera** umfasst bis zu 48 Zeitpunkte. Punkt 1 liegt bei 0 s. Mit **Ausrichten** den gewählten festen Punkt direkt verändern. Mit **Freecam** eine neue Ansicht suchen und im Reiter Kamera mit **+ Punkt** die aktuelle Sicht einfügen. Am vorhandenen Zeitpunkt fügt der Editor den nächsten möglichen Punkt ein. Eine Zeit auf der Zeitleiste springt zum entsprechenden Bild. Die Dauer der Szene liegt zwischen 0,5 und 180 Sekunden.

- **Fest** hält eine Weltposition. **Anheften** bewegt die Position direkt mit einem Element. **Verfolgen** lässt sie mit leichter Verzögerung folgen. Der lokale Versatz bedeutet X nach rechts, Y nach vorn, Z nach oben, jeweils in Metern.
- Die Blickrichtung ist unabhängig davon. Sie kann eine feste Rotation, einen Punkt in der Welt oder ein bewegtes Element mit eigenem Zielversatz nutzen. Damit kann die Kamera zum Beispiel auf einem Begleitfahrzeug sitzen und einen Helikopter verfolgen.
- Der Übergang am Kamerapunkt gilt bis zum nächsten Punkt. **Sanft** beschleunigt und bremst, **Linear** hält das Tempo, **Halten & Schnitt** wechselt direkt am nächsten Punkt. FOV, Rollwinkel und die Stärke des Kamerawackelns lassen sich je Punkt einstellen.
- Nach dem letzten Punkt bleibt dessen Einstellung bis zum Ende aktiv, auch wenn sich das Ziel noch bewegt.

**Elemente** umfasst bis zu acht Fahrzeuge, 16 NPCs, ein Spieler-Double und 32 Objekte. Modellnamen oder vollständige Modellschlüssel als `0x…` eintragen. Das Spiel muss das jeweilige Modell laden können.

- Fahrzeuge haben eine Startposition und bis zu 48 Wegpunkte. Jeder Punkt legt die Ankunftszeit, Position, Ausrichtung und den Übergang **zum** Punkt fest.
- Mit **Motor einschalten** und einem KI-Fahrmodus fährt der Darsteller auf Sitz −1. Ist der Sitz frei, übernimmt ein unsichtbarer lokaler Fahrer. Für die tatsächliche Fahrt **Vorschau** ab dem Start nutzen. Beim Verschieben der Zeitleiste zeigt der Editor die gesetzten Positionen.
- Für eine Person unter **Im Fahrzeug** den Wagen und einen freien Sitz wählen. Platz −1 ist der Fahrer oder Pilot, 0 der erste Passagier. Die konkrete Sitzanzahl wird beim Laden geprüft. Im Sitzen übernimmt die Fahrzeugpose.
- Für Personen zu Fuß unter **Aktion** eine Animation oder ein Szenario wählen. Die **Startzeit (s)** lässt sich für jede Figur einzeln festlegen.
- Das Feld **Waffenmodell** setzt eine sichtbare Requisite an die Hand, etwa `w_me_baseballbat_01`. Modell und Handposition im Spiel prüfen. Es werden keine Waffen, Munition oder Inventargegenstände vergeben.
- **Spieler** übernimmt Modell und verfügbare Körperform des aktuellen Spielers für eine lokale Figur. Die bestätigten Outfit-Funktionen betreffen den echten Spieler. Kleidung und Gesicht des Doubles können abweichen. Platzieren, Fahrzeugfahrten und Animationen betreffen ausschließlich die Darsteller.

### Aktionen auf der Zeitleiste starten

1. Unter **Elemente** einen NPC oder das Spieler-Double auswählen. Die Figur muss für die Aktion zu Fuß sein.
2. Die Abspielposition auf den gewünschten Zeitpunkt setzen und unter **Aktion** ein Szenario oder eine Animation wählen. Die neue Aktion übernimmt die aktuelle Zeit, frühestens das Ende des Laufwegs. Am Szenenende wird der letzte Wegpunkt vorgeschlagen, bei Figuren ohne Laufweg 0 s.
3. Zum Verschieben entweder **Startzeit (s)** direkt eingeben oder den Zeitregler verschieben und **Zeit übernehmen** drücken. Die Markierung **Aktionsstart** zeigt den Zeitpunkt der ausgewählten Figur. Er muss vor dem Szenenende liegen.
4. **Vorschau** spielt ab dem Anfang. Die Wiedergabetaste an der Zeitleiste startet an der aktuellen Abspielposition. Beim Bearbeiten und Verschieben der Zeit bleiben die Figuren in Ruhe.

Beispiel für einen gestaffelten Auftritt — der erste NPC beginnt sein Szenario bei 2,5 s, das Spieler-Double startet seinen Clip bei 6 s. Das Laden der Figuren und Animationsdaten zählt nicht zur Szenenzeit. Gespeichert wird je Figur eine Aktion mit dem optionalen Feld `animation.startMs` in Millisekunden. Bestehende Szenen ohne Startzeit spielen diese Aktion bei 0 s.

Beginnt die Vorschau hinter dem Aktionsstart, startet ein fälliges Szenario sofort. Einen laufenden Clip startet die Vorschau von vorn mit der verbleibenden Dauer. Bereits abgelaufene Clips überspringt sie. Bei Animationen bleibt die Dauer in Millisekunden angegeben. Bei gesetztem Loop-Flag (Wert 1) versucht die Ressource einen beendeten Endlosclip neu zu starten. Die Wirkung von Blend-Werten und Flags hängt von der Unterstützung durch VI:MP ab.

### Fahrmodus

Für eine Straßenfahrt unter **Elemente → Fahrzeug → Fahrmodus** die **Straßen-KI** wählen. Das Auto auf der richtigen Fahrbahn in Fahrtrichtung platzieren. Mit **+ Wegpunkt** einen Punkt anlegen, diesen über **Platzieren** auf die Zielstraße verschieben und die Ankunftszeit setzen. Mit einem einzigen Ziel beginnen. Um eine bestimmte Abzweigung vorzugeben, einen Zwischenpunkt ein Stück hinter der Kreuzung auf der gewünschten Straße setzen. Für Kurven reicht normalerweise das Straßennetz des Spiels.

| Fahrmodus | Verwendung |
| --- | --- |
| Straßen-KI | Standard bei neuen Fahrzeugen. Die KI navigiert zum Ziel. Ein Zwischenziel gilt erst in seiner Nähe als erreicht. Bei Stau bleibt es auch nach seiner Zeitmarke aktiv. |
| Direkte KI | Der Fahrer steuert direkt auf den nächsten Punkt zu. Das eignet sich für freie Flächen. Ältere Szenen mit Fahrer-KI behalten diesen Modus. |
| Exakte Route | Position und Drehung folgen der Zeitleiste. Für Flüge, präzise Schnitte oder Rückwärtsfahrten. Die Bewegung ignoriert Hindernisse. Ältere Szenen mit deaktivierter KI behalten diesen Modus. |
| Freie Fahrt | Der Fahrer fährt ohne festes Ziel ab Szenenbeginn. Tempo und Fahrstil gelten für das Fahrzeug. Gespeicherte Wegpunkte bleiben erhalten und werden erst nach dem Moduswechsel wieder genutzt. |

Die ersten vier Fahrhilfen der Straßen-KI sind standardmäßig eingeschaltet. Du kannst sie für jedes Fahrzeug getrennt ändern.

- **Auf Straße setzen** erhält Punkte auf der Fahrbahn. Für Punkte daneben sucht die Wiedergabe einen Straßenknoten mit höchstens 12 m Abstand und 3 m Höhenunterschied. Bei fehlenden Straßendaten bleibt die gesetzte Position erhalten. Die gespeicherten Koordinaten bleiben unverändert.
- **Kurventempo senken** reduziert vor einem Richtungswechsel an einem Wegpunkt das gewünschte Tempo. Sobald der Wagen in die nächste Straße eingebogen ist, darf er wieder beschleunigen.
- **Verkehr meiden** und **Fußgänger meiden** fordern die KI zum Reagieren auf andere Fahrzeuge und Personen auf. Beide Optionen gibt es auch bei freier Fahrt. Kollisionen bleiben aktiv. Eine bestimmte Spur, freie Fahrt oder eine genaue Ankunftszeit lassen sich nicht garantieren.
- **Ampeln ignorieren** ist standardmäßig aus. Eingeschaltet versucht der Fahrer, Kreuzungen ohne Ampelstopp zu passieren. Alle Wegpunkte, **Anhalten** und die beiden Ausweichoptionen bleiben aktiv. Die Ampeln der Spielwelt bleiben unverändert. Bei Querverkehr, blockierter Spur oder Vorfahrt kann die KI weiterhin bremsen.

Die Kamera kann dem tatsächlichen Fahrzeug folgen. Plane Zeit für Verkehr und Kurven ein. Die Szenendauer und **Halten & Schnitt** bleiben verbindlich. Bei ausgeschaltetem Motor und bei Fluggeräten gilt die exakte Route. Bei **Freie Fahrt** ohne passenden Antrieb bleibt das Fahrzeug am Start.

### Tempo und Fahrstil pro Wegpunkt

Mit eingeschaltetem Motor im Modus **Straßen-KI** oder **Direkte KI** unter **Wegpunkt auswählen** einen Zielpunkt wählen oder mit **+ Wegpunkt** anlegen. Die Angaben gelten für die Fahrt **zu diesem Punkt**. Bei der Startposition und bei einem Schnitt gibt es keine Fahrt zum Punkt.

| Einstellung | Verhalten |
| --- | --- |
| Tempo · Automatisch | Wie bisher errechnet die KI das Zieltempo aus Entfernung und verbleibender Zeit, begrenzt auf 1 bis 45 m/s (3,6 bis 162 km/h). |
| Tempo · Manuell | Ein eigenes Zieltempo von 1 bis 500 km/h eingeben. Die Vorauswahl ist 80 km/h. |
| Tempo · Vollgas | Auf freien Geraden beschleunigt der Wagen stärker als bei **Manuell**. Die zusätzliche Beschleunigung endet bei der vom Spiel geschätzten Höchstgeschwindigkeit des Fahrzeugs. |
| Fahrstil | Normal, Sportlich und Aggressiv setzen die Aggressivität des Fahrers auf 0,2, 0,6 und 1,0. |
| Am Ziel · Auto | An Zwischenpunkten weiterfahren und am letzten Punkt anhalten. |
| Am Ziel · Anhalten | Am Punkt anhalten. Vor der nächsten Fahrstrecke bleibt der Wagen kurz stehen. Für einen längeren Halt zwei zeitlich getrennte Punkte an gleicher Position setzen. |
| Am Ziel · Durchfahren | Die Straßen-KI übernimmt vor dem Ziel den nächsten Abschnitt und fährt am letzten Punkt frei im Verkehr weiter. Die direkte KI verlängert den Abschnitt geradeaus. |

Bei **Manuell**, **Vollgas** und **Freie Fahrt** vergleicht die Szene das tatsächliche Tempo mit dem Zieltempo. Die KI fährt selbst an und lenkt. Auf freien Geraden unterstützt die Szene die Beschleunigung in Fahrtrichtung. Bei deutlichem Bremsen, in Kurven, bei fehlendem Bodenkontakt oder einem Hindernis im Prüfbereich setzt die Hilfe aus. Ohne gültige Höchstgeschwindigkeit oder freie Sicht bleibt die Beschleunigung der KI überlassen. Die Einstellung **Automatisch** bleibt unverändert.

Für eine schnelle Vorbeifahrt **Vollgas**, **Aggressiv** und **Durchfahren** kombinieren. Setze den Haltepunkt weit genug hinter die Kamera, damit der Bremsweg außerhalb der Aufnahme liegt. Bei direkter KI kann die Zeitleiste schon den nächsten Abschnitt auslösen, bevor der Wagen das Ziel erreicht. Bei der Straßen-KI wartet ein zu früh angekommener Wagen nach **Anhalten** bis zur gesetzten Zeit. Für einen längeren Halt einen zweiten Punkt an derselben Position mit späterer Zeit einfügen.

Die echte Figur bleibt währenddessen am ursprünglichen Ort. Die Ressource friert sie ein, blendet sie lokal aus und stellt ihren vorherigen Zustand wieder her. Sie wechselt keine Routing-Buckets und gibt keinen Schadensschutz. Für ein abgeschirmtes Intro den Spieler bis zum Ende im bereits bestehenden privaten Bereich halten. Erst nach Freigabe der vorherigen Kamera und des NUI-Fokus starten.

## Bedienung

| Taste | Funktion |
| --- | --- |
| W A S D, Maus oder I J K L | Kamera bewegen und schwenken |
| Leertaste / Strg, Shift / Alt | Steigen / sinken, schnell / fein |
| + / − | Bildwinkel der Freecam anpassen |
| R / F oder Mausrad | Beim Platzieren drehen |
| Bild auf / Bild ab | Höhe über der anvisierten Fläche anpassen |
| Linksklick, E oder Enter | Sicht oder gültige Position übernehmen |
| Esc | Platzierung, Freecam oder Vorschau verlassen, im Editor Schließen anfragen, freigegebene Wiedergabe überspringen |
| Strg+Z / Strg+Y | Rückgängig / wiederholen |
| Strg+S / Strg+Enter | Speichern / Vorschau ab Anfang |

In der Platzierung ist das ausgewählte Element halb transparent. Ein Treffer ist bis 120 m möglich. Für freie Punkte in der Luft zuerst die Position am Boden aufnehmen und dann Z anpassen. **Am Spieler** verwendet immer die Ausgangsposition der echten Figur.

## Server-API

Spieler über ihre aktuelle VI:MP-Verbindungs-ID ansprechen. Die aufrufende Serverressource entscheidet, für wen eine Szene gestartet wird. Für ein automatisches Intro braucht der Spieler **kein** `scene.play`.

```lua
local scenes = exports['sn-scene']
local intros = {}

local function startIntro(src)
    local ok, key = scenes:PlayScene(src, 'intro')
    if ok then intros[src] = key end
    return ok, key
end

AddEventHandler('sn-scene:finished', function(src, id, reason, key)
    if id ~= 'intro' or intros[src] ~= key then return end
    intros[src] = nil
    -- Hier den eigenen Ablauf auch bei Fehler oder Abbruch freigeben.
    -- Die weitere Verarbeitung kann den Abschlussgrund aus reason lesen.
end)
```

| Aufruf | Ergebnis |
| --- | --- |
| `PreloadScene(src, id)` | `true, preloadKey` bei angenommener Vorbereitung oder `false, grund`. Die Kamera bleibt beim Creator. |
| `CancelPreload(src, preloadKey)` | Verwirft genau diese Vorbereitung. |
| `PlayScene(src, id, preloadKey?, fadeMs?)` | `true, key` bei angenommener Wiedergabe oder `false, grund`, z. B. `busy`, `missing`, `player_missing`, `storage` |
| `StopScene(src, key)` | Stoppt genau diesen Lauf. Ohne Schlüssel stoppt der Export den aktuell laufenden Durchgang. |
| `IsPlaying(src)` | Auch während der Vorbereitung wahr |
| `ListScenes()` | Liste mit `id`, `name`, `duration` in ms und `revision` |

Alternativ funktionieren serverlokal `TriggerEvent('sn-scene:play', src, 'intro')` und `TriggerEvent('sn-scene:stop', src, key)`. Ereignisse haben keinen Rückgabewert. Bei einem abgelehnten Start gibt es keinen laufenden Durchgang. Für einen blockierenden Ablauf den Export nutzen und einen eigenen Rückweg für Ablehnung und Ressourcenstopp vorsehen.

Für ein Intro beim Öffnen des Creators auf dem Server `local ok, preloadKey = scenes:PreloadScene(src, 'intro')` aufrufen. Der Client fordert Modelle und Animationsbibliotheken im Hintergrund an. Fokus, Kamera und Spieler bleiben beim Creator. Die Darsteller, das Double mit dem fertigen Spielermodell und die Sitzbelegung werden erst beim Start der Szene vorbereitet. Sobald der Creator geschlossen und der Spieler bereit ist, startet `scenes:PlayScene(src, 'intro', ok and preloadKey or false, 350)` die Wiedergabe. Anschließend gilt der neue Schlüssel aus `PlayScene` für alle Ereignisse des Durchgangs.

Bei Abbruch `scenes:CancelPreload(src, preloadKey)` aufrufen. Pro Spieler bleibt höchstens eine Vorbereitung offen. Sie verfällt nach `PreloadTimeout` Millisekunden. Bei einem abgelaufenen Schlüssel oder einer zwischenzeitlich geänderten Szene verwendet der Start die aktuelle gespeicherte Version.

## Client-API

```lua
local scenes = exports['sn-scene']
local sent, why = scenes:PlayScene('intro')

AddEventHandler('sn-scene:finished', function(id, reason, key)
    if id ~= 'intro' then return end
    -- Hier die lokale Oberfläche nach dem Intro wieder freigeben.
end)
```

`PlayScene(id)` sendet eine Anfrage für den eigenen Spieler. `true` bedeutet hier nur, dass die Anfrage versandt wurde. Die Freigabe erfolgt serverseitig über `scene.play` oder einen Eintrag wie `PublicScenes = {intro = true}` in `config.lua`. Standardmäßig ist diese Liste leer. `StopScene(key)` überspringt nur eine dafür freigegebene Szene. `IsEditing()` und `IsPlaying()` geben den lokalen Zustand an. Lokal können auch `TriggerEvent('sn-scene:play', 'intro')` und `TriggerEvent('sn-scene:stop', key)` benutzt werden.

| Ereignis | Client | Server |
| --- | --- | --- |
| `sn-scene:started` | `id, key` | `src, id, key` |
| `sn-scene:ending` | `id, reason, key, pose` | — |
| `sn-scene:finished` | `id, reason, key, pose` | `src, id, reason, key` |

Der optionale vierte Parameter `fadeMs` öffnet ein Zeitfenster für die eigene Ausblendung, maximal 1.500 ms oder die Szenenlänge. Bei einem positiven Wert signalisiert `ending` den Beginn dieses Fensters. Beim Überspringen hält die Kamera die aktuelle Einstellung für die Dauer der Blende. Fehler und erzwungene Stopps räumen sofort auf. Der Client meldet nach dem Aufräumen in `finished` die letzte Kameraposition unter `pose` mit `x, y, z, pitch, yaw, roll, fov` und Winkeln in Grad, sofern die Szene bereits sichtbar war.

`started` folgt erst nach dem Laden. Bei einem Fehler davor kann direkt `finished` eintreffen. Die Vorschau im Editor erzeugt keine dieser Ereignisse. Gründe sind `completed`, `skipped`, `stopped`, `busy`, `interrupted`, `failed`, `timeout` und `resource_stop`. Bei einem Verbindungsverlust meldet der Server `disconnected`. Bei erzwungenem Stopp kann die Servermeldung vor dem lokalen Aufräumen eintreffen. Ein Client-Abschluss ist kein Nachweis für Belohnungen oder Berechtigungen.

## Betrieb und Tests

`config.lua` konfiguriert Sprache, Befehl, Rechte, öffentliche IDs, maximal 100 Szenen als Vorgabe, Ladezeitlimit, Editor-Leerlaufzeit, Ladeblende und optionalen HUD-Anbieter. Ein vorhandenes `sn-hud` liefert die Akzentfarbe und kann während der Szene ausgeblendet werden. Mit `HudResource = false` läuft der Editor ohne diese Anbindung.

### Szenen speichern und umziehen

Für jede gespeicherte Szene schreibt der Server eine eigene Datei, etwa `resources/sn-scene/scenes/scene_1.json`. Darin stehen die Szene unter `scene` und der Bearbeitungsstand unter `revision`. Die normalisierte Szene darf bis zu 32 KiB belegen. `scenes/index.v1.json` enthält die Liste der IDs. Die Dateien bleiben auf dem Server. Die mitgelieferten Vorlagen sind unabhängig davon im Editor verfügbar.

1. **Beim Umstieg** die bisherige `vimp_db` sichern und für den ersten Start mit demselben Ressourcennamen verwenden. Der Server braucht Schreibrechte in `scenes/`. Solange der Index fehlt, übernimmt er gültige KVP-Einträge aus `scene:v1:<id>`, behält vorhandene Dateien und schreibt den Index zuletzt. Die Anzahl importierter Szenen steht im Serverlog. Die alten Daten bleiben unverändert. Spätere Änderungen und Löschungen erfolgen ausschließlich in Dateien.
2. **Bei Updates oder einem Serverwechsel** den gesamten Ordner `scenes/` einschließlich Index erhalten, auch bei leerer Bibliothek. Ein fehlender Index kann den Import alter Daten erneut auslösen. Verwendete Musik und ihre Konfiguration separat mitnehmen. `vimp_autoreload` beim Bearbeiten deaktiviert lassen, damit ein Speichervorgang keinen automatischen Ressourcen-Neustart auslöst.
3. **Für einzelne Importe** die Ressource stoppen, die Szenendatei kopieren und die ID einmal in die Liste `ids` im Zielindex eintragen. Der Dateiname muss zu `scene.id` passen. Reservierte Windows-Namen wie `con` erhalten auf allen Plattformen den Dateinamen `id.con.json`. Nach dem Start liest der Server die Änderungen ein. Der Editor schützt vor konkurrierenden Änderungen und dem Überschreiben extern geänderter Dateien.

### Tests

Die folgenden Befehle laufen aus dem Quellordner. Die Weboberfläche basiert auf React, TypeScript und Tailwind CSS v4. Die Browserprüfungen verwenden einen simulierten VI:MP-Anschluss. Der optionale Servertest erzeugt eine eigene temporäre Konfiguration auf `127.0.0.1:17837` und startet ausschließlich Testprozesse.

```powershell
npm.cmd --prefix ui ci
npm.cmd --prefix ui run build
npm.cmd --prefix ui test
npm.cmd --prefix tests ci
npm.cmd --prefix tests test
node tests/vimp-smoke.mjs C:\VI-MP\vimp-server.exe . C:\VI-MP\vimp-bot.exe
```
