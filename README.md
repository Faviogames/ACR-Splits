# ACR LAPS ONLINE

Windows client for [acrsplits.online](https://acrsplits.online), community records for unofficial Assetto Corsa Rally stages.

## Install

Download **ACR-Splits-Setup.exe** from [the latest release](https://github.com/Faviogames/ACR-Splits/releases/latest).
Run it as your normal Windows user. It extracts to `%LOCALAPPDATA%\ACRSplits`, adds **ACR LAPS ONLINE** to the Start menu and opens the app. No Stage Exporter or Python installation is required. Windows x64; Microsoft Edge WebView2 Runtime is required (normally included on Windows 11; obtain missing runtime only from https://developer.microsoft.com/microsoft-edge/webview2/).

The installer is currently unsigned: Windows SmartScreen may show an unknown publisher warning.

## Updates

Use the **ACR LAPS ONLINE** Start-menu shortcut. Each launch checks this repository's latest stable GitHub release. A newer installer is downloaded automatically from this fixed repository, verified against GitHub's SHA-256 asset digest and applied before the client starts. Without Internet or if verification fails, the installed version starts and the failure is recorded in `%LOCALAPPDATA%\ACRSplits\update.log`.

Versions are stored in `versions/`; settings, encrypted Discord session and captures are stored separately in `data/`. Updates preserve this directory. Existing Stage Exporter installs keep their original data; this installer does not copy or publish it automatically. Since0.8.7 the native app performs update checks itself; shortcuts pinned to an older version redirect to the selected current version. Old application versions are retained; run history has separate automatic retention (see below).

## Record

Open the app before starting the stage. Capture starts automatically when the stage clock advances. Leave the result screen so the game saves its official stage, car, raw time and penalties. Sign in with Discord, choose your permanent pilot name and confirm the upload. Capture reads game telemetry and saves; it never modifies them. Upload is user-confirmed, not automatic. Private compact traces support server-side plausibility checks; this is not game anti-cheat attestation.


## Local run retention

At 20 saved runs, the app deletes the oldest local runs and their full telemetry files, keeping the 10 most recent. The rule runs at startup and after saving a new result; 11–19 runs remain until the next threshold. Deleted local runs cannot be uploaded later, so upload any result you want to share before it ages out. Results already uploaded remain online. Incomplete or unrecognized attempts, save reports, settings and account sessions are not deleted by this rule.

## Desktop design

[Brand and UI guidelines](docs/brand/README.md) cover the logo, colors, typography and controls. The [illustrated review](docs/brand/ACR-LAPS-ONLINE.pdf) compares Session, My times, compact mode and confirmation dialogs before and after the refresh.

## Build

Requires .NET SDK10, PowerShell and the official [Inno Setup7 compiler](https://jrsoftware.org/inno-setup/downloads) on Windows x64. The compiler is a development tool; it is not bundled in the app.

1. Download the official Python3.14.0 embeddable Windows x64 archive to `records/build-tools/python-3.14.0-embed-amd64.zip`.
2. Run `./records/build_desktop.ps1 -InnoCompiler '<path-to-ISCC.exe>'` (or set `INNO_SETUP_ISCC`).
3. Run `dotnet run --project records/desktop-tests/UpdaterTests.csproj -c Release`.
4. Run `./records/test_light_installer.ps1 -Installer './records/dist/ACR-Splits-Setup.exe' -Payload './records/dist/payload' -TestRoot '<new-isolated-directory>'`. This tests fresh install, reinstall, both legacy shortcuts, migration, blocked/failed updates, downgrade prevention, native offline startup/data reuse and uninstall preservation. Test mode confines shortcuts to the fixture and does not register it in Windows.
5. Existing Python app/language/authentication checks remain applicable. No player run is uploaded for installer tests.

Output: `records/dist/ACR-Splits-Setup.exe` and `SHA256SUMS.txt`. Since0.8.7 the installer is native and does not embed another .NET runtime. App/Python/runtime dependencies remain in the application payload. Images are packaged byte-for-byte, without resizing or recompression of their files.

For each release, update build_desktop.ps1, desktop/ACRModRecords.csproj, app.py, ui/index.html and ui/i18n.js. The build passes this version to installer/ACRSplits.iss. The older installer/Program.cs and Installer.csproj are retained as migration references for0.8.6 and earlier; they are no longer built. The former `--self-test` installer mode is replaced by test_light_installer.ps1.

Publish stable `vX.Y.Z` with the fixed **ACR-Splits-Setup.exe** name and SHA256SUMS.txt; GitHub's SHA256 digest is required. Do not replace older release assets. Existing0.8.6 launchers can download the new installer and pass their `--replace` handoff. Installed app checks are restricted to this repository, validate URL/size/digest and fall back to the installed version offline. The installer never force-closes a running app. Previous versions and existing legacy launchers are retained; run-history retention is described above.

Only client sources and the stage-name catalogue are published. No game saves, traces, sessions, backend or exporter binaries. Runtime components retain their licenses. This project is independent of the game developer.

## Version 0.8.0

FOR YOUR MODS. English by default with persistent Spanish in Settings. Larger labels, stage leaderboards in the client, and a branded executable/installer icon. JSON export is retained in source but disabled in the normal interface. The website adds stable three-colour rally avatars and private notifications capped at 20 deliveries per UTC day, retaining the latest 50. Reverse stages are temporarily hidden on the website; the database and capture catalogue retain them.

The existing GitHub repository, download asset filename, AppData folder and legacy launcher/executable aliases remain compatible with version 0.7. The new main executable is ACR LAPS ONLINE.exe. Signing is separate from the app icon; this build remains unsigned.

## Version 0.8.1

Simplified desktop navigation: Session and My times. Settings and Leaderboards were removed; EN / ES is now a small selector in the top bar. Language choice is remembered. Capture and compact-window controls remain directly accessible. Website leaderboards stay at acrsplits.online. Existing official installers update automatically on the next launch; legacy portable clients need the standalone installer once.

## Version 0.8.2

Adds Sando Rally Chile BioBio and Reverse using the game's exact result IDs. Existing locally captured attempts can be reconciled after restarting the app. Upload still requires the pilot's confirmation. Reverse stages retain the website's existing visibility policy.

## Version 0.8.3

Adds Felgueiras (WRCG Portugal SS3). Existing complete captures can recover their official results after restarting; players still choose when to upload. The website validates the stage against its independent installed-map reference. Existing data and penalties are preserved.


## Version 0.8.4

Recognizes Oxmod Thiérache S1 (`AcrXsThi04FullForward`) and recovers previously unsupported complete captures using an exact new game-save result match. Existing game penalties are preserved. Route validation remains pending until an independent reference passes verification.

## Version 0.8.5

New LAPS ONLINE stopwatch artwork in the sidebar, favicon, application and installer icons. Windows icon includes16,24,32,48,64,128 and256px frames. Sessions, captures and record validation are unchanged.

## Version 0.8.6

The application version folder now contains only one application executable: **ACR LAPS ONLINE.exe**. The identical ACR MOD RECORDS.exe compatibility copy and stale build files are no longer shipped. Builds use a fresh publish directory. The installer updates known legacy Start-menu shortcuts to the current launcher without creating duplicate application binaries. Older installed versions are retained as before; sessions and captures are preserved. Installer self-test verifies single-executable layout, no legacy build files, shortcut migration and idempotent installation.

## Version 0.8.7

Native lightweight installer; automatic updates move into the existing native app runtime. Existing data paths, sessions and all275 image/icon files are preserved byte-for-byte. Failed version publication preserves the previous active version and shortcuts.

## Version 0.8.9

Recognizes WRC to ACR Finland stages Arvaja and Pihlajakoski by their exact result IDs. Complete locally captured attempts can be reconciled after restarting. Upload remains confirmed by the pilot. The website validates these routes against independently extracted installed-level splines and race sensors.

## Version 0.8.10

Recognizes Hattori Rally Lousã, Portugal (AcrXsPtLousaFullForward). Complete previously unsupported attempts can recover their official result after restart; uploading remains pilot-confirmed.
