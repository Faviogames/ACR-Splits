# ACR Splits

Find an **Assetto Corsa Rally** event, choose a car and launch from one Windows app. After the last stage, compare your time with the other drivers. The launcher and rally add-on are included.

[Windows releases](https://github.com/Faviogames/ACR-Splits/releases/latest) · [Online rallies](https://acrsplits.online/#/weekends) · [Brand kit](docs/brand/README.md)

![Rally calendar showing open and upcoming events](docs/screenshots/calendar.png)

## Enter a rally

These screens show the 0.8.22 source build with fictional drivers. Check the latest release for the published version.

1. Splits opens directly on **Rallies**. Browse before signing in. Check the local deadline, stages and capacity. For a private rally, open the invitation first.
2. Select **Choose car**. Sign in with Discord, review the rules and select **Join rally** or **Request entry**. If approval is required, wait for the organizer. Use **Change car** before starting.
3. After approval, **Prepare rally** checks the car, stages and add-on. Close ACR before installing missing content. Once the route is ready, review the itinerary, open Steam, close ACR and choose **Launch game**. No separate Quick Drive installation is required.
4. **Use my start** spends your only attempt, even if the game fails to launch. Choose **Next Stage** inside ACR. Keep Splits open through the final result.
5. The **Leaderboard** opens after the server accepts all times. Reopen it from the calendar during the rally. A pending upload can be retried without another drive.

Scroll through the full field using the wheel, trackpad or keyboard. Select your yellow time above the list to jump back to your position. Select a driver for their stage times and penalties.

![Provisional leaderboard highlighting your total and gap](docs/screenshots/leaderboard.png)

[Installation and timing details](docs/rally/README.md) · [Calendario en español](docs/screenshots/calendario.png) · [Clasificación](docs/screenshots/clasificacion.png)

## Installation and troubleshooting

Run `ACR-Splits-Setup.exe` as your normal Windows user. The installer is unsigned, so Windows may show an unknown publisher warning. Windows needs [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Python and the launcher are included.

| Problem | What to check |
| --- | --- |
| My entry is awaiting approval | The organizer needs to approve it. The list updates automatically. Select **Refresh** to check immediately. |
| A stage is missing | Close ACR, install the listed Contour stage and select **Check again**. |
| Timing is off | Select **Enable timing** on the rally screen. This does not use your start. |
| A submitted time is missing | Leave the in-game results screen so ACR can save. Keep Splits open and use **Retry submission** for a pending time before closing. |
| An update failed | Launch the app from the Start menu. If the update cannot be verified, the installed app starts. Check `%LOCALAPPDATA%\ACRSplits\update.log`. |

## Privacy and updates

The installed app checks GitHub for updates at startup and verifies the installer against GitHub's SHA-256 digest. Settings, the encrypted Discord session and local captures stay in `%LOCALAPPDATA%\ACRSplits\data`.

Select your driver name to change automatic timing or sign out of Discord. Timing reads game telemetry and the game save. When the history reaches 20 saved runs, the app keeps the latest 10 and removes the older runs and their telemetry from this PC. This check runs at startup and after a new result is saved. Results already uploaded stay online.

When you confirm an upload, your pilot name, stage, car and times can appear publicly. The server keeps a compact telemetry trace private to check the route. These checks assess plausibility and cannot guarantee that a run was cheat-free.

## Contributing

- [Legacy recorder and scheduled practice](docs/recorder.md)
- [Rally Weekends · built-in launch, preparation and timing](docs/rally/README.md)
- [ACR Splits rally practice · native Rally Weekend, continuous stages and website status](docs/rally-practice.md)
- [Ensayo de campeonatos · propuesta para el servidor y la clasificación](integration/README.md)
- [Build and test the Windows client](docs/build.md)
- [ACR Splits brand guidelines and visual identity](docs/brand/README.md)
- [Christmas Rally coordination and test plan](CHRISTMAS-RALLY.md)

This repository contains the Windows client and stage catalogue. Keep game saves, telemetry, account sessions and private server files out of commits. ACR Splits is an independent community project.
