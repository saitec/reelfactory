# Launcher ReelFactory (start.cmd calls this file, hidden window):
# server is running on port 4400 → open browser too;
# Not running → on `node server/server.mjs` hide the window, wait for port 4400 (max 90 seconds), and then open your browser.
# server log: %LOCALAPPDATA%\ReelFactory\server.log (+ server.err.log). Error → message box with the log path
# This file must be UTF-8 with BOM (Windows PowerShell 5.1 to read the punctuation).
param([string]$AppDir = '', [int]$Port = 4400, [switch]$NoBrowser)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$BaseDir = Join-Path $env:LOCALAPPDATA 'ReelFactory'
New-Item -ItemType Directory -Force -Path $BaseDir | Out-Null
$Url = "http://127.0.0.1:$Port/"

function Show-Error([string]$msg) {
  try { (New-Object -ComObject WScript.Shell).Popup($msg, 0, 'ReelFactory', 16) | Out-Null } catch { Write-Host $msg }
}
function Test-ReelFactory {
  try {
    $r = Invoke-WebRequest -Uri ($Url + 'api/version') -UseBasicParsing -TimeoutSec 2
    return ($r.StatusCode -eq 200 -and $r.Content -match '"version"')
  } catch { return $false }
}
function Test-PortBusy {
  $c = New-Object System.Net.Sockets.TcpClient
  try { $iar = $c.BeginConnect('127.0.0.1', $Port, $null, $null); $ok = $iar.AsyncWaitHandle.WaitOne(400); if ($ok) { $c.EndConnect($iar) }; return $ok -and $c.Connected }
  catch { return $false } finally { $c.Close() }
}

if (-not $AppDir) {
  $here = Resolve-Path (Join-Path $PSScriptRoot '..\..') -ErrorAction SilentlyContinue
  if ($here -and (Test-Path -LiteralPath (Join-Path $here 'server\server.mjs'))) { $AppDir = $here.Path }
  else { $AppDir = Join-Path $BaseDir 'app' }
}
if (-not (Test-Path -LiteralPath (Join-Path $AppDir 'server\server.mjs'))) {
  Show-Error "I can't find ReelFactory in $AppDir.`n Run the ReelFactory-Setup.cmd again"
  exit 1
}

if (-not (Test-ReelFactory)) {
  if (Test-PortBusy) {
    Show-Error "The $Port is being used by another program, ReelFactory cannot be turned on. Shut that program down, or restart the machine and reopen ReelFactory."
    exit 1
  }
  $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
  $user = [Environment]::GetEnvironmentVariable('Path', 'User')
  $env:Path = (@($machine, $user, (Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links')) | Where-Object { $_ }) -join ';'
  $node = Get-Command node -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $node) { Show-Error "The machine does not have Node.js.n ≠ Run ReelFactory-Setup.cmd again"; exit 1 }
  $env:PORT = "$Port"
  $log = Join-Path $BaseDir 'server.log'
  $err = Join-Path $BaseDir 'server.err.log'
  $proc = Start-Process -FilePath $node.Source -ArgumentList 'server/server.mjs' -WorkingDirectory $AppDir -WindowStyle Hidden `
    -RedirectStandardOutput $log -RedirectStandardError $err -PassThru
  Set-Content -LiteralPath (Join-Path $BaseDir 'server.pid') -Value $proc.Id -Encoding ASCII
  $deadline = (Get-Date).AddSeconds(90)
  while (-not (Test-ReelFactory)) {
    if ((Get-Date) -gt $deadline) {
      try { Stop-Process -Id $proc.Id -Force } catch { }
      Remove-Item -LiteralPath (Join-Path $BaseDir 'server.pid') -ErrorAction SilentlyContinue
      Show-Error "ReelFactory hasn't been on for 90 seconds.`see the error in:`n$err"
      exit 1
    }
    Start-Sleep -Milliseconds 500
  }
}
if (-not $NoBrowser) { Start-Process $Url }
exit 0
