# Run under PowerShell 7. Use the actual embedded scripts, replacing
# Steam, game locations, the test stage and the game's reply in memory only.
param([Parameter(Mandatory)][string]$Bundle)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath $Bundle).Path
$fixture = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ('splits-test-' + [guid]::NewGuid().ToString('N')))
try {
    $fixtureGame = Join-Path $fixture.FullName 'fake game'
    $fixtureBin = Join-Path $fixtureGame 'acr\Binaries\Win64'
    $fixtureProfile = Join-Path $fixture.FullName 'profile'
    New-Item -ItemType Directory -Path $fixtureBin,$fixtureProfile | Out-Null
    $hostAssembly = [Reflection.Assembly]::LoadFrom((Join-Path $root 'RallyHost.exe'))
    $source = [QuickDriveScripts]::Load('Rally.ps1').ToString()
    $marker = '$install = Get-QuickDriveInstallation'
    $mocks = @'
function Get-QuickDriveDataPath { $fixtureProfile }
function Find-QuickDriveGame { [pscustomobject]@{GameDirectory=$fixtureGame; Build='26756580'; Win64=$fixtureBin; Paks=$fixtureGame} }
function Backup-QDProfile { 'test' }
function Assert-QDGameClosed {}
function Assert-QuickDriveGameClosed {}
function Get-QuickDriveCatalog {
    $track = [pscustomobject]@{Id='ContourLidar8c25e502748dFullForward'; World='ContourLidar8c25e502748d'; Name='Gold Hill Small'}
    [pscustomobject]@{Stages=@($track); Cars=(Get-QuickDriveStockChoices).Cars}
}
function Start-QDSteam {
    $bridge = Join-Path $fixtureProfile 'bridge'
    $r = Get-Content (Join-Path $bridge 'last-session.json') -Raw | ConvertFrom-Json
    $wire = Get-Content (Join-Path $bridge 'request.txt') -Raw
    if (!$wire.StartsWith("ACRQ9 $($r.id) ") -or !$wire.TrimEnd().EndsWith(" night $expected")) { throw 'Wrong native calendar' }
    $proof = "Service park confirmed $($r.stage) $($r.car) weekend $($r.world) night 23:00 clear wetness=0% snow=0% calendar=$expected"
    [IO.File]::WriteAllText((Join-Path $bridge 'status.txt'), "ACRS1 $($r.id) park $proof")
}
'@
    if (!$source.Contains($marker)) { throw 'Fixture injection point missing' }
    $tokens=$null; $errors=$null
    $ast = [Management.Automation.Language.Parser]::ParseInput($source.Replace($marker,$mocks+[Environment]::NewLine+$marker),
        (Join-Path $root 'app\Rally.ps1'),[ref]$tokens,[ref]$errors)
    if ($errors) { throw $errors[0] }
    $entry = $ast.GetScriptBlock()
    $plan = & $entry -Action Plan
    if ($plan.kind -ne 'install' -or $plan.path -ne $fixtureBin -or $plan.files.Count -ne 9) { throw 'Bad clean install plan' }
    $blocked=$false
    try { & $entry -Action Apply -Approval 'ffffffffffffffff' } catch { $blocked=$true }
    if (!$blocked -or (Get-ChildItem $fixtureBin)) { throw 'Unexpected write during review' }
    if (!(& $entry -Action Apply -Approval $plan.id).ready) { throw 'Setup failed' }
    if ((& $entry -Action Catalog).setup -ne 'ready') { throw 'Add-on not detected' }
    $ss = 'ContourLidar8c25e502748dFullForward'
    $first = @{Stage=$ss; Car='SkodaFabiaRSRally2'; Mode='hotlap'; TimeOfDay='night'; Weather='clear'; Wetness='0'; Snow='0'}
    if (!(& $entry -Action Preview @first).native_weekend) { throw 'Preview failed' }
    $expected = "$ss" + ':1380:clear:0:0,' + $ss + ':945:lightrain:50:0'
    $calendar = $ss + ':night:clear:0:0,' + $ss + ':evening:lightrain:50:0'
    if ((& $entry -Action Weekend @first -Calendar $calendar).state -ne 'park') { throw 'Launch proof failed' }
    $lua = Join-Path $fixtureBin 'ue4ss\Mods\CreatorRallySession\Scripts\main.lua'
    [IO.File]::AppendAllText($lua,'-- changed')
    if ((& $entry -Action Catalog).setup -ne 'conflict') { throw 'Modified files were trusted' }
    'PASS clean setup, consent, reuse, preview, two-stage Gold Hill wire, simulated service park and conflict'
} finally {
    Remove-Item -LiteralPath $fixture.FullName -Recurse -Force
}
