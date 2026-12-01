# Remove ReelFactory from Windows.
#   powershell -ExecutionPolicy Bypass -File install\windows\uninstall.ps1 [-Purge] [-Yes] [-DryRun]
# Delete: %LOCALAPPDATA%\ReelFactory (app code, launcher, log) + shortcut Desktop/Start Menu; shut down the ReelFactory server that is running from there.
# LUMRELS (except for -Purge): ~/.reelfactory (missing AI input, my voice, sample packs, samples)
# and the video created: jobs/, edits/ in the app folder is moved to ~/.reelfactory/backup-<ngày time>- before it's deleted.
# -Purge: delete all ~/.reelfactory and do not keep the built-in video
# (name contains "reelfactory", not root drive/user folder/system); REELFACTORY_HOME set elsewhere then rejected, deleted automatically.
# There's a step error → code 1 breach
# Not uninstall Node, ffmpeg, Chrome, Git (the machine may be used for something else): uninstall in Settings > Apps if you want.
# This file must be UTF-8 with BOM (Windows PowerShell 5.1 to read the punctuation).
param([switch]$Purge, [switch]$Yes, [switch]$DryRun)

$ErrorActionPreference = 'Stop'
try { $utf8 = New-Object System.Text.UTF8Encoding $false; [Console]::OutputEncoding = $utf8; $OutputEncoding = $utf8 } catch { }

$BaseDir = Join-Path $env:LOCALAPPDATA 'ReelFactory'
$AppDir = Join-Path $BaseDir 'app'
$UserData = $(if ($env:REELFACTORY_HOME) { $env:REELFACTORY_HOME } else { Join-Path $HOME '.reelfactory' })
$links = @((Join-Path ([Environment]::GetFolderPath('Desktop')) 'ReelFactory.lnk'), (Join-Path ([Environment]::GetFolderPath('Programs')) 'ReelFactory.lnk'))

$script:Failed = 0
function Say([string]$kind, [string]$msg) {
  switch ($kind) {
    'ok' { Write-Host ('  ✓ ' + $msg) -ForegroundColor Green }
    'fail' { Write-Host ('  ✗ ' + $msg) -ForegroundColor Red; $script:Failed++ }
    'plan' { Write-Host ('  → ' + $msg) -ForegroundColor Cyan }
    default { Write-Host ('    ' + $msg) }
  }
}

