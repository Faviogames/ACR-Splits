# Rally Weekends

Install [ACR-Splits-Setup.exe](https://github.com/Faviogames/ACR-Splits/releases/latest/download/ACR-Splits-Setup.exe) on Windows. ACR LAPS ONLINE 0.8.19 includes the launcher and rally add-on. You need Steam, Assetto Corsa Rally build 26756580 and the listed Contour stages. No separate Quick Drive download is needed.

## Driver workflow

1. Open [Rallies](https://acrsplits.online/#/weekends) or a rally link, choose an eligible car and enter. Wait for approval if required.
2. Sign in on the PC with the same account. Open **Rallies**. New approved entries appear automatically. **Online rallies** refreshes the full list.
3. Choose **Prepare rally**. If prompted, close ACR and choose **Set up rally add-on** or **Update rally add-on**. Review the files before approving. The included unsigned UE4SS runtime loads with ACR. A compatible installation is reused. Setup refuses to overwrite unrecognized files. Install missing stages separately and choose **Check again**.
4. Choose **Open rally details**. Review the stage clocks, conditions and deadline. Reopen the online entry if you changed cars. Preparation and cancelling the confirmation do not reserve a start.
5. Start Steam, close ACR, enable capture and confirm **Use my start** when ready. A reservation can consume the sole attempt even if ACR fails to launch. Use **Next Stage** in the game through the finish. Restarting or retiring ends the attempt.
6. Keep the recorder running. Verify each accepted stage before the deadline. A pending time stays on this PC and retries in order. **Retry submission** reuses the saved time. Provisional standings include game penalties and class positions.

ACR generates an AI crew in its own results. Compare registered drivers under **Standings** in ACR LAPS ONLINE.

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
