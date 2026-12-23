# ACR Splits · Local rally practice

This development build adds **Rallies** to ACR Splits. Drivers launch a native Rally Weekend or Free Practice from Splits. Quick Drive and its matching game add-on handle the launch in the background.

## Drive a rehearsal

1. Close ACR and the regular ACR Splits app. Open the practice build. Leave automatic capture on. Wait for the app to read your ACR profile.
2. In **Rallies**, choose **New rally**. Set a name and one car. Pick the installed Contour route, time preset, weather, starting wetness and snow for each stage. Add or remove rows as needed. Repeating Gold Hill in separate rows is supported for testing.
3. Choose **Create rally**. Quick Drive previews all rows. The saved itinerary shows each resolved clock and stays fixed. To change it, create a separate event.
4. Choose **Join rally**. In a signed-out local rehearsal with multiple Contour stages select **Rally Weekend · native trial** and **Start rally**. This sends the complete calendar to ACR. A single stage uses **Start stage 1**. Joining does not spend a start. A failed launch after reservation consumes the attempt.
5. Keep Splits running. In **Rally Weekend** choose **Start Stage** at the first service park. On the results screen choose **Next Stage** to load the following road directly. After the final stage choose **Rally Result** to see the total. Splits captures the result in the background. No return to the main menu is needed for scoring.
6. For **Free Practice · continuous**, select **Service Park** after every finish and wait there. The game briefly loads its menu between sessions. For **Free Practice · manual** close ACR between stages.
7. Free Practice can resume between stages under the same pilot. Keep the app open for the entire native rally. Resuming a saved native event is untested. After a final finish further attempts are locked. **Retire** permanently closes an unfinished entry.

## Build separately

