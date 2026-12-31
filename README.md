# Entertainment for iDrive 7

**2.1.0 local preview** · [Beem-Net integration, tests and licensing](BEEM-NET.md). This preview is available locally only.

An experimental, parked-only edition of [MGU Browser](https://github.com/pllanaio/mgu-browser) for ID7 with [MGU Store](https://github.com/robertnisipeanu/mgu-store). The first row opens Movies, TV Shows, YouTube and Sports. The second opens History, Netflix, Prime Video and Disney+. History opens the shared movie and episode list with one-press resume for unfinished titles. Tilt the dial up or down to move within a column. Tilt up from the first row to reach **Wi-Fi** in the header. Press to change networks or tilt down to return to the grid.

**One Browser slot.** The runtime expects the registered `mgu_browser` application. This edition uses that identity. Avoid installing a competing Browser source or replacing an existing Browser installation without first checking its data and version. The Store may show the same version as already installed.

## GitHub installation after a release

1. In MGU Store, open **Sources → Add source**. Enter `JohnAkpenyi/idrive-entertainment`. This public source works without a GitHub account or token.
2. Choose **Releases** and check for updates. Keep the official Store source enabled for shared tools.
3. Open **Store → Entertainment** and review the dependencies. Install only on a compatible ID7 unit with a supported local SDK donor. Follow any **Restart pending** prompt while parked.
4. In Park at zero speed, wait for the launcher. Select **Sports**, **Movies** or **TV Shows** for the first-use pop-up. This source contains no credentials. Use only services you are entitled to access.

## First-use pop-up

Choose **Sports** for the Sports API key, or **Movies** or **TV Shows** for the shared 32-character TMDB v3 API key. Use the dial or touch to type into the masked field. Select **Save and open** to launch the chosen app. The pop-up checks the format. The service checks access when the app loads. **Cancel** discards the entry. To change a key later, open **Wi-Fi → Library access** and select the corresponding service.

## Native YouTube

**Existing installs** — In MGU Store, open **Settings → Check now**, then **Installed → Entertainment → Update**. Keep the source set to Releases. To opt in, install the separate **Entertainment YouTube** tool from the same source. Accept its listed dependencies and follow any restart prompt while parked. There is no second launcher tile.

The tool is experimental and runs a privileged local service for BMW audio and video. It needs the default Store tools, including mgu-python, and the listed jap-node22 package. It starts its own service and keeps a separate account and playback history on the head unit. It does not need RideTube installed. See [native service details and source](native/README.md) before installing. Leave the tool uninstalled for browser-only YouTube.

Select **YouTube** in Entertainment. The native view has a quality button marked **480p**. If the service is missing, does not answer on time or the native display is unavailable, the mobile website opens. **Wi-Fi → Playback check** also shows whether the socket is present. A socket alone does not confirm that the car can play a video.

- Tilt right and press for Search. Turn and press to enter letters. Tilt right and press again to submit. Only the four visible videos request thumbnails.
- Select a video to start it. Press to pause or resume, turn to seek in 10-second steps and tilt left to return. Tilt down to step through the player controls. **Browser** opens that video on the website if native playback fails.
- **Sign in** offers a code for your phone. Browser and native accounts are separate. History remembers local positions even when signed out. Sign out before sharing a car. Use only an account and videos you have permission to use.
- The default is 480p on every connection, including iPhone hotspots. Select the quality button to cycle to 720p or 360p for the current app session. Playback depends on video format and availability.
- To return permanently to browser playback, sign out in the native view, leave the app and remove only **Entertainment YouTube** from the Store. Keep shared tools installed if other apps need them.

Testing used a desktop simulator, a generated package and stand-ins for the media hardware. No physical BMW has been verified with this fork. The native update covers YouTube. Movie, TV and sports providers currently supply web player pages. Those continue to use the browser.

## Browser playback

The YouTube website opens at 800 pixels wide and can drop to 704 during sustained slow playback. The first-party toolbar includes Search, Play or Pause and Reload. Search opens the on-screen keyboard and submits directly to YouTube. Use **Wi-Fi → Playback check** after returning to Apps to review the last three direct player or YouTube attempts. The rate is browser screen updates per second during playback, not a decoder measurement. Only counters and source labels are held in memory. Clear them on that screen or leave the parked session.

For movies and episodes the launcher prefers a saved source and can reuse a source with recorded progress for another title of the same type. Otherwise Stream 1 uses [the provider’s JW Player option](https://vidlink.pro/) first. With no advancing playback for 16 seconds at startup, it tries the standard player in the same tab. A second timeout returns to the picker. Other direct sources get one attempt. Choose **Change** at any time. A saved position is requested where supported.

In the Mac simulator, the built-in Chrome graphics defaults allowed the test film and TV episode to play. In Stream 1, Reload uses the last reported playback position. Use the 10-second buttons to jump back or forward. No live movie or episode provider has been verified on a physical head unit. Performance and availability can vary with the connection, title and site.

## Streaming compatibility

The app checks Widevine on an empty local page before opening Netflix, Prime Video or Disney+. When the browser reports that it cannot use Widevine, a QR code opens the official homepage on your phone. It includes no credentials. Playback stays on the phone. Choose **Browse website** to open the site on iDrive or **Check again** to repeat the local test. The toolbar shows the result and lets you check again. The playback check records Netflix watch-page activity separately from the Widevine capability test. No account, title or URL is saved in this check. [MGU Browser's stock engine](https://github.com/pllanaio/mgu-browser/blob/main/docs/DRM.md) ships without Widevine. With the standard Store-only setup, expect protected titles to be unavailable even if you can sign in. A detected module alone cannot guarantee account playback. YouTube, the catalogue and Sports are separate checks. No credentials or DRM components are supplied.

For the separate Apple silicon launcher, see [macOS](macOS/README.md). That separate launcher uses Safari for Netflix, Prime Video and Disney+. The Beem-Net simulator uses Chrome.

## Remembering sign-ins

Before opening a streaming site the launcher checks the protected browser profile and enables session storage if it was off. The runtime saves site data on this head unit, including session cookies. It opens the selected service without requesting old tabs. This preference applies to the whole MGU Browser profile. The launcher leaves the cache preference alone and never requests saved passwords. A warning appears if session storage is unavailable.

Sign in on the device once and choose **Stay signed in** when offered. Verification prompts, account policy and expiry can require another login. Mac and car sign-ins are separate. Anyone who uses the same browser profile may have access to signed-in accounts. Sign out within each service before handing over the car.

## Releases

The workflow builds a credential-free Store package from main and updates the catalog release. Increment the version in apps/mgu_browser/app.json for every update. The browser tools come from pinned upstream releases. Change the native tool version in tools/native_package.py when modifying that service.

## Phone and controls

- Save the iPhone Personal Hotspot in **MGU Store → Settings → Wi-Fi**. Select Wi-Fi as the preferred connection if available. You can keep multiple hotspots saved in MGU Store. The Store controls network priority and fallback.
- The app has **Wi-Fi → Choose network**, manual network entry, reconnect and an HTTPS check. A scan can enable Wi-Fi. The app reuses an active uplink and requests a saved-network retry when offline. A wireless CarPlay pairing alone does not configure Personal Hotspot.
- Select another secured network and enter its password. The app waits for the requested name and checks HTTPS. If you select a different saved network you may need to enter the password again. To reuse its saved password directly or join open Wi-Fi, choose that network in **MGU Store → Settings → Wi-Fi**. The Browser connection interface accepts 8 to 63 printable ASCII password characters. Wi-Fi names can contain up to 32 UTF-8 bytes.

### Using a touchscreen

On supported iDrive 7 displays, tap an app or Wi-Fi directly. Swipe sideways through movie and TV rows and vertically through lists. Tap Search to type on the screen. You can switch between touch and the controller without changing settings.

Tap a full-screen browser video to reveal playback controls. Tap Exit to return to the page. With the optional native YouTube player, tap to show the controls and tap or drag along the timeline to seek when the duration is known. Third-party players control their own page buttons.

### Using iDrive without a touchscreen

Turn the controller to move the mint outline and press to choose. Tilt left to go back on a page. The launcher requests dial input only while parked and in the foreground on supported non-touch renderers. If BMW retains the dial, use the native **Previous**, **Select**, **Next**, **Up**, **Down**, **Right** and **Back** buttons. Availability depends on the renderer and head unit.

| Where | Shortcut |
| --- | --- |
| Launcher | Tilt between tiles. Tilt up from the top row to reach Wi-Fi. |
| Movies and TV Shows | Tilt up or down to change rows. Turn to browse titles. Tilt right for Search. |
| Keyboard | Turn to move between keys. Tilt up or down to switch rows. Tilt right to highlight Search, Done or Save and press to confirm. Tilt left to cancel. |
| Direct player | Press for play or pause. Tilt up to change streams or down for full screen. Turn for the toolbar. |
| Sports and embedded players | Turn to the stream selector and press. Tilt right for the toolbar. |
| Full screen | Turn to choose an action. Tilt left or right to seek where supported. Tilt down to exit. |
| YouTube website | Tilt right then press to search. On a watch page this shortcut instead selects Play or Pause. Turn to choose Pointer, Reload or another toolbar button. |
| Other streaming sites | Turn to focus links. Tilt right and press to open Pointer. Turn to move across, tilt up or down, then press to click. Tilt left to cancel. |
| Toolbar | Turn and press to choose a control, including Keyboard. Tilt down to return to the page. |

BMW manages Home, hardware Back, volume and steering-wheel controls. Touch remains available on supported displays.

## Limits and privacy

Use only while parked. The launcher requires a visible, focused app, Park and three seconds of zero speed. Missing or conflicting gear information, lost signal providers, a stale speed reading, movement or loss of focus lock the app. If the Park screen stays up, close the app and check vehicle signal compatibility.

Runtime support depends on the head unit, codecs, DRM, service sign-in rules and provider availability. There is no bundled CDM. Website sessions use the Browser runtime's profile storage where supported. Sign out on shared vehicles. For silent video, select **Unmute** if shown. If another app is using the media route, pause it and select **Audio** to reconnect. The app retries brief audio interruptions and leaves existing connections in place.

Movies and TV Shows open the selected stream in an app-controlled tab. Select **Change** to switch streams. If an alternate fails before playback starts, the app tries Stream 1 for the same title, season, episode and saved position. Stream 1 never switches back automatically. You can still try the restricted frame for Streams 5, 7, 8 and 9 from the stream controls. Slots 4 and 6 were retired. Saved numbers are unchanged. Sports keeps its restricted frame. Direct players use a separate internal tab, with the catalogue kept in the background. The launcher closes new pop-up tabs and checks the selected player address. It cannot remove all overlays inside a site.

The app requests British English for the browser and catalogue. Account preferences and individual websites can override it. Select **Search** to use the on-screen keyboard and choose **Search** to see results. Players request autoplay. In-player advertising, manual play requirements and regional availability remain provider-controlled.

History and keys are stored locally. After entry, keys are in an owner-only settings file on the head unit. Users with privileged filesystem access could read them. Use the per-title **Forget** control for history. Do not distribute the contents of the app's data directory.

## Build and test

Use Docker with linux/amd64 support, Make, a C++ compiler, Node 22 and Python 3.11 or newer as a regular user. From this directory run the following commands. The output folder must be empty.

```sh
make -C native/ytdec target VERSION=entertainment-0.1.0
python3 tools/build.py --github example/idrive-entertainment --out dist
node --test test/*.test.js
python3 test/beem_packaging.py
python3 tools/verify_release.py dist
```

The example only generates local files. Change the example owner for a real release. The build verifies a pinned [iDrive 7 kit](https://github.com/cauliflowermossgrape/idrive7-apps) archive and omits the temporary SDK placeholder. To create a USB catalogue with your own keys entered later, place the original mgu-browser and mgu-browser-engine archives specified in `tools/upstream.json` in a local directory and use `python3 tools/build.py --usb /path/to/archives --out USB/mgu-repo`. It verifies sizes and SHA-256 before copying.

This edition changes the launcher, parking checks, service navigation, media controls, network screens, account setup and audio handling. Browser code and kit retain their respective MIT notices in LICENSE.browser and LICENSE.kit. The font atlases retain the Ubuntu Font Licence under assets/ui-fonts. See UPSTREAM_NOTICES.md for the original project's notices. Brand names and marks belong to their owners. This project is independent of BMW and the named services.

See the [Store publishing format](https://github.com/robertnisipeanu/mgu-store/blob/main/docs/PUBLISHING.md), [Internet uplink](https://github.com/robertnisipeanu/mgu-store/blob/main/native/mgu-uplink/README.md) and [Browser runtime notes](https://github.com/pllanaio/mgu-browser/blob/main/docs/MGU_STORE.md).

## Using a hotspot

The app requests compressed catalogue responses and keeps a temporary memory cache. Browsing results last up to 15 minutes, search results one minute, and live match lists 30 seconds. **Refresh** fetches a new list immediately. **Refresh access** checks for a changed subscription. The match screen does not update scores automatically. Player tickets are requested individually and never cached.

The app waits briefly for scrolling to settle before requesting visible artwork or more rows. Starting a player cancels unfinished catalogue work. The launcher checks internet access when the network changes or when you press **Check internet**. Store services and websites may run their own network checks.

Playback starts at a browser width of 960 pixels. If updates stay slow or frames keep getting skipped for 3.5 seconds, the app can reduce the width to 800 pixels for the session. That reduces the amount of image data to process at the cost of some sharpness. The native renderer skips unchanged side bars. The software fallback targets up to 24 fps when pictures change. Actual frame rates depend on the head unit, browser and source.

A smaller browser view can help an adaptive player choose a smaller version. It does not enforce a mobile data budget. For a predictable reduction, use the player's own quality menu when available. Close the player with Back or Apps when finished. Leaving the BMW app or losing the Park condition stops the browser session.

## Launcher artwork

The eight launcher tiles use local artwork. Movies, TV Shows, Sports, History and the Wi-Fi shortcut have matching custom icons. The four branded tiles use the [YouTube dark wordmark](https://www.gstatic.com/youtube/img/branding/youtubelogo/svg/youtubelogo_dark.svg), the Netflix wordmark from the [Netflix homepage](https://www.netflix.com/gb/), the [Prime Video header wordmark](https://m.media-amazon.com/images/G/01/digital/video/web/logo-min-remaster.png) and the [Disney+ press artwork](https://press.disneyplus.com/about/disney-plus-logo-2024). Marks belong to their respective owners. No logo is downloaded when you open the app.

The launcher includes pre-rendered tiles for the iDrive renderer. If you change Menu.html.txt, regenerate marks.js using `node tools/tiles.cjs` with the playwright-core package and Chrome available. This step is unnecessary for a standard build.
