# Legacy recorder and scheduled practice

These instructions apply to the recorder interface used in development and older builds. The installed client opens directly on [Rallies](../README.md#enter-a-rally). Its built-in launcher uses different start and scoring rules.

## Record a separate practice run

1. **Open ACR Splits before the start.** Leave **Automatic capture** on. Use the **EN / ES** selector to change language. You can record locally without signing in.
2. **Drive a supported stage.** Install the stage separately and load it in Assetto Corsa Rally. The app starts recording when the stage clock begins to advance.
3. **Leave the game's results screen.** This lets the game save its official result. In **Session**, check the stage, car, driving time and penalty. The displayed total already includes the penalty.
4. **Choose whether to share it.** Sign in with Discord, choose your permanent pilot name, then select **Publish result** and confirm with **Upload run**. You can also keep the run on your PC.

Recording reads telemetry and the game save. Scored rallies also use the bundled launcher and add-on. You need [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) on Windows. The installer includes the Python runtime. You can use the app independently of Stage Exporter.

## Find a saved run

Open **My times**, search by stage or car, and select a row to see its details in **Session**.

| Status | What it means |
| --- | --- |
| Local | The result is on this PC. Select it to review or upload it. |
| Pending | The server received the run and it needs further checks. |
| Published | The server accepted the result. The leaderboard shows the best eligible time for each driver and car. |
| Rejected | The result did not qualify for publication. |

**Save the runs you care about.** When the history reaches 20 saved runs, the app keeps the latest 10 and removes the older runs and their telemetry from this PC. This check runs at startup and after a new result is saved. Results already uploaded stay online.

## Scheduled championship practice

1. Open the organizer's invitation link. Sign in with Discord, choose an allowed car, read the rules and request a seat.
2. Once approved, open **Championships** in the app with the same Discord account. Select **Refresh** if the event is missing.
3. Select **Enter lobby**, then **Ready**. Keep the lobby open so the other drivers can see your status. If you disconnect, check your status when you return.

The countdown shows the scheduled event start. You still need to load the stage and start the game yourself. Only authorized organizers can create events.

For a **scheduled practice** in the legacy client, open **Stages and times**. Load the specified stage and car in ACR, leave the game clock at zero and keep automatic capture on. Select **Start · 1 attempt** within 30 seconds of the scheduled start, then drive. Select **Submit to rally** before the deadline. The standings include game penalties.

A detected restart consumes the attempt and marks the stage DNF. Returning to the lobby does not grant another start. Restart detection depends on telemetry and still needs an in-game trial. The separate Rally Weekend rehearsal uses its own reservation and scoring rules.
