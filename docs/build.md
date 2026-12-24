# Build and test the Windows client

Use Windows x64, the .NET 10 SDK, PowerShell and the [Inno Setup 7 compiler](https://jrsoftware.org/inno-setup/downloads). Place the official Python 3.14.0 embeddable Windows x64 archive at `records/build-tools/python-3.14.0-embed-amd64.zip`.

From the repository root, set `INNO_SETUP_ISCC` to the path of `ISCC.exe` and run the following commands. Use a fresh directory for each installer test.

```powershell
./records/build_desktop.ps1 -InnoCompiler $env:INNO_SETUP_ISCC
dotnet run --project records/desktop-tests/UpdaterTests.csproj -c Release
$testRoot = Join-Path $env:TEMP ([guid]::NewGuid().ToString())
./records/test_light_installer.ps1 -Installer './records/dist/ACR-Splits-Setup.exe' -Payload './records/dist/payload' -TestRoot $testRoot
```

Close the desktop client before running the installer checks. Test mode keeps shortcuts in the test directory and skips Windows registration. The checks cover fresh installation, upgrades, shortcuts, failed updates, downgrade protection, offline startup, data retention and uninstall.

## Release checklist

- Keep the client build number consistent in `app.py`, `build_desktop.ps1`, `desktop/ACRModRecords.csproj`, `ui/recorder.html`, `ui/i18n.js` and `test_light_installer.ps1` under `records/`.
- Run the client, language, authentication and installer checks. Use synthetic data for uploads.
- Publish `records/dist/ACR-Splits-Setup.exe` and `records/dist/SHA256SUMS.txt` under a new stable GitHub tag. Keep the asset names unchanged and verify the SHA-256 digest on GitHub.
- Put release notes in GitHub Releases. Leave earlier assets intact.
