# Private Rally Weekends

This is a development build for the [rally practice client](../rally-practice.md). It needs the compatible Quick Drive Rally Weekend build, the registered Contour stages and a matching invitation service. Existing local practice and older native calendars remain available.

## Driver workflow

1. Open the private invitation, choose an eligible car and enter. Wait for approval if required.
2. Sign in on the PC with the same account. Open **Rallies**. New approved entries appear automatically. **Online rallies** refreshes the full list.
3. Choose **Prepare rally**. The app checks the Quick Drive add-on, selected car, installed stages and calendar against Quick Drive Preview. Install missing content separately with ACR closed, then choose **Check again**. Ask the organizer for any private test stage.
4. Accept the entry. Review the stage clocks, conditions and deadline. Reopen the online entry if you changed cars. Preparation and cancelling the confirmation do not reserve a start.
5. Start Steam, close ACR, enable capture and confirm **Use my start** when ready. A reservation can consume the sole attempt even if ACR fails to launch. Use **Next Stage** in the game through the finish. Restarting or retiring ends the attempt.
6. Keep the recorder running. Verify each accepted stage before the deadline. A pending time stays on this PC and retries in order. **Retry submission** reuses the saved time. Provisional standings include game penalties and class positions.

[Checks EN](check-en.png) · [Checks ES](check-es.png) · [Ready EN](ready-en.png) · [Ready ES](ready-es.png)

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

The live offline Gold Hill check completed 6.375 s + 5 s and 6.829 s + 5 s for **23.204 s**. Both stages matched the game and local standings. A subsequent launch was locked. Separate archived evidence produced 30.507 s. Real online accounts, server rollout and distribution remain staging work.
