# Entertainment for Mac

Open **Entertainment.app** on an Apple silicon Mac running macOS 14 or later. Choose a tile with a click, the arrow keys or the scroll wheel. Press Return to open it. Escape backs out of local screens. Shift–Command–H returns to Apps. Command–R reloads the current view.

This build runs on a Mac. It has no connection to a vehicle.

Choose **Wi-Fi** in the top right to open the macOS network chooser. The launcher uses two equal rows of four tiles, with two columns on narrow windows.

## On-screen input

Select a text field to open the keyboard. Select ⇧ for uppercase, #+= for symbols, ⌫ to delete and Next to move to another field. Search or Done closes the keyboard. Click keys or use the arrows or scroll wheel and Return. Escape first closes the keyboard or an open picker. Stream and season choices appear inside the app. No system dialog is needed for these actions.

The keyboard is available in the main page of the built-in views. Sign-in screens inside third-party frames or the optional Chrome window may use their own input. Passwords stay in the field provided by the site. The keyboard does not save them.

## Movies and TV Shows

The catalogue fetches nearby rows and artwork as you scroll. More titles load automatically near the end of a row or search result list. Back returns you to your previous place.

Use the magnifier to search both catalogues. Select a title for details or choose a TV season and episode. Both catalogues share History and Continue Watching.

**Continue Watching** uses reported playback progress. A failed load alone does not count as watched. The app remembers the selected TV season and episode and stores positions for up to 150 episodes per title. It keeps up to 100 recent titles on this Mac. Use **History** to reopen completed titles, **Forget** in details to remove progress, and **Entertainment → Clear current app data** to clear this library.

During playback, move to the top edge to show Back and the stream selector. A stream switch keeps the same episode and requests the saved time when supported. Some players require Play or tapping for sound. Availability, embedded controls, progress and seeking depend on the provider. A listing in the catalogue does not guarantee that a stream is available. Use only content you have permission to watch.

| Menu option | Movie and TV player |
| --- | --- |
| Stream 1 | vidlink.pro |
| Stream 2 | vidsrc.sh |
| Stream 3 | vidsrc.me |
| Stream 4 | vidsrc.dev |
| Stream 5 | vidsrc.cc |
| Stream 6 | embed.su |
| Stream 7 | vidsrc.icu |
| Stream 8 | autoembed.cc |
| Stream 9 | vidsrc.to |

At test time, Stream 1 played the short film *Sintel*. Stream 2 displayed the Play screen. Stream 3 redirected to Stream 2. Streams 4 through 9 had connection or access failures, including a failure at a nested player. All remain selectable. Switch streams if a player is blank, unavailable or shows an unexpected prompt.

This product uses the TMDB API but is not endorsed or certified by TMDB.

## Sports

Choose a match to start playback. Move to the top edge to choose another feed where available. **All sports** lists categories. Select **Refresh access** after a plan change. The preview of all categories uses simulated access. No purchase is made here. Paid playback has not been tested.

Sports and the movie and TV players block new windows, downloads, external navigation and many advertising scripts. Ads or graphics within a feed can still appear.

## Sign-ins

Crunchyroll, Netflix, Prime Video and Disney+ open their official sites in Safari on the Mac. Safari manages these sessions, account controls and cookies. Use the same regular Safari profile on each visit. Website verification or expired sessions can require a new login. Return to Entertainment to select another tile. The built-in data clearing option does not clear Safari. YouTube uses its own persistent WebKit storage.

If Google declines the embedded sign-in, open YouTube and choose **Entertainment → Use Chrome for YouTube sign-in**. This opens a separate app-style window with a dedicated Chrome profile. After that, the tile opens this window until you choose **Open YouTube inside Entertainment**. Sign out inside Chrome to clear that session. **Clear current app data** clears only the current internal app’s WebKit storage and, for Movies and TV Shows, their shared library.

## Build and checks

This source contains no keys. The first time you open an unconfigured app, a secure pop-up asks for the Sports API key or the shared 32-character TMDB v3 API key for Movies and TV Shows. Choose **Save and open** to store it in Keychain and continue. To change a key, select **Entertainment → Sports key…** or **Entertainment → Movies and TV Shows key…**. A manually saved key takes precedence over the bundled one. A locally provisioned build uses the Mac Keychain for the wrapping keys. The app unlocks them automatically. A different Mac or re-signed build may need new provisioning. Never put credentials in source code or command-line arguments.

With the Apple developer tools installed, run these commands from this directory.

```sh
./build.sh
../Entertainment.app/Contents/MacOS/Entertainment --check
```

The offline check saves MenuPreview.png in the working directory and exercises the eight tiles and the Wi-Fi shortcut. The optional --check-sites test uses temporary storage and visits the service landing pages. Use ./build.sh --provision to enter both credentials at hidden prompts. Launch the executable with --check-access and --check-catalogue separately to confirm that each credential unlocks.

Menu.html contains the launcher. Cinema.html and Cinema.swift implement the shared library and player. Sports.html, Sports.swift and StartMatch.js implement match selection and playback. InputPanel.js handles on-screen typing and selection. SportsGuard.js, PlayerOverlays.js and the navigation rules in main.swift protect the embedded views.

## Using a hotspot

The launcher loads artwork after scrolling settles. Catalogue responses are cached temporarily in memory. Live match lists are reused for up to 30 seconds. Choose **Refresh** to see new matches or scores and **Refresh access** if you change plans. There is no automatic score polling. Leaving a local player removes its frame, including when you hide or minimise the app. A selected video may need to be reopened.

In embedded players that expose a compatible hls.js instance with a suitable lower rendition, automatic quality is limited to a maximum of 480p and a listed bitrate of 1.3 Mbps. A lower existing cap or manual selection takes priority. Other players, streaming sites and external Chrome control their own data use. The setting is not a guaranteed cap on transferred bytes.

## Launcher artwork

The eight launcher tiles use local artwork. Movies, TV Shows, Sports and the Wi-Fi shortcut have matching custom icons. The five branded tiles use the [Crunchyroll wordmark](https://www.crunchyroll.com/login), the [YouTube dark wordmark](https://www.gstatic.com/youtube/img/branding/youtubelogo/svg/youtubelogo_dark.svg), the Netflix wordmark from the [Netflix homepage](https://www.netflix.com/gb/), the [Prime Video header wordmark](https://m.media-amazon.com/images/G/01/digital/video/web/logo-min-remaster.png) and the [Disney+ press artwork](https://press.disneyplus.com/about/disney-plus-logo-2024). Marks belong to their respective owners. No logo is downloaded when you open the app.
