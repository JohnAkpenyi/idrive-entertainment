# Entertainment 2.1.0 · Local iDrive 7 preview

This build combines the parked 2.0.4 launcher with [Beem-Net 1.6.14](https://github.com/waliworld/Beem-Net/tree/d3828f4a6e44144e8c6685cec795994a90933010). The separate 2.0.5 test tree is unchanged. Nothing has been published to MGU Store or installed on a car.

## Try it on this Mac

Run **Try Entertainment 2.1.command** in the original outputs folder. Keep the adjacent workspace in place. Open [the local simulator](http://127.0.0.1:8396/?panel=bottom) and wait about five seconds for Park. Click to simulate touch, use the square bracket keys to turn the dial, arrow keys to tilt, Return to select and Delete to go back. Chrome uses a temporary profile. Avoid entering personal credentials in the test session.

Select **Netflix**, return to Apps and open **Wi-Fi → Playback check**. This records what the browser reported about protected media. With an unsupported browser the app offers a phone QR code, **Browse website** and **Check again**. The QR code opens the official site on the phone. It contains no account information.

## What changed

- Entertainment connects to the on-demand Beem-Net service using the Store socket, with compatibility for the older socket path. The service uses the same Chromium engine payload as the previous build.
- The client requests changed rectangles, checks bounds and frame generation, and preserves pending display buffers. The backend can also send full frames and horizontal bands. Smaller updates can reduce copying when only part of the screen changes.
- New browser sessions start at the requested screen size with an English desktop browser identity. The launcher keeps touch and dial input, the optional native YouTube service, and the existing Movies, TV and Sports pages.
- Netflix, Prime Video and Disney+ check protected playback support before loading. A successful check means the browser recognised Widevine. The streaming service still decides whether a particular title can play.

## USB and licensing

The car gets Widevine automatically through a private USB catalogue built with `build.py --licensed-cdm`: it pins Beem-Net's published `beem-net-cdm` archive and keeps the required-dependency chain intact, so the Store installs "Beem-Net protected playback" together with Entertainment. GitHub builds stay CDM-free by design.


The USB ZIP contains an `mgu-repo` directory at its root. The standard catalogue includes the app, browser service, engine and optional YouTube packages. The car also needs compatible shared Store dependencies and a supported SDK donor. **Standalone Beem-Net and Entertainment use the same Browser slot.** Check the installed source, data and version before replacing anything. This preview has only been tested on a Mac.

The standard build includes no Widevine CDM, API keys or account data. It can use an authorised module already provisioned for the head unit. The simulator uses the Mac's Chrome installation. Successful Mac playback cannot establish that the car has a licensed module.

The build pins the engine and service in `tools/upstream.json`. In the standard service archive, only `component.json` and `files/build-provenance.json` change to make the CDM optional. All executable service files remain unchanged. The private USB option `--licensed-cdm` requires a separately supplied archive matching the pinned length and SHA-256. It preserves the original service and module. The tool never downloads that archive and rejects the option in GitHub mode. The option has only been tested with inert fixtures. Review licensing before using that mode or publishing a release.

## Verification

Run the commands in README.md from the source directory. The standard verifier checks the package manifest, local archive digests, browser service files, dependency versions and absence of a required CDM. The simulator opened the UK Netflix site and YouTube consent page. A public encrypted Sintel demo advanced through the integrated client and Mac backend. A separate run with Widevine unavailable reached the phone fallback. Signed-in Netflix playback, live sports, movie and episode providers, BMW audio, controls and hardware performance still need testing on this build.
