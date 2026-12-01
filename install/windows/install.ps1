# ReelFactory: one-touch installer for windows 10/11
# Double-click ReelFactory-Setup.cmd, or in PowerShell:
#     powershell -ExecutionPolicy Bypass -File install\windows\install.ps1 [-DryRun] [-NoLaunch]
#     powershell -ExecutionPolicy Bypass -c "irm https://raw.githubusercontent.com/saitec/reelfactory/main/install/windows/install.ps1 | iex"
# What to do: check and install (via winget) Node 22+, ffmpeg, Google Chrome, Git → clone/update the code into
# %LOCALAPPDATA%\ReelFactory\app → npm install → shortcut "LumReals" from Desktop + Start Menu → open the app
# Run back safely: what's there is ignored, the cloned code is only updated.
# -Ref: tag/commit/branch to install. Default: most recently released (v*) tag on GitHub; repo does not have any tags yet
# uses the default branch and prints a warning.
# -DryRun: only check and print what will be done, no installs, no loads, nothing created (except log files).
# Log: %LOCALAPPDATA%\ReelFactory\install.log
# This file must be UTF-8 with BOM (Windows PowerShell 5.1 to read the punctuation).
param(
  [switch]$DryRun,
  [switch]$NoLaunch,
  [switch]$NoShortcut,
  [string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'ReelFactory\app'),
  [string]$Repo = 'https://github.com/saitec/reelfactory.git',
  [string]$Ref = ''
)

# Run through `irm | iex` then these variables are in the user session: remember to return at the end
$savedEAP = $ErrorActionPreference; $savedPP = $ProgressPreference; $savedOE = $OutputEncoding
$savedCOE = $null; try { $savedCOE = [Console]::OutputEncoding } catch { }
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try {
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [Console]::OutputEncoding = $utf8
  $OutputEncoding = $utf8
} catch { }

$BaseDir = Join-Path $env:LOCALAPPDATA 'ReelFactory'
$LogFile = Join-Path $BaseDir 'install.log'
$script:Failed = 0
$script:Warned = 0
$MIN_NODE = 22
$MIN_FREE_GB = 3

New-Item -ItemType Directory -Force -Path $BaseDir | Out-Null