# Data directory allowed to be deleted by -Purge? Return '' if available, or reason for refusal.
function Test-PurgeTarget([string]$dir) {
  try { $full = [System.IO.Path]::GetFullPath($dir).TrimEnd('\', '/') } catch { return 'invalid path' }
  if (-not $full -or $full.Length -le 3) { return 'is the drive root' }
  $protected = @($HOME, $env:USERPROFILE, $env:LOCALAPPDATA, $env:APPDATA, $env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:SystemRoot, $env:ProgramData, $env:PUBLIC,
    [Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('MyDocuments')) | Where-Object { $_ } | ForEach-Object { [System.IO.Path]::GetFullPath($_).TrimEnd('\', '/') }
  foreach ($p in $protected) {
    if ($full -ieq $p) { return "is the system/user directory ($p)" }
    if ($p.StartsWith($full + '\', [System.StringComparison]::OrdinalIgnoreCase)) { return "contains the system/user directory ($p) " }
  }
  if ((Split-Path -Leaf $full) -notmatch 'reelfactory') { return 'the directory name doesn\'t have the word "reelfactory"' }
  return ''
}

Write-Host ''
Write-Host 'Uninstall ReelFactory' -ForegroundColor White
if ($DryRun) { Write-Host '(DryRun: nothing is deleted)' -ForegroundColor Cyan }
Write-Host ("  Will delete: $BaseDir and the ReelFactory shortcut")
$purgeWhy = $(if ($Purge) { Test-PurgeTarget $UserData } else { '' })
if ($Purge -and $purgeWhy) { Say 'fail' "-Purge: Do not delete $UserData because of $purgeWhy. Check the REELFACTORY_HOME variable, manually delete if you're sure. Stop, nothing has been removed."; if ($PSCommandPath) { exit 1 } else { return } }
elseif ($Purge) { Write-Host ("  -Purge: erases all user data and built-in videos") -ForegroundColor Yellow }
else { Write-Host ("  Retain: $UserData (AI code, voice, sample packs) + built in video") }

if (-not $Yes -and -not $DryRun) {
  $a = Read-Host '  Type Y and enter to remove'
  if ($a -notmatch '^\s*[yY]') { Say 'info' 'It\'s been erased, nothing.'; if ($PSCommandPath) { exit 0 } else { return } }
}

# 1. disable ReelFactory server by enabled launcher (PID recorded at server.pid), only when the correct node is running server/server.mjs
$procs = @()
$pidFile = Join-Path $BaseDir 'server.pid'
if (Test-Path -LiteralPath $pidFile) {
  try {
    $id = [int](Get-Content -LiteralPath $pidFile -TotalCount 1)
    $procs = @(Get-CimInstance Win32_Process -Filter "ProcessId=$id" | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -match 'server[\/]server\.mjs' })
  } catch { }
}
foreach ($p in $procs) {
  if ($DryRun) { Say 'plan' "It will shut down the ReelFactory server" }
  else { try { Stop-Process -Id $p.ProcessId -Force; Start-Sleep -Milliseconds 500; Say 'ok' "The ReelFactory server has been disabled" } catch { Say 'fail' "The PID $($p.ProcessId): $($_.Exception.Message was not turned off" } }
}

# 2. Keep the video set up
if (-not $Purge -and (Test-Path -LiteralPath $AppDir)) {
  $keep = @('jobs', 'edits') | ForEach-Object { Join-Path $AppDir $_ } | Where-Object { (Test-Path -LiteralPath $_) -and (Get-ChildItem -LiteralPath $_ -Force | Select-Object -First 1) }
  if ($keep) {
    $bk = Join-Path $UserData ('backup-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
    foreach ($k in $keep) {
      if ($DryRun) { Say 'plan' "It's going to move $k → $bk" }
      else {
        try {
          New-Item -ItemType Directory -Force -Path $bk | Out-Null
          Move-Item -LiteralPath $k -Destination $bk
          Say 'ok' "Have kept $(Split-Path -Leaf $k) at $bk"
        } catch { Say 'fail' ("Can't move $k to $bk" + $_.Exception.Message + 'Stop removing the video.'); if ($PSCommandPath) { exit 1 } else { return } }
      }
    }
  }
}

# 3. shortcut + app folder
foreach ($l in $links) {
  if (Test-Path -LiteralPath $l) {
    if ($DryRun) { Say 'plan' "It's going to erase $l" } else { try { Remove-Item -LiteralPath $l -Force; Say 'ok' "I deleted $l" } catch { Say 'fail' "Can't get rid of $l" } }
  }
}
if (Test-Path -LiteralPath $BaseDir) {
  if ($DryRun) { Say 'plan' "It will delete $BaseDir" }
  else {
    try { Remove-Item -LiteralPath $BaseDir -Recurse -Force; Say 'ok' "$BaseDir has been deleted" }
    catch { Say 'fail' ("Not all of $BaseDir (" + $_.Exception.Message + 'Shut down ReelFactory/the browser that\'s opening the file in it and run it again.') }
  }
} else { Say 'ok' 'No more app directory' }

# 4. user data
if ($Purge -and -not $purgeWhy -and (Test-Path -LiteralPath $UserData)) {
  if ($DryRun) { Say 'plan' "It will delete $UserData" }
  else { try { Remove-Item -LiteralPath $UserData -Recurse -Force; Say 'ok' "$UserData has been deleted" } catch { Say 'fail' ("Not all the $UserData has been deleted" + $_.Exception.Message + ')') } }
}

Write-Host ''
Say 'info' 'Node, ffmpeg, Chrome, Git are still the same.'
$code = $(if ($script:Failed) { 1 } else { 0 })
if ($script:Failed) { Write-Host ("  There is a $($script:Failed) error step (see  above).") -ForegroundColor Red }
if ($PSCommandPath) { exit $code }
