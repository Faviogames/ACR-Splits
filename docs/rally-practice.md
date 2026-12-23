# ACR Splits · Local rally practice

This branch adds **Rallies** to a separate development build of the Windows app. It launches real ACR Free Practice sessions via an existing Quick Drive installation. The public Championships lobby remains independent. The organizer and pilot on the same PC can rehearse the full sequence before any event is opened online.

## Drive a rehearsal

1. Close ACR and the regular ACR Splits app. Open the practice build. Leave automatic capture on. Wait for the app to read your ACR profile.
2. In **Rallies**, choose **New rally**. Set a name and one car. Pick the installed Contour route, time preset, weather, starting wetness and snow for each stage. Add or remove rows as needed. Repeating Gold Hill in separate rows is supported for testing.
3. Choose **Create rally**. Quick Drive previews all rows. The saved itinerary shows each resolved clock and stays fixed. To change it, create a separate event.
4. Choose **Join rally**, then **Start stage 1**. Joining does not use a start. After preflight, the app reserves the only attempt before launching Steam. A failed preflight is safe to correct. If launch or service park confirmation fails after reservation, the attempt stays spent.
5. Leave the app open. Wait for service park confirmation, drive once, then leave the results screen so ACR saves the run. Allow time for the save to settle. The local rally view records the official time including penalties and unlocks the next stage. Close ACR before starting it.
6. Reopen the same event under the same pilot to resume. After the last stage the rally shows the total and no more starts. If a result never appears, **Retire** closes that entry permanently. Wait for any delayed save before retiring.

## Build separately

Use Windows x64, the .NET 10 SDK and desktop runtime, and a trusted Python 3.14 Windows x64 embeddable runtime folder. You can use the Python folder inside an installed ACR Splits client. Choose a trusted Quick Drive 0.2.3 executable with the game add-on already set up. No stage downloads or installation are performed.

```powershell
./records/build_practice.ps1 -QuickDrive "PATH_TO/Quick Drive.exe" -PythonRuntime "PATH_TO/python"
```

Open the printed executable. The development folder includes a local path in `practice-launcher.txt`. Keep that folder private. The regular installer does not ship this file. The app stores this build’s profile, captures and SQLite ledger under `%LOCALAPPDATA%\ACRSplits\RallyPractice`. Close the other desktop instance before switching modes.

| Launch option | Access |
| --- | --- |
| No arguments, signed out | Local organizer who can also join and drive. Use this for a solo rehearsal. |
| `--driver` | Participant only. While signed out this shares the same local pilot and attempt history. |
| `--discord` | Requires the existing Discord sign-in and pilot name. The service's organizer flag controls creation. |

Signing in also switches the default build to the Discord identity and its service role. GitHub membership does not grant an event role. For a single attempt across a rehearsal, stay on the same identity. All events and scores are local even with Discord. Anyone who controls the PC can change local configuration or storage. Keep this build out of public competitions.

## Evidence and next steps

- The local API uses the app's existing loopback host, origin and session token checks. The driver sends only the event and stage number. The engine rechecks the frozen selection, then waits for Quick Drive's exact service park proof.
- The first observed capture is bound to the reserved attempt. A unique new Free Practice result must match the stage, car and capture time. The stored official time already includes the penalty. Private rehearsal traces do not enter the public time upload workflow.
- Starting conditions are checked at launch. In-game restarts, changed conditions after arrival, lost telemetry and incomplete saves remain live-test cases. This feature does not disable ACR's pause-menu restart.
- The existing public service exposes registration, organizer status and lobby presence. Shared itineraries, atomic attempt reservations, confirmed result receipts and cross-PC standings need the championship server. The regular personal-best endpoint cannot represent these attempts. No new Supabase writes or production schema changes are made.
- Before public use, verify on two PCs with matching packages. Check a slower second stage, a penalty, disconnection, duplicate submission, final standings and refusal of another attempt.

Run `python -B -m unittest records.test_practice` from the root with a development Python. The fixtures simulate Quick Drive and game data and do not launch Steam or submit times.