function Write-Log([string]$line) {
  try { Add-Content -LiteralPath $LogFile -Value ("{0}  {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $line) -Encoding UTF8 } catch { }
}
function Say([string]$kind, [string]$msg, [string]$hint = '') {
  switch ($kind) {
    'ok'   { Write-Host ('  ✓ ' + $msg) -ForegroundColor Green }
    'fail' { Write-Host ('  ✗ ' + $msg) -ForegroundColor Red; $script:Failed++ }
    'warn' { Write-Host ('  ! ' + $msg) -ForegroundColor Yellow; $script:Warned++ }
    'plan' { Write-Host ('  → ' + $msg) -ForegroundColor Cyan }
    'head' { Write-Host ''; Write-Host $msg -ForegroundColor White }
    default { Write-Host ('    ' + $msg) }
  }
  if ($hint) { Write-Host ('      How to fix it: ' + $hint) -ForegroundColor DarkGray }
  Write-Log ("[{0}] {1}{2}" -f $kind, $msg, $(if ($hint) { ' | How to fix it: ' + $hint } else { '' }))
}

# Run the command outside (winget/git/npm). PowerShell 5.1 with ErrorActionPreference=Stop changes all stderr lines (vd "npm warn",
# "From https://github.com/…" of git) to stop error when 2>&1 → set Continue locally, only trust the exit code.
# Write each line in log with $tag prefix.
function Invoke-Native([string]$tag, [string]$exe, [string[]]$argv) {
  $ErrorActionPreference = 'Continue'
  $lines = New-Object System.Collections.Generic.List[string]
  $code = $null
  try {
    & $exe @argv 2>&1 | ForEach-Object { $l = [string]$_; $lines.Add($l); Write-Log ("  ${tag}: " + $l) }
    $code = $LASTEXITCODE
  } catch {
    $lines.Add($_.Exception.Message); Write-Log ("  ${tag}: " + $_.Exception.Message); $code = 1
  }
  if ($null -eq $code) { $code = 0 }
  return @{ code = [int]$code; out = $lines }
}

# Tag the latest release (v*) on GitHub, or '' if no tag is available · unreadable.
function Get-LatestTag {
  $r = Invoke-Native 'git' 'git' @('ls-remote', '--tags', '--refs', '--sort=-v:refname', $Repo, 'v*')
  if ($r.code -ne 0) { return '' }
  foreach ($l in $r.out) { if ($l -match 'refs/tags/(v\S+)$') { return $Matches[1] } }
  return ''
}

function Update-SessionPath {
  $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
  $user = [Environment]::GetEnvironmentVariable('Path', 'User')
  $links = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links'
  $env:Path = (@($machine, $user, $links) | Where-Object { $_ }) -join ';'
}

function Find-Exe([string]$name) {
  $c = Get-Command $name -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($c) { return $c.Source }
  return $null
}

function Get-NodeMajor {
  $exe = Find-Exe 'node'
  if (-not $exe) { return $null }
  try {
    $v = (& $exe --version 2>$null | Select-Object -First 1)
    if ($v -match '^v(\d+)\.') { return @{ major = [int]$Matches[1]; text = $v.Trim(); path = $exe } }
  } catch { }
  return $null
}

function Find-Chrome {
  $cands = @(
    $env:CHROME_PATH,
    (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'),
    (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe')
  )
  foreach ($c in $cands) { if ($c -and (Test-Path -LiteralPath $c)) { return $c } }
  return $null
}

function Test-Winget { return [bool](Find-Exe 'winget') }

# Installing a package via winget: try --scope user first (no admin permissions required), otherwise set it to normal (which can display UAC box).
function Install-WingetPackage([string]$id, [string]$label) {
  $common = @('install', '--id', $id, '-e', '--silent', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity')
  Say 'info' ("Setting $label through winget ($id)...")
  Write-Log ("winget " + ($common -join ' ') + ' --scope user')
  $code = (Invoke-Native 'winget' 'winget' ($common + @('--scope', 'user'))).code
  if ($code -ne 0) {
    Write-Log ("winget --scope user unlocked $code, try installing it for the whole machine")
    Say 'info' ("The user version is not available, install it for the whole machine (Windows can ask for admin permissions, press Yes)...")
    $code = (Invoke-Native 'winget' 'winget' $common).code
  }
  Update-SessionPath
  return $code
}

function Test-Online {
  try {
    $r = Invoke-WebRequest -Uri 'https://github.com' -Method Head -UseBasicParsing -TimeoutSec 8
    return ($r.StatusCode -ge 200 -and $r.StatusCode -lt 400)
  } catch { return $false }
}

function New-LumIcon([string]$file) {
  if (Test-Path -LiteralPath $file) { return $true }
  try {
    Add-Type -AssemblyName System.Drawing
    $bmp = New-Object System.Drawing.Bitmap 64, 64
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'
    $g.Clear([System.Drawing.Color]::FromArgb(255, 17, 17, 16))
    $brush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 255, 107, 44))
    $g.FillRectangle($brush, 22, 10, 20, 44)
    $g.Dispose()
    $icon = [System.Drawing.Icon]::FromHandle($bmp.GetHicon())
    $fs = [System.IO.File]::Create($file)
    $icon.Save($fs)
    $fs.Close()
    return $true
  } catch { Write-Log ("creating an icon error: " + $_.Exception.Message); return $false }
}

function New-Shortcut([string]$lnk, [string]$target, [string]$workDir, [string]$icon) {
  $sh = New-Object -ComObject WScript.Shell
  $s = $sh.CreateShortcut($lnk)
  $s.TargetPath = $target
  $s.WorkingDirectory = $workDir
  $s.WindowStyle = 7
  $s.Description = 'ReelFactory: create a video from the template'
  if ($icon -and (Test-Path -LiteralPath $icon)) { $s.IconLocation = $icon }
  $s.Save()
}

function Invoke-Main {
  Write-Log '================================================================'
  Write-Log ("Start installing ReelFactory{0}" -f $(if ($DryRun) { ' (DryRun)' } else { '' }))
  Write-Host ''
  Write-Host 'ReelFactory: the installer for Windows' -ForegroundColor White
  if ($DryRun) { Write-Host '(DryRun: only checks, does not install anything)' -ForegroundColor Cyan }
  Write-Host ("Log: $LogFile") -ForegroundColor DarkGray

  # One, the machine
  Say 'head' '1. Control of the engine'
  $os = [Environment]::OSVersion.Version
  if ($os.Major -ge 10) { Say 'ok' ("Windows $($os.Major).$($os.Minor) build $($os.Build)") }
  else { Say 'fail' "Windows is too old" 'You need Windows 10 or 11.' }
  Say 'ok' ("PowerShell $($PSVersionTable.PSVersion)")
  if (-not [Environment]::Is64BitOperatingSystem) { Say 'fail' 'Windows 32-bit' 'ReelFactory needs 64-bit Windows.' }

  $drive = (Split-Path -Qualifier ([System.IO.Path]::GetFullPath($InstallDir)))
  try {
    $disk = Get-CimInstance -ClassName Win32_LogicalDisk -Filter ("DeviceID='{0}'" -f $drive)
    $freeGB = [math]::Round($disk.FreeSpace / 1GB, 1)
    if ($freeGB -ge $MIN_FREE_GB) { Say 'ok' ("$drive is empty") }
    else { Say 'fail' ("$drive only has $freeGB GB (needs at least $MIN_FREE_GB GB)") 'Clean up the file, or install it on another drive: install.ps1 -InstallDir D:\ReelFactory\app' }
  } catch { Say 'warn' 'Unable to read disk space' }

  $online = Test-Online
  if ($online) { Say 'ok' 'It\'s connected, it\'s on GitHub' }
  else { Say 'fail' 'Not able to log in to github.com' 'Check the network/proxy/VPN and then run the installer again.' }

  $hasWinget = Test-Winget
  if ($hasWinget) { Say 'ok' 'There is a winget' }
  else {
    Say 'warn' 'The plane doesn\'t have wings yet' 'Open the Microsoft Store, look for "App Installer", click Update/File, and then run the installer again. Or you can do it yourself: Node 22+ (nodejs.org), ffmpeg (gyan.dev/ffmpeg), Chrome, Git (git-scm.com).'
  }

  # The software needs to have ----
  Say 'head' '2. Software needs to be'
  Update-SessionPath
  $deps = @(
    @{ key = 'node'; label = 'Node.js 22+'; id = 'OpenJS.NodeJS.LTS'; manual = 'Download the LTS at https://nodejs.org and then you put it in.' },
    @{ key = 'ffmpeg'; label = 'ffmpeg'; id = 'Gyan.FFmpeg'; manual = 'Load in https://www.gyan.dev/ffmpeg/builds/ and add bin directory to PATH.' },
    @{ key = 'chrome'; label = 'Google Chrome'; id = 'Google.Chrome'; manual = 'Load in https://www.google.com/chrome/' },
    @{ key = 'git'; label = 'Git'; id = 'Git.Git'; manual = 'Load in https://git-scm.com/download/win' }
  )
  foreach ($d in $deps) {
    $found = $null; $detail = ''
    switch ($d.key) {
      'node' { $n = Get-NodeMajor; if ($n -and $n.major -ge $MIN_NODE) { $found = $n.path; $detail = $n.text } elseif ($n) { $detail = "there's $($n.text), and it needs v$MIN_NODE or higher" } }
      'ffmpeg' { $found = Find-Exe 'ffmpeg' }
      'chrome' { $found = Find-Chrome }
      'git' { $found = Find-Exe 'git' }
    }
    if ($found) { Say 'ok' ("$($d.label): yes ($(if ($detail) { $detail } else { $found }))"); continue }
    $why = $(if ($detail) { " ($detail)" } else { '' })
    if ($DryRun) {
      if ($hasWinget) { Say 'plan' ("$($d.label): missing $why → will be installed: winget install --id $($ d.id) -e --scope user") }
      else { Say 'fail' ("$($d.label): missing $why") $d.manual }
      continue
    }
    if (-not $hasWinget) { Say 'fail' ("$($d.label): missing $why") $d.manual; continue }
    $code = Install-WingetPackage $d.id $d.label
    $ok = $false
    switch ($d.key) {
      'node' { $n = Get-NodeMajor; $ok = [bool]($n -and $n.major -ge $MIN_NODE) }
      'ffmpeg' { $ok = [bool](Find-Exe 'ffmpeg') }
      'chrome' { $ok = [bool](Find-Chrome) }
      'git' { $ok = [bool](Find-Exe 'git') }
    }
    if ($ok) { Say 'ok' ("$($d.label): installed") }
    else { Say 'fail' ("$($d.label): not finished installing (winget code $code)") ("Close this window, reopen ReelFactory-Setup.cmd (PATH is only available in new window) " + $d.manual) }
  }

  $n = Get-NodeMajor
  $needCore = (-not (Find-Exe 'git')) -or (-not $n) -or ($n.major -lt $MIN_NODE)
  if ($needCore -and -not $DryRun) {
    Say 'head' 'Stop that!'
    Say 'fail' "The lack of Git or Node $MIN_NODE+ means that the code is not available" 'Fix the above settings and run the installer again.'
    return 1
  }

  # The ReelFactory code
  Say 'head' 'The ReelFactory code'
  $want = $Ref
  if (-not $want) {
    if (Find-Exe 'git') { $want = Get-LatestTag }
    if ($want) { Say 'ok' "Latest release: $want" }
    else { Say 'warn' 'Repo without release tag (v*): uses main branch, is the latest code not released' 'You want to pin the fixed: install.ps1 -Ref <tag or commit>' }
  } else { Say 'info' "Fishing by -Ref $want" }
  $isGit = Test-Path -LiteralPath (Join-Path $InstallDir '.git')
  $isEmpty = -not (Test-Path -LiteralPath $InstallDir) -or -not (Get-ChildItem -LiteralPath $InstallDir -Force -ErrorAction SilentlyContinue | Select-Object -First 1)
  if ($isGit) {
    if ($DryRun) { Say 'plan' ("Already in $InstallDir → will be updated " + $(if ($want) { "about $want (git fetch + checkout)" } else { '(git pull --ff-only)' })) }
    else {
      if ($want) {
        $c = Invoke-Native 'git' 'git' @('-C', $InstallDir, 'fetch', '--quiet', '--tags', 'origin')
        if ($c.code -eq 0) { $c = Invoke-Native 'git' 'git' @('-C', $InstallDir, 'checkout', '--quiet', $want) }
        # -Ref is the name of the branch: when checked out, drag the new version of that branch
        if ($c.code -eq 0 -and (Invoke-Native 'git' 'git' @('-C', $InstallDir, 'symbolic-ref', '-q', 'HEAD')).code -eq 0) { $c = Invoke-Native 'git' 'git' @('-C', $InstallDir, 'pull', '--ff-only', '--quiet') }
      } else { $c = Invoke-Native 'git' 'git' @('-C', $InstallDir, 'pull', '--ff-only') }
      if ($c.code -eq 0) { Say 'ok' ("Updated the code at $InstallDir" + $(if ($want) { " ($want)" } else { '' })) }
      else { Say 'warn' 'Unable to update (manually repaired or disconnected), using existing version' "Self-assembly: cd `"$InstallDir`"; git stash; git pull; git stash pop" }
    }
  } elseif ($isEmpty) {
    if ($DryRun) { Say 'plan' ("It will download the code: git clone $Repo `"$InstallDir`"" + $(if ($want) { " and then checkout $want" } else { '' })) }
    else {
      New-Item -ItemType Directory -Force -Path (Split-Path -Parent $InstallDir) | Out-Null
      $r = Invoke-Native 'git' 'git' @('clone', '--quiet', $Repo, $InstallDir)
      if ($r.code -eq 0 -and $want) { $r = Invoke-Native 'git' 'git' @('-C', $InstallDir, 'checkout', '--quiet', $want) }
      if ($r.code -eq 0) { Say 'ok' ("I've downloaded the code to $InstallDir" + $(if ($want) { " ($want)" } else { '' })) }
      else { Say 'fail' 'Downloading code from GitHub failed' 'Check the network (and whether -Ref exists) and run it again. See details in install.log'; return 1 }
    }
  } else {
    Say 'fail' "The $InstallDir directory already has a file but not a git clone" 'Rename/delete that folder, or install it elsewhere: install.ps1 -InstallDir <empty folder>'
    if (-not $DryRun) { return 1 }
  }

  # ---- 4. The library ----
  Say 'head' 'The npm install'
  if ($DryRun) {
    if (Test-Path -LiteralPath (Join-Path $InstallDir 'node_modules\hyperframes')) { Say 'plan' 'There are already node_modules → will run npm install again (fast, only compensate for missing parts)' }
    else { Say 'plan' 'It will run: npm install (download about 300 MB, 2-5 minutes)' }
  } else {
    Push-Location $InstallDir
    try {
      Say 'info' 'Running npm install (first time takes 2-5 minutes)...'
      $code = (Invoke-Native 'npm' 'npm.cmd' @('install', '--no-audit', '--no-fund')).code
      if ($code -eq 0) { Say 'ok' 'I have the library + Vietnamese fonts installed' }
      else { Say 'fail' "npm install error (code $code) is a bug in the npm installation" "See also install.log"$InstallDir`"; npm install" ; return 1 }
    } finally { Pop-Location }
  }

  # ---- 5. Shortcut ----
  Say 'head' '5. Shortcut'
  $launcher = Join-Path $InstallDir 'install\windows\start.cmd'
  if (-not $DryRun -and -not (Test-Path -LiteralPath $launcher)) {
    # version on GitHub does not have a launcher (older than this installer): copy the launcher that came with the installer to its own folder
    $own = $(if ($PSScriptRoot) { Join-Path $PSScriptRoot 'start.cmd' } else { $null })
    if ($own -and (Test-Path -LiteralPath $own)) {
      $ldir = Join-Path $BaseDir 'launcher'
      New-Item -ItemType Directory -Force -Path $ldir | Out-Null
      Copy-Item -LiteralPath $own, (Join-Path $PSScriptRoot 'start.ps1') -Destination $ldir -Force
      $launcher = Join-Path $ldir 'start.cmd'
    }
  }
  $icon = Join-Path $BaseDir 'reelfactory.ico'
  $desktop = [Environment]::GetFolderPath('Desktop')
  $startMenu = Join-Path ([Environment]::GetFolderPath('Programs')) 'ReelFactory.lnk'
  $desk = Join-Path $desktop 'ReelFactory.lnk'
  if ($NoShortcut) { Say 'info' 'Skip the shortcut' }
  elseif ($DryRun) {
    foreach ($l in @($desk, $startMenu)) {
      if (Test-Path -LiteralPath $l) { Say 'ok' "Available: $l (will record for the correct purpose)" } else { Say 'plan' "It will create: $l → $launcher" }
    }
  } elseif (-not (Test-Path -LiteralPath $launcher)) {
    Say 'fail' 'Launcher start.cmd is not available' 'Manual: cd into the app folder and type npm start'
  } else {
    New-LumIcon $icon | Out-Null
    try {
      New-Shortcut $desk $launcher $InstallDir $icon
      New-Shortcut $startMenu $launcher $InstallDir $icon
      Say 'ok' 'Created the "ReelFactory" shortcut in Desktop and Start Menu'
    } catch { Say 'warn' ('Creating shortcut error: ' + $_.Exception.Message) "Open the app with: `"$launcher`"" }
  }

  # ---- Summary of the story ----
  Say 'head' 'The Results'
  if ($DryRun) {
    if ($script:Failed) { Say 'fail' "There is a $($script:Failed) item that needs to be manually fixed before installing (see above)" }
    else { Say 'ok' 'Running it again without a dry run to install it.' }
    return [int]($script:Failed -gt 0)
  }
  if ($script:Failed) {
    Say 'fail' "The installation is complete but there's still a $($script:Failed) error (see above, details in the $LogFile)"
    return 1
  }
  Say 'ok' 'Open ReelFactory with the "ReelFactory" shortcut on your desktop.'
  Write-Host '    The first time you open it, the app displays a "Check Machine" screen to enter an AI key or connect Claude Code.' -ForegroundColor DarkGray
  if (-not $NoLaunch -and (Test-Path -LiteralPath $launcher)) {
    Say 'info' 'I\'m opening up ReelFactory...'
    Start-Process -FilePath $launcher -WorkingDirectory $InstallDir -WindowStyle Minimized
  }
  return 0
}

$code = 1
try { $code = Invoke-Main }
catch {
  Say 'fail' ('Unforeseen error: ' + $_.Exception.Message) "Send the $LogFile when you report an error."
  Write-Log ($_ | Out-String)
}
Write-Log ("End of code")
# Run through `irm | iex` then no exit (will always close the user's PowerShell window)
$ErrorActionPreference = $savedEAP; $ProgressPreference = $savedPP; $OutputEncoding = $savedOE
if ($savedCOE) { try { [Console]::OutputEncoding = $savedCOE } catch { } }
if ($PSCommandPath) { exit $code }
