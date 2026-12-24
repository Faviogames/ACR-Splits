[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('Catalog','Preview','Weekend','Plan','Apply')][string]$Action,
    [string]$Stage, [string]$Car, [ValidateSet('hotlap')][string]$Mode,
    [string]$TimeOfDay, [string]$Weather, [string]$Wetness, [string]$Snow,
    [string]$Calendar, [ValidatePattern('^[0-9a-f]{16}$')][string]$Approval
)
$ErrorActionPreference = 'Stop'
foreach ($moduleName in 'Install.ps1','Catalog.ps1','Session.ps1') {
    . ([QuickDriveScripts]::Load($moduleName))
}
$install = Get-QuickDriveInstallation
$setup = if (!$install.GameDirectory) { 'game' }
    elseif ($install.Build -cne $script:QuickDriveBuild) { 'build' }
    elseif ($install.CanSetup) { 'install' }
    elseif ($install.CanUpdateAdapter) { 'update' }
    elseif (!$install.Ready -or $install.NeedsSnowAdapter) { 'conflict' }
    else { 'ready' }

if ($Action -in 'Plan','Apply') {
    Assert-QuickDriveGameClosed
    $archive = Join-Path (Split-Path -Parent $PSScriptRoot) 'UE4SS_v3.0.1-1208-g6f8dc3cc.zip'
    if ($setup -eq 'install') {
        $plan = Get-QuickDriveInstallPlan -Archive $archive
        $review = @{kind=$setup; id=$plan.Id; path=$plan.Game.Win64; files=@($plan.Files.Keys)}
    } elseif ($setup -eq 'update') {
        $plan = Get-QdAdapterUpdatePlan
        $review = @{kind=$setup; id=$plan.Id; path=$plan.Target; backup=$plan.Backup}
    } else { throw 'No compatible setup action' }
    if ($Action -eq 'Plan') { return $review }
    if ($Approval -cne $plan.Id) { throw 'Setup changed' }
    if ($setup -eq 'install') { $null = Install-QuickDrive -Archive $archive -Approval $Approval }
    else { $null = Update-QdAdapter -Approval $Approval }
    return @{ready=(Get-QuickDriveInstallation).Ready}
}
if ($Action -eq 'Weekend') {
    if (!$Calendar -or $setup -ne 'ready') { throw 'Rally unavailable' }
    $run = Start-QDLaunch $Stage $Car $Mode $true $TimeOfDay $Weather $Wetness -Snow $Snow -Calendar $Calendar
    try {
        do {
            $state = Get-QDState $run.Bridge $run.Request
            if ($state.state -in 'park','error','expired','cancelled') { return $state }
            Start-Sleep -Milliseconds 400
        } while ($true)
    } finally { Close-QDLaunch $run }
}
if ($setup -in 'game','build') { return @{setup=$setup; build=$install.Build} }
$catalog = Get-QuickDriveCatalog -GameRoot $install.GameDirectory -Build $install.Build -Bridge $install.Bridge
if ($Action -eq 'Preview') {
    $selection = Resolve-QDSelection $catalog $install.Build $Stage $Car $Mode $TimeOfDay $Weather $Wetness -Snow $Snow
    return @{state='preview'; selection=$selection; adapter_ready=($setup -eq 'ready'); native_weekend=($setup -eq 'ready')}
}
foreach ($row in $catalog.Stages) {
    $row | Add-Member -NotePropertyName snow_allowed -NotePropertyValue (Test-QDSnowAllowed $row.World $install.Build)
    $row | Add-Member -NotePropertyName weather -NotePropertyValue @(Get-QDWeatherOptions $row.World $install.Build)
}
return @{setup=$setup; build=$install.Build; stages=$catalog.Stages; cars=$catalog.Cars; adapter_ready=($setup -eq 'ready')}
