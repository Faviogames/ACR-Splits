param(
  [Parameter(Mandatory=$true)][string]$Installer,
  [Parameter(Mandatory=$true)][string]$Payload,
  [Parameter(Mandatory=$true)][string]$TestRoot,
  [string]$Version = '0.8.20'
)
$ErrorActionPreference = 'Stop'
$installerPath = (Resolve-Path -LiteralPath $Installer).Path
$payloadPath = (Resolve-Path -LiteralPath $Payload).Path
if (Test-Path -LiteralPath $TestRoot) { throw 'Test root must be new; existing files are protected' }
New-Item -ItemType Directory -Path $TestRoot | Out-Null
$testPath = (Resolve-Path -LiteralPath $TestRoot).Path
$checks = [Collections.Generic.List[string]]::new()
function Assert-True($Condition,[string]$Message) { if(-not $Condition) {throw $Message} }
function Install-Case([string]$Folder,[bool]$Success=$true,[string[]]$Extra=@()) {
  $args = @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/NOCLOSEAPPLICATIONS','/NOICONS','/TESTINSTALL=1',('/DIR="'+$Folder+'"'),('/LOG="'+$Folder+'.log"')) + $Extra
  $process = Start-Process -FilePath $installerPath -ArgumentList $args -WindowStyle Hidden -PassThru
  if(-not $process.WaitForExit(45000)) { $process.Kill($true);throw 'Owned installer test timed out' }
  if($Success) { Assert-True ($process.ExitCode -eq 0) "Install failed: $($process.ExitCode), $Folder.log" }
  else { Assert-True ($process.ExitCode -ne 0) 'Unsafe installation was not rejected' }
}
function Data-Fixture([string]$Folder) {
  New-Item -ItemType Directory -Force -Path "$Folder\data\captures" | Out-Null
  '{"language":"es","auto_capture":false}' | Set-Content -LiteralPath "$Folder\data\settings.json" -Encoding utf8
  'private-session-fixture' | Set-Content -LiteralPath "$Folder\data\session-sentinel.bin"
  'private-capture-fixture' | Set-Content -LiteralPath "$Folder\data\captures\keep.txt"
  'unknown-root-file' | Set-Content -LiteralPath "$Folder\keep-user-file.txt"
  New-Item -ItemType Directory -Force -Path "$Folder\test-shortcuts" | Out-Null
  $shell=New-Object -ComObject WScript.Shell
  foreach($name in 'ACR LAPS ONLINE.lnk','ACR MOD RECORDS.lnk') {
    $link=$shell.CreateShortcut("$Folder\test-shortcuts\$name");$link.TargetPath="$Folder\previous.exe";$link.Save()
  }
}
function Data-Hashes([string]$Folder) {
  $result=@{}
  Get-ChildItem -LiteralPath "$Folder\data" -File -Recurse | ForEach-Object { $result[$_.FullName.Substring($Folder.Length)]=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash }
  return $result
}
function Assert-Data([string]$Folder,$Before) {
  foreach($name in $Before.Keys) { Assert-True ((Get-FileHash -LiteralPath ($Folder+$name) -Algorithm SHA256).Hash -eq $Before[$name]) "User data changed: $name" }
  Assert-True ((Get-Content -LiteralPath "$Folder\keep-user-file.txt" -Raw).Trim() -eq 'unknown-root-file') 'Unknown user file changed'
}
try {
  $fresh=Join-Path $testPath 'fresh';Data-Fixture $fresh;$before=Data-Hashes $fresh
  Install-Case $fresh
  $app=Join-Path $fresh "versions\$Version"
  Assert-True ((Get-Content -LiteralPath "$fresh\current.txt" -Raw).Trim() -eq $Version) 'Version marker missing'
  Assert-True (@(Get-ChildItem -LiteralPath $app -File -Filter '*.exe').Count -eq 1) 'Duplicate app executable'
  $images=0
  Get-ChildItem -LiteralPath "$payloadPath\records\ui" -File -Recurse | Where-Object {$_.Extension -in '.png','.jpg','.jpeg','.svg','.ico','.webp'} | ForEach-Object {
    $relative=$_.FullName.Substring($payloadPath.Length+1)
    Assert-True ((Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash -eq (Get-FileHash -LiteralPath "$app\$relative" -Algorithm SHA256).Hash) "Artwork changed: $relative"
    $images++
  }
  Assert-Data $fresh $before;$checks.Add("fresh install, one app executable, $images artwork files byte-identical")
  $shell=New-Object -ComObject WScript.Shell
  foreach($name in 'ACR LAPS ONLINE.lnk','ACR Splits.lnk','ACR MOD RECORDS.lnk') {
    Assert-True ($shell.CreateShortcut("$fresh\test-shortcuts\$name").TargetPath -eq "$app\ACR LAPS ONLINE.exe") 'Shortcut migration failed'
  }
  $checks.Add('canonical and both legacy shortcuts point to the new app')
  Install-Case $fresh;Assert-Data $fresh $before;$checks.Add('idempotent reinstall preserves settings/session/captures')
  $upgrade=Join-Path $testPath 'upgrade';Data-Fixture $upgrade;$before=Data-Hashes $upgrade
  $upgradeBefore=$before
  New-Item -ItemType Directory -Path "$upgrade\versions\0.8.6" | Out-Null
  'previous-app' | Set-Content "$upgrade\versions\0.8.6\ACR LAPS ONLINE.exe"
  '0.8.6' | Set-Content "$upgrade\current.txt"
  Install-Case $upgrade $true @('--replace','2147483000')
  Assert-Data $upgrade $before
  Assert-True ((Get-Content "$upgrade\versions\0.8.6\ACR LAPS ONLINE.exe" -Raw).Trim() -eq 'previous-app') 'Previous app lost'
  $checks.Add('upgrade preserves previous version and data; legacy --replace handoff accepted')
  $failure=Join-Path $testPath 'failed-update';Data-Fixture $failure;$before=Data-Hashes $failure
  New-Item -ItemType Directory -Path "$failure\versions\0.8.6" | Out-Null
  'previous-app' | Set-Content "$failure\versions\0.8.6\ACR LAPS ONLINE.exe"
  '0.8.6' | Set-Content "$failure\current.txt"
  $locked=[IO.File]::Open("$failure\current.txt",[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
  try { Install-Case $failure $false } finally {$locked.Dispose()}
  Assert-Data $failure $before
  Assert-True ((Get-Content "$failure\current.txt" -Raw).Trim() -eq '0.8.6') 'Failed update replaced active version'
  Assert-True (Test-Path "$failure\versions\0.8.6\ACR LAPS ONLINE.exe") 'Failed update removed previous app'
  Assert-True ($shell.CreateShortcut("$failure\test-shortcuts\ACR LAPS ONLINE.lnk").TargetPath -eq "$failure\previous.exe") 'Failed update changed shortcuts'
  Assert-True (-not (Test-Path "$failure\test-shortcuts\ACR Splits.lnk")) 'Failed update published a new shortcut'
  $checks.Add('failed version publication leaves previous version/data usable')
  $newer=Join-Path $testPath 'newer';Data-Fixture $newer;$before=Data-Hashes $newer
  '9.9.9' | Set-Content "$newer\current.txt"
  Install-Case $newer $false
  Assert-Data $newer $before
  Assert-True ((Get-Content "$newer\current.txt" -Raw).Trim() -eq '9.9.9') 'Downgrade changed current version'
  Assert-True (-not (Test-Path "$newer\versions\$Version")) 'Downgrade wrote app files'
  $checks.Add('downgrade rejected before changing files')
  $blocked=Join-Path $testPath 'blocked';Data-Fixture $blocked;$before=Data-Hashes $blocked
  $mutex=[Threading.Mutex]::new($true,'Local\ACR_MOD_RECORDS_DESKTOP')
  try { Install-Case $blocked $false } finally {$mutex.ReleaseMutex();$mutex.Dispose()}
  Assert-Data $blocked $before
  Assert-True (-not (Test-Path "$blocked\versions\$Version")) 'Installer changed app files while app was running'
  $checks.Add('running app blocks installation; no forced close')
  # Launch only our installed fixture, with capture disabled and remote checks forced offline.
  $start=[Diagnostics.ProcessStartInfo]::new("$upgrade\versions\$Version\ACR LAPS ONLINE.exe")
  $start.UseShellExecute=$false;$start.WorkingDirectory="$upgrade\versions\$Version"
  $start.Environment.Remove('ACR_RECORDS_DATA') | Out-Null
  $start.Environment['HTTPS_PROXY']='http://127.0.0.1:1'
  $start.WindowStyle=[Diagnostics.ProcessWindowStyle]::Normal
  $native=[Diagnostics.Process]::Start($start)
  try {
    $ready=$false
    for($attempt=0;$attempt -lt 120;$attempt++) {
      if($native.HasExited){throw 'Installed native app exited during startup'}
      if(Test-Path "$upgrade\data\runtime.json") {
        try {
          $runtime=Get-Content "$upgrade\data\runtime.json" -Raw | ConvertFrom-Json
          $state=Invoke-RestMethod -Uri ($runtime.origin+'/api/state') -Headers @{'X-App-Token'=$runtime.token}
          if($state.installed_rallies -and $state.practice -and $state.version -eq $Version -and $state.language -eq 'es' -and -not $state.auto_capture){$ready=$true;break}
        }catch{}
      }
      Start-Sleep -Milliseconds 250
    }
    Assert-True $ready 'Installed app did not reuse its existing data profile'
    # The HTTP engine is ready before WebView's first-run initialization completes.
    Start-Sleep -Seconds 10
    $closeRequested=$false
    for($attempt=0;$attempt -lt 60;$attempt++) {
      $native.Refresh()
      if($native.MainWindowHandle -ne 0){$closeRequested=$native.CloseMainWindow();break}
      Start-Sleep -Milliseconds 250
    }
    Assert-True $closeRequested 'Native test window was not ready to receive close'
    Assert-True ($native.WaitForExit(15000)) 'Test app failed to close gracefully'
  } finally { if(-not $native.HasExited){$native.Kill($true)};$native.Dispose() }
  Assert-Data $upgrade $upgradeBefore
  $checks.Add('installed native app starts offline using existing language/session/capture profile and closes cleanly')
  $process=Start-Process -FilePath "$fresh\unins000.exe" -ArgumentList @('/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/TESTINSTALL=1') -WindowStyle Hidden -PassThru
  if(-not $process.WaitForExit(45000)){$process.Kill($true);throw 'Owned uninstall test timed out'}
  Assert-True ($process.ExitCode -eq 0) 'Uninstall failed'
  for($attempt=0;$attempt -lt 40;$attempt++) {
    if(-not (Test-Path "$fresh\versions\$Version\ACR LAPS ONLINE.exe") -and -not (Test-Path "$fresh\test-shortcuts\ACR Splits.lnk")){break}
    Start-Sleep -Milliseconds 250
  }
  Assert-True (Test-Path "$fresh\data\captures\keep.txt") 'Uninstall removed captures'
  Assert-True (Test-Path "$fresh\data\session-sentinel.bin") 'Uninstall removed session'
  Assert-True (Test-Path "$fresh\keep-user-file.txt") 'Uninstall removed unknown user file'
  Assert-True (-not (Test-Path "$fresh\versions\$Version\ACR LAPS ONLINE.exe")) 'Uninstall left current app'
  Assert-True (-not (Test-Path "$fresh\test-shortcuts\ACR Splits.lnk")) 'Uninstall left the app shortcut'
  $checks.Add('uninstall preserves user data and unknown files')
  @{result='PASS';version=$Version;checks=$checks;installer_bytes=(Get-Item $installerPath).Length} | ConvertTo-Json -Depth 5 | Set-Content "$testPath\report.json" -Encoding utf8
  $checks | ForEach-Object {Write-Output "PASS: $_"}
} catch {
  @{result='FAIL';error=$_.Exception.Message;checks=$checks} | ConvertTo-Json -Depth 5 | Set-Content "$testPath\report.json" -Encoding utf8
  throw
}
