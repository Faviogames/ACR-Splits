# Separate development build. No installer, updater or writes to ACR.
param(
    [Parameter(Mandatory)][string]$QuickDrive,
    [Parameter(Mandatory)][string]$PythonRuntime,
    [string]$Dotnet = 'dotnet'
)
$ErrorActionPreference = 'Stop'
$exe = Get-Item -LiteralPath $QuickDrive
if ($exe.Name -ine 'Quick Drive.exe') { throw 'Select the installed Quick Drive.exe' }
$python = (Get-Item -LiteralPath $PythonRuntime).FullName
foreach ($name in 'python.exe','python314.zip','python314.dll','_sqlite3.pyd') {
    if (!(Test-Path -LiteralPath (Join-Path $python $name))) { throw "Missing embedded Python file $name" }
}
$target = Join-Path $PSScriptRoot ('dist/practice-' + [guid]::NewGuid().ToString('N').Substring(0,8))
& $Dotnet publish "$PSScriptRoot/desktop/ACRModRecords.csproj" -c Release '-p:AssemblyName=ACR Splits Practice' --self-contained false -o $target
if ($LASTEXITCODE) { throw 'Build failed' }
$modules = New-Item -ItemType Directory -Path "$target/records"
foreach ($name in '__init__.py','app.py','capture.py','inspect_save.py','match_result.py','online.py','practice.py','rally_cli.py','quick_drive.py','stages.json') {
    Copy-Item -LiteralPath "$PSScriptRoot/$name" -Destination $modules.FullName
}
Copy-Item -LiteralPath "$PSScriptRoot/ui" -Destination $modules.FullName -Recurse
$runtime = New-Item -ItemType Directory -Path "$target/python"
Get-ChildItem -LiteralPath $python -File | Where-Object { $_.Extension -in '.dll','.exe','.zip','.pyd','.txt','.cat' } |
    Copy-Item -Destination $runtime.FullName
@('python314.zip','.','..','import site') | Set-Content "$target/python/python314._pth" -Encoding ascii
'@"%~dp0python\python.exe" -B -m records.rally_cli %*' | Set-Content "$target/rally.cmd" -Encoding ascii
[IO.File]::WriteAllText("$target/practice-launcher.txt", $exe.FullName)
& "$target/python/python.exe" -B -c 'from records.app import Engine; import sqlite3'
if ($LASTEXITCODE) { throw 'Rehearsal runtime check failed' }
Write-Output "$target/ACR Splits Practice.exe"
