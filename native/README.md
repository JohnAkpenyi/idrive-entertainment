# Entertainment YouTube 0.1.0

The optional native component is an adaptation of [RideTube at e6eee28](https://github.com/JustAnotherPU/ridetube/tree/e6eee283b8567d48e5192b147ee6ad7dfb625084), © 2026 JustAnotherPU and contributors. Distributed under [GPL-3.0-or-later](LICENSE), subject to the [third-party notices](THIRD_PARTY_LICENSES). This fork is independent of RideTube, BMW and YouTube. The changes described below were made on 2026-12-31. The upstream author requests noncommercial use.

## What runs on the car

- Entertainment remains the application registered as mgu_browser. The new client and controls are in [apps/mgu_browser](../apps/mgu_browser). They communicate with the service using a local Unix socket. The client asks for video only during a visible, focused, parked session. Leaving that session closes the connection and stops the player.
- The service uses the BMW media player for audio. It runs with elevated privileges and launches network helpers under a separate user. Its socket is restricted to the registered Entertainment app user. Unknown registrations do not get app access. The client does not take over the RideTube socket. Avoid running two players at the same time.
- The service stores sign-in state, recent positions and cached media locally under /var/opt/entertainment-yt. The website uses a different profile. The native transport uses the upstream unofficial video client. Availability and device sign-in depend on YouTube. The optional tool does not enable remote control, log submission, automatic downloader updates or offline downloads through the client. Updating that downloader requires a new tool build.
- The [decoder source](ytdec) uses the head unit's Intel media libraries and a separate frame file at /dev/shm/mgu-video-entertainment. This package targets ID7 only. The build checks imports against the upstream library lists. This is not a guarantee of hardware compatibility.
- **Privacy** — Only link a personal account on a trusted vehicle. Sign out in both profiles before sharing it. Signing out does not erase local playback positions. Do not post device codes or logs publicly.

## Corresponding source and build

[tools/native_package.py](../tools/native_package.py) contains the complete service adaptations. [pins.json](pins.json) specifies the upstream service source package and the separate unchanged Node runtime by URL, size and SHA-256. The [upstream service sources and tests](https://github.com/JustAnotherPU/ridetube/tree/e6eee283b8567d48e5192b147ee6ad7dfb625084/native/jap-ridetube-d) document the protocol. Our published service archive itself contains the modified JavaScript, Python and service unit in source form. The decoder is built from this repository, replacing the upstream executable. The tool does not bundle a BMW SDK or firmware.

From the repository root, follow [Build and test](../README.md#build-and-test). The native build uses the upstream pinned Linux image. For offline inputs, RIDE_SERVICE, RIDE_NODE and MGU_KIT_ARCHIVE may point to previously downloaded archives. The same checksums are required. The separately hosted Node package is only copied into local USB builds.
