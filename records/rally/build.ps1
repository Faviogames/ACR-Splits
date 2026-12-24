# Build a headless Windows host from a pinned, public MIT source revision.
param([Parameter(Mandatory)][string]$Destination,
      [string]$Source = $env:ACR_RALLY_SOURCE, [string]$Runtime = $env:ACR_RALLY_RUNTIME)
$ErrorActionPreference = 'Stop'
$commit = 'dab0881c7f3fc01f198aa048985deef91b5d1a81'
$archive = 'UE4SS_v3.0.1-1208-g6f8dc3cc.zip'
$work = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ('splits-build-' + [guid]::NewGuid().ToString('N')))
try {
    if (!$Source) {
        $Source = Join-Path $work.FullName 'source'
        git init -q $Source
        if ($LASTEXITCODE) { throw 'Cannot create source cache' }
        git -C $Source fetch -q --depth=1 https://github.com/generaljudas/acr-quick-drive.git $commit
        if ($LASTEXITCODE) { throw 'Cannot retrieve pinned rally sources' }
    }
    $modules = 'Install','Game','Catalog','Session','Workshop','Liveries'
    $inputs = @($modules | ForEach-Object { "app/$_.ps1" }) + @('app/StageDiscovery.cs','app/StockStageLengths.json',
        'mod/CreatorRallySession/Scripts/main.lua','LICENSE','THIRD-PARTY.md')
    $zip = Join-Path $work.FullName 'sources.zip'
    git --no-replace-objects -C $Source archive --format=zip "--output=$zip" $commit -- @inputs
    if ($LASTEXITCODE) { throw 'Cannot export the pinned commit' }
    $src = Join-Path $work.FullName 'src'
    Expand-Archive -LiteralPath $zip -DestinationPath $src
    if (!$Runtime) {
        $Runtime = Join-Path $work.FullName $archive
        Invoke-WebRequest -UseBasicParsing -OutFile $Runtime -Uri "https://raw.githubusercontent.com/khanhonthetrack/acr-daily/cfa6db9e019b0c53eaeebdd3033001b78ccb6d9e/mod/ue4ss/$archive"
    }
    if ((Get-FileHash -LiteralPath $Runtime).Hash -ne '899b6dbe84539c0b19d5ef08eb3a6e99e2195ebc0706baf24fe5799e3a6888f8') {
        throw 'Unexpected UE4SS runtime'
    }
    New-Item -ItemType Directory -Path $Destination | Out-Null
    $app = New-Item -ItemType Directory -Path (Join-Path $Destination 'app')
    Copy-Item "$src/app/StockStageLengths.json" $app.FullName
    Copy-Item "$src/mod" $Destination -Recurse
    Copy-Item "$src/LICENSE","$src/THIRD-PARTY.md" $Destination
    Copy-Item -LiteralPath $Runtime -Destination (Join-Path $Destination $archive)
    $compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
    $automation = Join-Path $env:WINDIR 'Microsoft.NET/assembly/GAC_MSIL/System.Management.Automation/v4.0_3.0.0.0__31bf3856ad364e35/System.Management.Automation.dll'
    $resources = @($modules | ForEach-Object { "/resource:$src/app/$_.ps1,$_.ps1" })
    & $compiler /nologo /target:exe /platform:x64 /optimize+ "/out:$Destination/RallyHost.exe" "/r:$automation" @resources "/resource:$PSScriptRoot/Rally.ps1,Rally.ps1" "$src\app\StageDiscovery.cs" "$PSScriptRoot\RallyHost.cs"
    if ($LASTEXITCODE) { throw 'Rally host compilation failed' }
} finally {
    Remove-Item -LiteralPath $work.FullName -Recurse -Force
}
