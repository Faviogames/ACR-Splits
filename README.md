# ACR Splits

Find an **Assetto Corsa Rally** event, choose a car and launch from one Windows app. After the last stage, compare your time with the other drivers. The launcher and rally add-on are included.

[Windows releases](https://github.com/Faviogames/ACR-Splits/releases/latest) · [Online rallies](https://acrsplits.online/#/weekends) · [Brand kit](docs/brand/README.md)

![Rally calendar showing open and upcoming events](docs/screenshots/calendar.png)

## Enter a rally

These screens show the 0.8.21 source build with fictional drivers. Check the latest release for the published version.

1. Browse **Rallies** before signing in. Check the local deadline, stages and capacity. For a private rally, open the invitation first.
2. Select **Choose car**. Sign in with Discord, review the rules and select **Join rally** or **Request entry**. If approval is required, wait for the organizer. Use **Change car** before starting.
3. After approval, **Prepare rally** checks the car, stages and add-on. Close ACR before installing missing content. Once the route is ready, review the itinerary, open Steam and choose **Launch game**. No separate Quick Drive installation is required.
4. **Use my start** spends your only attempt, even if the game fails to launch. Choose **Next Stage** inside ACR. Keep Splits open through the final result.
5. The **Leaderboard** opens after the server accepts all times. Reopen it from the calendar during the rally. A pending upload can be retried without another drive.

Scroll through the full field using the wheel, trackpad or keyboard. Select your yellow time above the list to jump back to your position. Select a driver for their stage times and penalties.

![Provisional leaderboard highlighting your total and gap](docs/screenshots/leaderboard.png)

[Installation and timing details](docs/rally/README.md) · [Calendario en español](docs/screenshots/calendario.png) · [Clasificación](docs/screenshots/clasificacion.png)

## Record a separate practice run

1. **Install the app.** Run `ACR-Splits-Setup.exe` as your normal Windows user. The installer is unsigned, so Windows may show an unknown publisher warning. Download it from this repository's [Releases](https://github.com/Faviogames/ACR-Splits/releases/latest) page.
2. **Open ACR Splits before the start.** Leave **Automatic capture** on. Use the **EN / ES** selector to change language. You can record locally without signing in.
3. **Drive a supported stage.** Install the stage separately and load it in Assetto Corsa Rally. The app starts recording when the stage clock begins to advance.
4. **Leave the game's results screen.** This lets the game save its official result. In **Session**, check the stage, car, driving time and penalty. The displayed total already includes the penalty.
5. **Choose whether to share it.** Sign in with Discord, choose your permanent pilot name, then select **Publish result** and confirm with **Upload run**. You can also keep the run on your PC.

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

For a **scheduled practice** in the standard app, open **Stages and times**. Load the specified stage and car in ACR, leave the game clock at zero and keep automatic capture on. Select **Start · 1 attempt** within 30 seconds of the scheduled start, then drive. Select **Submit to rally** before the deadline. The standings include game penalties.

A detected restart consumes the attempt and marks the stage DNF. Returning to the lobby does not grant another start. Restart detection depends on telemetry and still needs an in-game trial. The separate Rally Weekend rehearsal uses its own reservation and scoring rules.

## Troubleshooting

| Problem | What to check |
| --- | --- |
| The app is waiting for the game | Load a stage, check that automatic capture is enabled and keep the app open before starting. |
| The clock stopped but the result is missing | Leave the game's results screen and give the save time to update. Check that the exact stage and direction are supported. |
| The app missed the start | A partial capture cannot be submitted. For a normal practice run, start again with the app already open. |
| An update failed | Launch the app from the Start menu. If the update cannot be verified, the installed app starts. Check `%LOCALAPPDATA%\ACRSplits\update.log`. |

## Privacy and updates

The installed app checks GitHub for updates at startup and verifies the installer against GitHub's SHA-256 digest. Settings, the encrypted Discord session and local captures stay in `%LOCALAPPDATA%\ACRSplits\data`.

When you confirm an upload, your pilot name, stage, car and times can appear publicly. The server keeps a compact telemetry trace private to check the route. These checks assess plausibility and cannot guarantee that a run was cheat-free.

## Contributing

- [Rally Weekends · built-in launch, preparation and timing](docs/rally/README.md)
- [ACR Splits rally practice · native Rally Weekend, continuous stages and website status](docs/rally-practice.md)
- [Ensayo de campeonatos · propuesta para el servidor y la clasificación](integration/README.md)
- [Build and test the Windows client](docs/build.md)
- [ACR Splits brand guidelines and visual identity](docs/brand/README.md)
- [Christmas Rally coordination and test plan](CHRISTMAS-RALLY.md)

This repository contains the Windows client and stage catalogue. Keep game saves, telemetry, account sessions and private server files out of commits. ACR Splits is an independent community project.
