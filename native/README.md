# Entertainment YouTube 0.1.7

The service ignores NO_ERROR and a delayed item change on an established track. It checks a brief mid-file STOP against the current file and playback clock for 650 ms. A call, user pause, camera transition or new file takes precedence.

The optional suspend command stops the local file, releases the audio route and acknowledges the saved position. Only an explicit Resume restores playback after a call. An interrupted start or a lost socket falls back to the app bookmark.

The optional native component is an adaptation of [RideTube at e6eee28](https://github.com/JustAnotherPU/ridetube/tree/e6eee283b8567d48e5192b147ee6ad7dfb625084), © 2026 JustAnotherPU and contributors. Distributed under [GPL-3.0-or-later](LICENSE), subject to the [third-party notices](THIRD_PARTY_LICENSES). This fork is independent of RideTube, BMW and YouTube. The changes described below were made on 2026-12-31. The upstream author requests noncommercial use.

## What runs on the car

- Entertainment remains the application registered as mgu_browser. The new client and controls are in [apps/mgu_browser](../apps/mgu_browser). They communicate with the service using a local Unix socket. When the reversing camera takes over during playback, the client drops the video surface. During confirmed Reverse it can keep the current audio session active with video decoding switched off. The app never requests a new track while hidden. Other focus loss uses the in-memory bookmark. The daemon marks an unexpected mid-file MediaPlayer STOP with vehicleStop so the app can resume after the camera closes. Explicit pauses and microphone holds do not set that marker.
- The service uses the BMW media player for audio. It runs with elevated privileges and launches network helpers under a separate user. Its socket is restricted to the registered Entertainment app user. Unknown registrations do not get app access. The client does not take over the RideTube socket. Avoid running two players at the same time.
- The service stores sign-in state, recent positions and cached media locally under /var/opt/entertainment-yt. The website uses a different profile. The native transport uses the upstream unofficial video client. Availability and device sign-in depend on YouTube. The optional tool does not enable remote control, log submission, automatic downloader updates or offline downloads through the client. Updating that downloader requires a new tool build.
- The [decoder source](ytdec) uses the head unit's Intel media libraries and a separate frame file at /dev/shm/mgu-video-entertainment. This package targets ID7 only. The build checks imports against the upstream library lists. This is not a guarantee of hardware compatibility.
- **Privacy** — Only link a personal account on a trusted vehicle. Sign out in both profiles before sharing it. Signing out does not erase local playback positions. Do not post device codes or logs publicly.

## Startup and display

The app requests up to 720p by default. The initial video buffer is three seconds. The audio fetcher checks the first 512 KiB, then 1 MiB, and keeps at least 20 seconds of audio or 1.5 times the estimated remaining download time, whichever is longer, limited to the track length. These are media durations. Wall time depends on the connection. The service can retry the initial fetch twice. Entertainment 2.1.17 also retries temporary failures at the player level up to three times per video selection. A stop, loss of focus or manual pause prevents automatic restart. A network retry can step down from 720p to 480p. Playback stays native unless you explicitly open the browser.

A slow start gets extra time only when the service reports progress, a retry or a new stage. The first displayed frame is confirmed after the decoder publishes it. The renderer fits the picture into the available display area and centres it, leaving black bars as needed. No protected playback module is used by this service.

## Corresponding source and build

[tools/native_package.py](../tools/native_package.py) applies the service adaptations, including [search and feed pagination](search_pages.js). System Node 8 runs the daemon. The installer checks that runtime can parse the daemon before activation. The daemon keeps search, Home and Subscriptions continuation tokens in memory for the current connection. Watch Next uses the existing related-video request. [pins.json](pins.json) specifies the upstream service source package and the separate unchanged Node runtime by URL, size and SHA-256. The [upstream service sources and tests](https://github.com/JustAnotherPU/ridetube/tree/e6eee283b8567d48e5192b147ee6ad7dfb625084/native/jap-ridetube-d) document the protocol. Our published service archive itself contains the modified JavaScript, Python and service unit in source form. The decoder is built from this repository, replacing the upstream executable. The tool does not bundle a BMW SDK or firmware.

From the repository root, follow [Build and test](../README.md#build-and-test). The native build uses the upstream pinned Linux image. For offline inputs, RIDE_SERVICE, RIDE_NODE and MGU_KIT_ARCHIVE may point to previously downloaded archives. The same checksums are required. The separately hosted Node package is only copied into local USB builds.
