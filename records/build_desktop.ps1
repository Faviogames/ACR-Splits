param([string]$InnoCompiler = $env:INNO_SETUP_ISCC)
$ErrorActionPreference = 'Stop'
$recordsRoot = $PSScriptRoot
$version = '0.8.19'
$dist = Join-Path $recordsRoot 'dist'
$payload = Join-Path $dist ('payload-build-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $dist,$payload -Force | Out-Null
dotnet publish (Join-Path $recordsRoot 'desktop/ACRModRecords.csproj') -c Release -r win-x64 --self-contained true -p:Version=$version -p:PublishSingleFile=true -p:EnableCompressionInSingleFile=true -p:DebugType=None -p:IncludeNativeLibrariesForSelfExtract=true -o $payload
if ($LASTEXITCODE -ne 0) { throw 'Desktop build failed' }
# Publish into a fresh directory: never ship compatibility copies or stale build files.
$applicationFiles = @(Get-ChildItem -LiteralPath $payload -File -Filter '*.exe')
if ($applicationFiles.Count -ne 1 -or $applicationFiles[0].Name -ne 'ACR LAPS ONLINE.exe' -or
    (Get-ChildItem -LiteralPath $payload -File -Filter 'ACR MOD RECORDS.*')) { throw 'Unexpected application payload layout' }
& (Join-Path $recordsRoot 'rally/build.ps1') -Destination (Join-Path $payload 'rally')
$pythonZip = Join-Path $recordsRoot 'build-tools/python-3.14.0-embed-amd64.zip'
if (!(Test-Path $pythonZip)) { throw 'Download official Python 3.14.0 Windows embeddable x64 archive to build-tools first' }
Expand-Archive $pythonZip (Join-Path $payload 'python') -Force
@('python314.zip','.','..','import site') | Set-Content (Join-Path $payload 'python/python314._pth') -Encoding ascii
$modules = Join-Path $payload 'records'
New-Item -ItemType Directory -Path $modules -Force | Out-Null
foreach ($name in @('__init__.py','app.py','capture.py','inspect_save.py','match_result.py','online.py','practice.py','quick_drive.py')) { Copy-Item (Join-Path $recordsRoot $name) $modules -Force }
Copy-Item (Join-Path $recordsRoot 'ui') $modules -Recurse -Force
$catalog = Join-Path $recordsRoot 'stages.json'
if (!(Test-Path $catalog)) { $catalog = Join-Path $recordsRoot 'website/public/data/stages.json' }
Copy-Item $catalog (Join-Path $modules 'stages.json') -Force
if (!$InnoCompiler) {
    $command = Get-Command ISCC.exe -ErrorAction SilentlyContinue
    if ($command) { $InnoCompiler = $command.Source }
}
if (!$InnoCompiler -or !(Test-Path -LiteralPath $InnoCompiler)) { throw 'Install official Inno Setup 7 and pass -InnoCompiler <ISCC.exe>, or set INNO_SETUP_ISCC.' }
& $InnoCompiler '/Qp' "/DAppVersion=$version" "/DPayloadDir=$payload" "/DOutputDir=$dist" (Join-Path $recordsRoot 'installer/ACRSplits.iss')
if ($LASTEXITCODE -ne 0) { throw 'Native installer build failed' }
$installerPath = Join-Path $dist 'ACR-Splits-Setup.exe'
$digest = (Get-FileHash (Join-Path $dist 'ACR-Splits-Setup.exe') -Algorithm SHA256).Hash.ToLowerInvariant()
"$digest  ACR-Splits-Setup.exe" | Set-Content (Join-Path $dist 'SHA256SUMS.txt') -Encoding ascii
# Replace only the generated, fixed payload directory after the build has succeeded.
$currentPayload = Join-Path $dist 'payload'
if ([IO.Path]::GetFullPath($currentPayload) -ne [IO.Path]::GetFullPath((Join-Path $recordsRoot 'dist/payload'))) { throw 'Unsafe payload directory' }
if (Test-Path -LiteralPath $currentPayload) { Remove-Item -LiteralPath $currentPayload -Recurse -Force }
Move-Item -LiteralPath $payload -Destination $currentPayload
Write-Output "Built $version : $digest"


