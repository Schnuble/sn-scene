# SN Scene Creator

![SN Scene Creator by Sixnature with the camera attached to a moving aircraft](https://raw.githubusercontent.com/Schnuble/sn-scene/v1.1.0/docs/images/cover.jpg)

[Download v1.1.0](https://github.com/Schnuble/sn-scene/releases/download/v1.1.0/sn-scene-1.1.0.zip) · [Deutsche Anleitung](https://github.com/Schnuble/sn-scene/blob/v1.1.0/docs/DE.md) · [License](https://github.com/Schnuble/sn-scene/blob/v1.1.0/LICENSE)

**SN Scene Creator** is a standalone cutscene editor by **Sixnature (Schnuble)**. Build a character intro or a vehicle showcase inside VI:MP. Place the cast, move the camera along a timeline and preview from any point. Save the scene once, then play it for one player from another resource.

**VI:MP 0.3.8-beta.2 or newer** · **English and German** · **No framework or database adapter required**

## New in 1.1.0

- **Logos and typography** — Time an animated WebP or a still image to a shot. Choose a frame, colour and transition, then style the title and subtitle independently.
- **Road AI** — Guide drivers along streets, tune their speed and traffic behaviour or let them roam. Scripted paths still work for precise camera timing.
- **Scene files** — Back up and move scenes as JSON. The first start imports the old VI:MP KVP library when there is no file index.
- **Preloading** — Request models and animations before playback, then start with a fade when the player is ready.

[![Logo editor with a framed wordmark and two typefaces](https://raw.githubusercontent.com/Schnuble/sn-scene/v1.1.0/docs/images/logos.png)](https://github.com/Schnuble/sn-scene/blob/v1.1.0/docs/images/logos.png)

**Upgrading from 1.0.x?** Back up the original database, configuration, scenes and media first. Keep the resource name and database for the [first launch](#scene-files-and-upgrades). Move custom ACE names from the old `SceneConfig.Permissions` to `config/permissions.lua`. Merge your settings into the new config so that the preload timeout is present.

## Try a scene

1. Extract **sn-scene-1.1.0.zip** into your server's `resources` directory. Check that `resources/sn-scene/fxmanifest.lua` exists.
2. Open `config.lua`. English is the release default. Set `Locale = 'de'` for German.
3. Check the server-only ACE keys in [config/permissions.lua](https://github.com/Schnuble/sn-scene/blob/v1.1.0/config/permissions.lua). For standalone use, grant the relevant permissions in `server.cfg`. Replace `<license>` with your own identifier and start the resource. On Sixnature servers, `sn-auth` reads the same keys through `GetGamePermissions` for role assignment in the ACP.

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
| [Camera](https://github.com/Schnuble/sn-scene/blob/v1.1.0/docs/images/orbit.jpg) | Place up to 48 keys. Cut, ease or move linearly between shots. Attach to one vehicle and aim at another, follow a moving subject, or set an orbit's radius, height and speed. Adjust FOV and shake. |
| [Cast and vehicles](https://github.com/Schnuble/sn-scene/blob/v1.1.0/docs/images/actors.jpg) | Place a double of the player, NPCs, vehicles and props. Assign seats, walking routes, timed animations and scenarios. Set an AI driver's speed and style per waypoint or use a scripted flight path. |
| [Look](https://github.com/Schnuble/sn-scene/blob/v1.1.0/docs/images/look.jpg) | Animate weather and time of day. Choose native timecycle presets, enter a name or 32-bit hash, adjust strength and blend between effects. Add colour grading, vignette and letterboxing. |
| [Media](https://github.com/Schnuble/sn-scene/blob/v1.1.0/docs/images/titles.jpg) | Time logos and titles, choose separate fonts for titles and subtitles, highlight individual words and add a local soundtrack. |

[See the airport scene in-game](https://github.com/Schnuble/sn-scene/blob/v1.1.0/docs/images/arrival.webp). The cover and four original feature previews show the editor over an illustrated backdrop. The logo screenshot shows the built editor in a browser.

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

### Logos and typography

Try the included animated example under **Media → Logos → Choose → vimp.webp**. Select **Add logo**, choose an anchor, then set the size, frame, start and end times. **Show logo** jumps to the cue. **Preview** plays the scene.

Place images directly in `resources/sn-scene/logos/` and restart the resource. In **Media → Logos**, enter the exact filename, check the thumbnail and choose **Add logo**. Use PNG, JPG, JPEG or WebP (including animated WebP), up to 4 MiB per file. Use lowercase extensions. The [logo folder guide](https://github.com/Schnuble/sn-scene/blob/v1.1.0/logos/README.md) lists the allowed characters. The resource distributes matching files to clients. No web rebuild is needed.

VI:MP does not provide a directory listing. To offer a picker, optionally list filenames in `SceneConfig.Logos` in `config.lua`, e.g. `Logos = {'Intro.webp', 'Studio.png'},`. Direct filename entry works independently of this list.

Each scene supports up to 24 logo cues with nine anchors, proportional sizing, frame style and colour, and timed fades, zooms, rises or wipes. Simultaneous logos need different anchors. Text and logos can overlap. The timeline controls each cue and transition. Animated WebP frames and loops follow the browser's image playback clock. A missing image is skipped during playback.

Under **Media → Titles**, choose a font separately for the title and subtitle. DM Sans, Unbounded, Barlow Condensed and Mr Dafoe are bundled locally with their licenses. Existing captions default to DM Sans.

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

### Scene files and upgrades

The server stores each scene in `resources/sn-scene/scenes/<id>.json`, for example `scenes/scene_1.json`. The file contains `scene` and `revision`. Scenes last 0.5–180 seconds and the normalized scene can use up to 32 KiB. The server maintains the list of IDs in `scenes/index.v1.json`. These files stay out of the client download. The built-in templates remain available independently.

- **First start after upgrading** — Keep the same resource name and original `vimp_db` for this start. Without an index, the server copies valid legacy KVP scenes into the writable `scenes/` directory, keeps existing files and saves the index last. It leaves the original database records untouched. Check the import count in the server log. Subsequent saves and deletions only change files.
- **Updates and backups** — Preserve the entire `scenes/` directory including the index, even when the library is empty. Removing the index can trigger a new import from old data. Keep the referenced logos, music and configuration with the backup. Leave `vimp_autoreload` disabled when editing scenes.
- **Manual edits** — Stop the resource first. To transfer a single scene, copy its file and add its ID once to the `ids` array in the destination index. The file name and `scene.id` must match. Windows device names such as `con` use `id.con.json` on all platforms. Restart the resource to load changes. The editor checks revisions and refuses to overwrite externally modified files.

The cast and cameras are local to the viewer. The player's real character stays at the original position. For a private intro, arrange isolation in your own spawn flow and release other cameras and NUI focus before starting playback. AI drivers can deviate from their routes. Place the camera relative to the vehicle to keep it in frame.

## Driving modes

In **Elements → Vehicle**, enable the engine and choose **Road AI**. Place the vehicle facing along its lane. Add a waypoint, move it onto the destination street and allow time for travel. Use **Preview** from the beginning to see the actual drive. If the driver seat is empty, the resource creates an invisible local driver.

- **Road AI** is the default for new vehicles. GTA navigates to the next destination. Add intermediate points just after junctions to guide the route. The driver switches legs near the waypoint, even when running late. Camera cuts and the scene end still follow the timeline.
- **Direct AI** retains the straight driving orders and timing of existing AI scenes.
- **Exact route** follows the authored transforms, including flight paths and old scenes with AI disabled.
- **Free drive** starts in traffic with just a speed and driving style. Saved waypoints stay inactive until you switch back.

Road AI can snap nearby off-road points to a road node at playback and slow down for turns at waypoints. Road AI and Free drive can request avoidance of traffic and pedestrians. Lane choice and exact arrival times depend on the game. Selecting **Pass through** at the last road waypoint continues in free drive. Scrubbing shows the authored path.

Enable **Ignore traffic lights** for an individual Road AI vehicle to request a continuous drive through intersections. It keeps its destinations, planned stops and obstacle settings. The switch defaults to off. The game may still yield to other traffic. World signals are unaffected.

**Manual**, **Full throttle** and **Free drive** compare actual speed with the requested speed. Once the driver pulls away, the scene adds forward acceleration on clear straights, up to the requested speed or the vehicle's estimated top speed. Full throttle accelerates harder than Manual. The assist backs off for turns, braking, obstacles and planned stops. Without a valid speed estimate and a clear path check, the driver controls acceleration. For a fast pass, select **Pass through** and leave room to brake beyond the camera.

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
| Server | `PreloadScene(src, id)`, `CancelPreload(src, preloadKey)`, `PlayScene(src, id, preloadKey?, fadeMs?)`, `StopScene(src, key)`, `IsPlaying(src)`, `ListScenes()` |
| Client | `PlayScene(id)`, `StopScene(key)`, `IsPlaying()`, `IsEditing()` |

Client playback requests are checked by the server. A successful client return means the request was sent. The local events `sn-scene:play` and `sn-scene:stop` accept the same arguments as the corresponding exports.

For a character intro, call `local ok, preloadKey = scenes:PreloadScene(src, 'intro')` from the server when the creator opens. The client requests models and animation dictionaries in the background. The creator keeps its camera, focus and player. Entities, vehicle seats and the player double are prepared once the creator has closed and the final character is ready. Start playback with `scenes:PlayScene(src, 'intro', ok and preloadKey or false, 350)`. Use the new playback key for all subsequent run events.

Cancel a pending request with `scenes:CancelPreload(src, preloadKey)` if the player leaves the creator. Each player can have one pending preload. It expires after `PreloadTimeout` ms. Playback always uses the latest saved version, even if a preload expired or its scene changed.

| Event | Client arguments | Server arguments |
| --- | --- | --- |
| `sn-scene:started` | `id, key` | `src, id, key` |
| `sn-scene:ending` | `id, reason, key, pose` | — |
| `sn-scene:finished` | `id, reason, key, pose` | `src, id, reason, key` |

The optional fourth argument `fadeMs` gives the caller time to fade its own overlay over the last shot. With a positive value (up to 1,500 ms or the scene length), `ending` signals the start of this window. A skip holds the current frame for the fade. Failures and forced stops clean up immediately. Client `finished` fires after cleanup and includes the final camera pose (`x, y, z, pitch, yaw, roll, fov`, angles in degrees) when a frame was drawn. A failed load can finish before the start event. Editor previews emit no lifecycle events. Typical finish reasons include `completed`, `skipped`, `stopped`, `failed` and `timeout`.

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

Copyright © 2026 Schnuble. [The sn-scene license](https://github.com/Schnuble/sn-scene/blob/v1.1.0/LICENSE) permits non-commercial use and private modifications. Redistribution, resale and commercial use are prohibited. Share the official release link.

React, React DOM, Scheduler, Lucide and Tailwind CSS retain their [own licenses](https://github.com/Schnuble/sn-scene/blob/v1.1.0/web/THIRD-PARTY.txt). [DM Sans](https://github.com/Schnuble/sn-scene/blob/v1.1.0/web/dm-sans.LICENSE.txt) and the [bundled Unbounded, Barlow Condensed and Mr Dafoe fonts](https://github.com/Schnuble/sn-scene/tree/v1.1.0/web/fonts) are distributed under the SIL Open Font License.

The airport template adapts the Runway location from [gtadb.org's GTA VI Landmarks Data](https://gtadb.org/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) via VI:MP's `synctest/config.lua`. Camera positions, elevation and routes were adjusted for this scene. Timecycle names were checked against [RAGE Tools](https://rage.tools/#/gta6/timecycles).
