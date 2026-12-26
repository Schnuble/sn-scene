# SN Scene Creator

![SN Scene Creator by Sixnature with the camera attached to a moving aircraft](https://raw.githubusercontent.com/Schnuble/sn-scene/v1.0.1/docs/images/cover.jpg)

[Download v1.0.1](https://github.com/Schnuble/sn-scene/releases/download/v1.0.1/sn-scene-1.0.1.zip) · [Deutsche Anleitung](https://github.com/Schnuble/sn-scene/blob/main/docs/DE.md) · [License](https://github.com/Schnuble/sn-scene/blob/main/LICENSE)

**SN Scene Creator** is a standalone cutscene editor by **Sixnature (Schnuble)**. Build a character intro or a vehicle showcase inside VI:MP. Place the cast, move the camera along a timeline and preview from any point. Save the scene once, then play it for one player from another resource.

**VI:MP 0.3.8-beta.2 or newer** · **English and German** · **No framework or database adapter required**

## Try a scene

1. Extract **sn-scene-1.0.1.zip** into your server's `resources` directory. Check that `resources/sn-scene/fxmanifest.lua` exists.
2. Open `config.lua`. English is the release default. Set `Locale = 'de'` for German.
3. Give yourself the relevant ACE permissions in `server.cfg`. Replace `<license>` with your own identifier and start the resource.

```cfg
add_ace group.scene_author scene.edit allow
add_ace group.scene_author scene.play allow
add_ace group.scene_author scene.delete allow
add_principal identifier.license:<license> group.scene_author
ensure sn-scene
```

4. Stand outdoors on foot, close other menus and enter `/scene`. Open **Scene → Template · Orbit & walk**. Leave about eight metres clear ahead and four on either side. Press **Preview**.
5. Give the draft a scene ID such as `intro`, save and close the editor. Run `/scene play intro` to see the saved cutscene. Use `/scene stop` to stop it.

Two more templates are included. **Helicopter flight** starts above your position. **Arrival in Vice City** is a 30-second sequence at Vice City International Airport. For the first preview, stand near the apron at `-2860.3, -273.1, 4.7` so the surroundings are loaded.

## Direct the shot

| Track | What you can do |
| --- | --- |
| [Camera](https://github.com/Schnuble/sn-scene/blob/v1.0.1/docs/images/orbit.jpg) | Place up to 48 keys. Cut, ease or move linearly between shots. Attach to one vehicle and aim at another, follow a moving subject, or set an orbit's radius, height and speed. Adjust FOV and shake. |
| [Cast and vehicles](https://github.com/Schnuble/sn-scene/blob/v1.0.1/docs/images/actors.jpg) | Place a double of the player, NPCs, vehicles and props. Assign seats, walking routes, timed animations and scenarios. Set an AI driver's speed and style per waypoint or use a scripted flight path. |
| [Look](https://github.com/Schnuble/sn-scene/blob/v1.0.1/docs/images/look.jpg) | Animate weather and time of day. Choose native timecycle presets, enter a name or 32-bit hash, adjust strength and blend between effects. Add colour grading, vignette and letterboxing. |
| [Media](https://github.com/Schnuble/sn-scene/blob/v1.0.1/docs/images/titles.jpg) | Fade titles and subtitles in and out, highlight individual words and time a local soundtrack to the scene. |

[See the airport scene in-game](https://github.com/Schnuble/sn-scene/blob/v1.0.1/docs/images/arrival.webp). The cover and four feature previews show the editor over an illustrated backdrop.

**Timecycle example.** Under **Look → Timecycle**, enable native effects and start with `ARCADE_TL_1`. At four seconds, add `0x8074D52B` (night vision) at 40% strength with a 1.5-second blend. At eight seconds, add an **Off** key with a one-second blend. Play from before the change to see GTA mix the two effects. Scrubbing or starting mid-blend uses a fade through the unmodified image. An effect already owned by another resource is left alone.

### Controls

| Key | Action |
| --- | --- |
| WASD, mouse or IJKL | Move and aim the free camera |
| Space / Ctrl, Shift / Alt | Rise / descend, fast / precise movement |
| + / − | Adjust field of view |
| R / F or mouse wheel, Page Up / Page Down | Rotate or raise and lower a placed element |
| Left click, E or Enter | Confirm placement or camera position |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Ctrl+S / Ctrl+Enter | Save / preview from the start |
| Esc | Return to the editor, close it or skip an allowed scene |

### Optional music

Bring your own audio that you may distribute to connected players. The release includes no music. Place an MP3, OGG or WAV file in `sn-scene/music/` and register it in the existing `Music` table in `config.lua`.

```lua
Music = {
    arrival = {label = 'Arrival', file = 'arrival.ogg'},
},
```

Use the exact filename, a lowercase extension and at most 4 MiB per file. VI:MP sends all files matching the audio globs to players. Restart the resource, then select the track under **Media**. Each scene supports one track with an offset, volume, start and end times and separate fades.

## Access and storage

| Permission | Scope |
| --- | --- |
| `scene.edit` | Open the editor, read the shared library, preview, create and overwrite scenes. Grant only to trusted authors. |
| `scene.delete` | Delete a scene. Also requires `scene.edit`. |
| `scene.play` | Request playback by ID and stop playback even if skipping is disabled. |

The server checks access. To let players request a specific scene without general playback rights, set `PublicScenes = {intro = true}` in `config.lua`. The default list is empty. A trusted server resource can start a scene directly for a player without granting them an ACE.

Scenes last 0.5–180 seconds. Each saved scene occupies at most 32 KiB of JSON in VI:MP resource KVP storage. Keep the resource name and a persistent `vimp_db` across restarts. Back up the database before migrating. A revision check prevents concurrent editors from silently overwriting each other's changes.

The cast and cameras are local to the viewer. The player's real character stays at the original position. For a private intro, arrange isolation in your own spawn flow and release other cameras and NUI focus before starting playback. AI drivers can deviate from their routes. Place the camera relative to the vehicle to keep it in frame.

## Play a saved scene from Lua

On the server, pass the current connection ID. The returned key identifies this particular run, including when the same player repeats the same scene.

```lua
local scenes = exports['sn-scene']
local pending = {}

local function startIntro(src)
    local ok, key = scenes:PlayScene(src, 'intro')
    if ok then pending[src] = key end
    return ok, key
end

AddEventHandler('sn-scene:finished', function(src, id, reason, key)
    if id ~= 'intro' or pending[src] ~= key then return end
    pending[src] = nil
    -- Resume your spawn flow here, including on failure or cancellation.
end)
```

Call `startIntro(src)` when the character is ready. Handle a rejected start immediately. A client completion report is insufficient proof for a reward or permission change.

| Side | Exports |
| --- | --- |
| Server | `PlayScene(src, id)`, `StopScene(src, key)`, `IsPlaying(src)`, `ListScenes()` |
| Client | `PlayScene(id)`, `StopScene(key)`, `IsPlaying()`, `IsEditing()` |

Client playback requests are checked by the server. A successful client return means the request was sent. The local events `sn-scene:play` and `sn-scene:stop` accept the same arguments as the corresponding exports.

| Event | Client arguments | Server arguments |
| --- | --- | --- |
| `sn-scene:started` | `id, key` | `src, id, key` |
| `sn-scene:finished` | `id, reason, key` | `src, id, reason, key` |

A failed load can finish before the start event. Editor previews emit neither event. Typical finish reasons include `completed`, `skipped`, `stopped`, `failed` and `timeout`.

## Development

The release includes the built UI. To rebuild from source, use Node.js 22.17 or newer. The React, TypeScript and Tailwind CSS v4 project includes its audio and console helpers under `ui/vendor`. The optional `sn-hud`, `sn-world` and `sn-audio` integrations are detected at runtime.

```sh
npm --prefix ui ci
npm --prefix ui run build
npm --prefix tests ci
npm --prefix tests test
npm --prefix ui test
```

The UI tests use Edge on Windows and Chromium elsewhere. For Playwright Chromium, run `npx playwright install chromium` inside `ui` and set `UI_BROWSER=chromium`. Two playback tests require a local `music/arrival.mp3` and skip when it is absent. The optional command `node tests/vimp-smoke.mjs /path/to/vimp-server` checks packaging and persistence with a temporary local server on port 17837.

## License and credits

Copyright © 2026 Schnuble. [The sn-scene license](https://github.com/Schnuble/sn-scene/blob/main/LICENSE) permits non-commercial use and private modifications. Redistribution, resale and commercial use are prohibited. Share the official release link.

React, React DOM, Scheduler, Lucide and Tailwind CSS retain their [own licenses](https://github.com/Schnuble/sn-scene/blob/main/web/THIRD-PARTY.txt). [DM Sans](https://github.com/Schnuble/sn-scene/blob/main/web/dm-sans.LICENSE.txt) is distributed under the SIL Open Font License.

The airport template adapts the Runway location from [gtadb.org's GTA VI Landmarks Data](https://gtadb.org/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) via VI:MP's `synctest/config.lua`. Camera positions, elevation and routes were adjusted for this scene. Timecycle names were checked against [RAGE Tools](https://rage.tools/#/gta6/timecycles).
