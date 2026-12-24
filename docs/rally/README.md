# Rally Weekends

Install [ACR-Splits-Setup.exe](https://github.com/Faviogames/ACR-Splits/releases/latest/download/ACR-Splits-Setup.exe) on Windows. ACR Splits includes the launcher and rally add-on. You need Steam, Assetto Corsa Rally build 26756580 and the listed Contour stages. No separate Quick Drive download is needed.

## Driver workflow in 0.8.22

1. Splits opens on **Rallies**. Browse open and upcoming events before sign-in. Select your driver name to change automatic timing or sign out. For a private rally, use the invitation link and the same Discord account on your PC.
2. Choose an eligible car, review the stage list and rules, and **Join rally** or **Request entry**. Wait for approval if required. While approval is pending, **Refresh** checks immediately. The calendar also checks periodically while idle. Change cars before the start and prepare again.
3. **Prepare rally** checks the route, car and add-on. This happens automatically after instant entry. Close ACR for setup. Review the proposed files before approving the included unsigned UE4SS runtime, which loads with ACR. Compatible installations are reused. Setup refuses to overwrite unrecognized files. Install missing Contour stages separately and choose **Check again**.
4. Review the verified car, stage clocks, conditions and local deadline. Open Steam and close ACR. If timing is off, choose **Enable timing**. Select **Launch game**. Preparation and cancelling the dialog do not reserve a start.
5. Confirm **Use my start** when ready. This can consume the only attempt even if launch fails. Choose **Next Stage** inside the game. Restarting or retiring ends the attempt.
6. Leave Splits running. Pending times stay on this PC and retry in order. **Retry submission** reuses the saved time. Submit before closing.
7. Compare registered drivers on **Leaderboard** in the calendar or in the rally. It opens automatically once all stage receipts arrive. Totals include penalties. The gap is relative to first place. Results are provisional and refresh every 30 seconds while visible. ACR may show an AI opponent in its own results.

[Choose a car](../screenshots/entry.png) · [Ready to launch](../screenshots/start.png) · [Results](../screenshots/leaderboard.png)

## Read a long leaderboard

The first view centers your result when available. The counter shows the visible range and field size. Scroll inside the table to see the whole field without changing pages. With the table focused, use Page Up, Page Down, Home or End. The header and personal time stay visible. Select your time to return to your row.

Select a driver or focus their name and press Enter to toggle stage totals and any included penalties. Select **My stages** below the table for your own itinerary and individual times. Refresh keeps the first visible driver in place when possible.

## Desktop UI checks

Run `node integration/check-rallies.cjs` with Playwright and Edge. The test uses local UI files, fictional profiles and simulated race states. Set `SCREENSHOTS` to an existing directory for English and Spanish examples. No live login or game launch is needed. Run `node integration/check-density.cjs` to exercise 12, 24, 50 and 100 drivers at five window sizes, scrolling, stage details and rank changes. Run this second test last when regenerating the screenshots.

The local bridge sends version 3 list and detail reads to the existing rally service. Registration uses the signed-in account with an explicit car and acceptance. The server controls availability and eligibility. Only the separate confirmed launch can reserve an attempt. The internal executable name stays compatible with older updaters and shortcuts. New shortcuts and window titles use ACR Splits.

## Building the launcher

Run `records/build_desktop.ps1` with Git, Windows PowerShell 5.1, the .NET Framework 4 compiler and the standard desktop build prerequisites. The build reads [the pinned Quick Drive source](https://github.com/generaljudas/acr-quick-drive/tree/dab0881c7f3fc01f198aa048985deef91b5d1a81) and checks the UE4SS archive against its SHA-256. For an offline build, point `ACR_RALLY_SOURCE` at a Git checkout containing that commit and `ACR_RALLY_RUNTIME` at the original archive. Neither variable is used by the installed client. The release includes the upstream MIT license and credits. Only the existing [developer rehearsal](../rally-practice.md) uses the separate Quick Drive UI.

Run `./records/rally/test_host.ps1 -Bundle records/dist/payload/rally` in PowerShell 7. The fixture uses a temporary game tree, simulated Steam and a simulated service park. It never launches the game.

Checks compare local catalog identifiers, the ACR build, names and resolved conditions. They cannot prove package integrity. The app never downloads or runs a file from an invitation. The service receives the registered selection, result identifiers, stage times, penalties and any retirement. Scoring remains provisional.

## Local test setup

Use the Windows build instructions and a separate rehearsal profile. Run one capture client at a time. Start the companion local web preview, then run the following commands from the repository root. Use a fresh database for each scoring test.

```powershell
python -B -m unittest discover -s records -t . -p "test_*.py"
node records/test_language.cjs
python -B integration/gold_hill_check.py $QuickDrive
python -B integration/preview_driver.py $QuickDrive --driver 0 --open
```

Here `$QuickDrive` is the absolute path to Quick Drive.exe. The simulation runs Quick Drive Preview with a mocked launch and synthetic timing data. The interactive preview can launch the real game after explicit confirmation. The local profile is separate from normal accounts. Driver 0 is Host, 1 is Driver and 2 is Steward. Port 4318 is the default. Set `SPLITS_PREVIEW_PORT` on both sides for a separate local rehearsal.

With Playwright available and a fresh approved Host entry, run `node integration/check-preparation.cjs`. Optionally set `BROWSER_CHANNEL=msedge` and `SCREENSHOTS` to an existing output directory. The browser test stops at confirmation. Never include profile files, session URLs, saves or telemetry in a review.

The 0.8.18 offline run used the packaged recorder with a local test account and a local scoring service. Gold Hill Small finished in 7.842 s + 5 s and 6.909 s + 5 s for **24.751 s**. Two distinct receipts matched the game and local standings. A subsequent launch was locked. ACR's native results include one computer opponent. Only registered drivers with verified finishes appear in the Splits results. Production sign-in and scoring still require verification on the live service.