Use Windows x64, the .NET 10 SDK and desktop runtime, and a trusted Python 3.14 Windows x64 embeddable runtime folder. You can use the Python folder inside an installed ACR Splits client. Native mode needs [Quick Drive dab0881](https://github.com/generaljudas/acr-quick-drive/commit/dab0881c7f3fc01f198aa048985deef91b5d1a81) or a compatible build and matching session add-on. Select manual mode on regular 0.2.3. No stage downloads or installation are performed.

```powershell
./records/build_practice.ps1 -QuickDrive "PATH_TO/Quick Drive.exe" -PythonRuntime "PATH_TO/python"
```

Open the printed executable. The development folder includes a local path in `practice-launcher.txt`. Keep that folder private. The regular installer does not ship this file. The app stores this build’s profile, captures and SQLite ledger under `%LOCALAPPDATA%\ACRSplits\RallyPractice`. Close the other desktop instance before switching modes.

| Launch option | Access |
| --- | --- |
| No arguments, signed out | Local organizer who can also join and drive. Use this for a solo rehearsal. |
| `--driver` | Participant only. While signed out this shares the same local pilot and attempt history. |
| `--discord` | Requires the existing Discord sign-in and pilot name. The service's organizer flag controls creation. |

Signing in also switches the default build to the Discord identity and its service role. GitHub membership does not grant an event role. For a single attempt across a rehearsal, stay on the same identity. Local practice results stay on this PC. Publishing explicitly shares only the route. Enter the separate online event to submit new results. Anyone who controls the PC can change local configuration or storage. Keep this build out of public competitions.

## Automate the same rehearsal

Open **ACR Splits Practice.exe** once. Use the bundled `rally.cmd` in the same folder, or run `python -B -m records.rally_cli` from this checkout. Both use the same local API, permissions and attempt ledger as **Rallies**. The desktop follows a newly created, joined or started entry while the rally list is open. An open route editor keeps its draft.

Example from PowerShell in the repository root, with `$client` set to the practice build’s full `rally.cmd` path. The [Gold Hill example](examples/gold-hill.json) repeats the 69 m road listed in ACR as **FENCING/CONES TEST - Dunes (Forward)**. Check that its ID is present locally first.

```powershell
& $client permissions
& $client catalog
& $client live
& $client preview docs/examples/gold-hill.json
```

Preview validates every row and returns the resolved start clocks without creating an event. To save and enter a new local rally, run the following once.

```powershell
$event = (& $client create docs/examples/gold-hill.json | ConvertFrom-Json).event
if (!$event) { throw 'Rally creation failed' }
& $client join $event
& $client status $event
```

For a fresh local entry launch one native Rally Weekend with the full route. This consumes the start after preflight. Run `status` if the client loses contact.

```powershell
& $client weekend $event --confirm
& $client wait $event --timeout 1800
```

The calendar uses 2–12 installed Contour stages on a single Wales day with fixed starting conditions. SS1 has the only service park. A verified DefaultRally finish arms capture for the next stage in the same transaction. No second launch is issued. `park_confirmed` is false for subsequent stages by design. After launch Splits checks the order, stage, car and matching fresh save results. Approved native entries use [Supabase scoring](../integration/README.md).

Alternatively, for a **different fresh entry**, use Free Practice.

```powershell
& $client start $event --stage 1 --continuous
& $client wait $event --timeout 600
```

- `overview` lists event IDs for resuming without creating duplicates. `live` reports capture health and any current game telemetry. The game can be at service park before telemetry is available.
- `status` returns the locked route, attempts, running official `total_ms` and the only eligible `next_stage` or null. Each attempt’s `park_confirmed` records an exact launch match. It stays true even after a later retirement.
- `wait` polls while launching, at service park or driving. Continuous mode also waits through automatic transfers. For manual launches, omit `--continuous`. Check for `joined` and the next number or `complete`. A timeout leaves the entry intact. To permanently abandon an unfinished attempt after closing the game, use `retire $event --stage 1 --confirm` with the appropriate stage number.
- These commands print JSON and return a nonzero exit code on request errors. Keep the local runtime file private. No token, game profile or database path is needed on the command line.
- For unattended testing without Steam, run `python -B -m unittest records.test_practice.PracticeTests.test_agent_rehearsal_over_http`. This starts an isolated local server and tests two stages through the same client using simulated game data.

## Native scoring for approved championships

Sign in with Discord in the practice build. An ACR Splits organizer creates a single-car championship on the website and approves each driver, including themselves if racing. For Gold Hill the championship must use `SkodaFabiaRSRally2` or `Skoda Fabia RS Rally2`. In **Rallies**, select a local route, choose **Publish calendar** and confirm the matching championship. Only the championship owner with the organizer role can attach the calendar. The fixed seven-day window starts at the championship's scheduled start.

Drivers choose **Rallies → Online rallies → Race online → Accept and open rally**. Click **Start rally** once, use **Next Stage** inside ACR and open **Rally Result** after the final stage. Keep Splits running. Each confirmed upload shows a receipt. **Standings** shows provisional totals for approved finishers. The website needs its own [display integration](../integration/README.md). The CLI equivalent uses the existing local session.

```powershell
# Organizer only. Select a local route and the existing website championship.
& $client publish_native $localEvent $championshipUuid --confirm
# Driver, including an approved organizer
& $client native_events
$entry = (& $client enter_native $championshipUuid --confirm | ConvertFrom-Json).event
& $client weekend $entry --confirm
& $client status $entry
& $client sync $entry
& $client standings $entry
```

The launcher reserves the full route before starting Steam and queues saved results in order. Retrying a lost reply reuses the same tickets. New results must arrive before the deadline. Choose **Retry submission** after reconnecting. There is no automatic replay or reset of a spent entry. No past local results are submitted.

## Free Practice championships (separate v1 proposal)

**Check website** or `rally.cmd website` only reads the public readiness endpoint. Until the [server integration](../integration/README.md) is deployed, scoring remains unavailable. Once enabled, use **Championships → Race online** on an approved event. Accept sharing your pilot name, official times and compact route samples. The launcher validates the fixed server itinerary against the installed stages before creating a separate entry. The reservation is made before launch. Only a matching server receipt unlocks another online start. **Retry submission** resends the saved result. **View on website** opens Championships. Select the same event there.

The equivalent CLI is `rally.cmd enter_online CHAMPIONSHIP_UUID --confirm`. Use the returned local event ID for `start`, `status`, `wait` and `sync`. A `pending` result needs a receipt. A failed launch following a successful reservation consumes the only attempt. The server window must remain open for a new finish.

## Native verification on Steam build 26756580

Two separate two-stage Gold Hill rallies completed in the Škoda Fabia RS Rally2. Both used one process, one initial service park and ACR's Next Stage button. The game displayed the intended clock and weather in each cockpit. The first run went from clear 08:05 to light rain 15:45 with 50% wetness. The second reversed those conditions. Both attempts were captured in each rally and the app refused a replay. A loading screen and stage intro still appear. One AI opponent appears in the local game standings.

One total matched exactly. In the second event Splits was 1 ms above ACR's display. The saved elapsed time rounded to milliseconds agrees with telemetry. Single-precision addition followed by truncation reproduces the lower display value in this case. Confirm the scoring convention before comparing close finishes. No adjustments to official times were made. Different roads and longer rallies have simulated coverage only.

## Gold Hill online rehearsal

On 23 December 2026 UTC, one approved organizer also entered as a driver in a private championship. The practice client launched both Gold Hill stages in one native Rally Weekend with the Škoda Fabia RS Rally2. The rehearsal used the launcher API for entry and scoring. The website registration flow and the desktop standings dialog still need a two-PC walkthrough.

| Stage | Starting conditions | Driving time | Penalty | Saved total |
| --- | --- | ---: | ---: | ---: |
| SS1 | 08:05, clear, dry | 4.465 s | 15.000 s | 19.465 s |
| SS2 | 15:45, light rain, 50% wetness | 6.042 s | 5.000 s | 11.042 s |
| Rally | | 10.507 s | 20.000 s | **30.507 s** |

After SS1 the server returned no finishers. After SS2 it returned one provisional finisher in first place. A direct database check found exactly two finishes with distinct receipts. Retrying sync preserved both receipts. The overall time matched ACR's Rally Result. The SS2 screen showed 11.041 s, one millisecond below the saved time. Keep the saved totals for this comparison and agree on rounding before the public event.

Use a fresh championship for the two-PC rehearsal. Check that both drivers see the same order and totals, including a slower second pass, and compare the website once its standings component is connected. The two-driver SQL test uses simulated data.

## Evidence and next steps

- An earlier Free Practice test on one PC reached both service parks in the same ACR process, first with light rain at 15:45 and 50% wetness, then clear at 08:05 and 0%. Both times included penalties. The local ledger and isolated scoring test with a stand-in validator agreed on the total. That test stayed local. The game still offers Restart.

- The local API uses the app's existing loopback host, origin and session token checks. The driver sends only the event and stage number. The engine rechecks the frozen selection, then waits for Quick Drive's exact service park proof.
- The first observed capture is bound to the reserved attempt. A unique new result from the selected game mode must match the stage, car and capture time. The stored official time already includes the penalty. Private rehearsal traces do not enter the public time upload workflow.
- Starting conditions are checked at launch. In-game restarts, changed conditions after arrival, lost telemetry and incomplete saves remain live-test cases. This feature does not disable ACR's pause-menu restart.
- Championship attempts are separate from the personal-best endpoint. The v2 function is deployed. Independent server-side route validation and website rendering are pending.
- Before public use, verify on two PCs with matching packages. Check a slower second stage, a penalty, disconnection, duplicate submission, final standings and refusal of another attempt.

Run `python -B -m unittest records.test_practice` from the root with a development Python. The fixtures simulate Quick Drive and game data and do not launch Steam or submit times.
