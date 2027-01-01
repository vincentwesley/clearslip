# Brings the Clearslip in this folder up to date: fetches it from your own GitHub repo, builds it, and puts it in dist\,
# the folder Chrome loads. Started by update.cmd, and by the daily check if you said yes to it. Works in Windows PowerShell 5.1.
#
#   update.cmd               now
#   update.cmd strong        now, with Strong mode (docs\YOUTUBE.md); later updates keep it, plain "update.cmd" takes it out
#   update.cmd daily-on      look for a new version once a day, by itself
#   update.cmd daily-off     stop doing that
#
# What it touches: this folder and, only if you say yes, one daily task of your own Windows account. It sends nothing about
# you: git asks GitHub for your repo, and npm downloads the build tools named in package-lock.json.
param(
  [Parameter(Position = 0)][ValidateSet('update', 'strong', 'daily', 'daily-on', 'daily-off')][string]$Action = 'update',
  # For the automatic tests: another task name, and "yes" to every question.
  [string]$TaskName = "Clearslip daily update ($env:USERNAME)",
  [switch]$Yes
)
Set-StrictMode -Version 2
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$Repo = Split-Path -Parent $PSScriptRoot
$Dist = Join-Path $Repo 'dist'
$Notes = Join-Path $Repo '.local' # not in git: what this script writes down for itself
$LastCheck = Join-Path $Notes 'last-check.txt'
$NoDaily = Join-Path $Notes 'no-daily-check.txt'
$NodeFolder = Join-Path $Notes 'node-folder.txt'
$Quiet = $Action -eq 'daily'
$OnWindows = $env:OS -eq 'Windows_NT'

function Say([string]$Text = '') { if (-not $Quiet) { Write-Host $Text } }
function Wait-Enter([string]$Text) { if (-not $Yes) { [void](Read-Host $Text) } }
function Confirm-Yes([string]$Question) {
  if ($Yes) { return $true }
  while ($true) {
    $answer = (Read-Host "$Question Type Y or N, then Enter").Trim()
    if ($answer -match '^(y|yes)$') { return $true }
    if ($answer -match '^(n|no)$') { return $false }
  }
}
function Write-Note([string]$File, [string]$Text) {
  [void](New-Item -ItemType Directory -Force -Path $Notes)
  [IO.File]::WriteAllText($File, $Text)
}
function Test-Command([string]$Name) { return [bool](Get-Command $Name -ErrorAction SilentlyContinue) }

# Runs a program and returns what it printed; its exit code is in $script:Code. PowerShell 5.1 would otherwise take every
# line a program writes to its error output (git's progress, npm's notices) for a failure.
$Code = 0
function Invoke-Tool([string]$Program, [string[]]$Arguments) {
  $ErrorActionPreference = 'Continue'
  $out = @(& $Program @Arguments 2>&1 | ForEach-Object { "$_" })
  $script:Code = $LASTEXITCODE
  return $out
}
# The same, with the output on the screen as it comes. The daily check shows nothing and keeps the end of it for its note.
function Invoke-Step([string]$What, [string]$Program, [string[]]$Arguments) {
  $ErrorActionPreference = 'Continue'
  $tail = New-Object System.Collections.Generic.List[string]
  & $Program @Arguments 2>&1 | ForEach-Object { $tail.Add("$_"); if ($tail.Count -gt 5) { $tail.RemoveAt(0) }; Say "$_" }
  if ($LASTEXITCODE -ne 0) { throw "$What did not finish. $(if ($Quiet) { $tail -join ' / ' })" }
}

# The number in "v24.1.0", or 0 when there is no Node.js.
function Get-NodeMajor {
  if (-not (Test-Command 'node')) { return 0 }
  if ("$(Invoke-Tool 'node' @('-v'))" -match '^v(\d+)\.') { return [int]$Matches[1] }
  return 0
}
function Use-Node {
  if (Test-Command 'fnm') {
    (Invoke-Tool 'fnm' @('env', '--shell', 'power-shell')) -join "`n" | Invoke-Expression
    [void](Invoke-Tool 'fnm' @('use', '--install-if-missing', '24'))
  }
  # Windows starts the daily check with the account's own PATH, which can hold another Node than the window a person works in,
  # or none. Then it takes the one that the last double-click used.
  if ((Get-NodeMajor) -lt 24 -and (Test-Path -LiteralPath $NodeFolder)) {
    $env:PATH = [IO.File]::ReadAllText($NodeFolder).Trim() + [IO.Path]::PathSeparator + $env:PATH
  }
  $major = Get-NodeMajor
  if (-not $major) { throw 'Node.js was not found. Install Node 24 from https://nodejs.org and double-click update.cmd again.' }
  if ($major -lt 24) { throw "Clearslip needs Node 24 or newer, and this PC has $major. Install Node 24 from https://nodejs.org and double-click update.cmd again." }
  if (-not $Quiet) { Write-Note $NodeFolder "$(Invoke-Tool 'node' @('-p', 'path.dirname(fs.realpathSync(process.execPath))'))" }
}

# Fetches the newest files. Anything that stands in the way (no internet, changes of your own) leaves the folder as it is.
function Update-Source {
  if (-not (Test-Command 'git') -or -not (Test-Path -LiteralPath (Join-Path $Repo '.git'))) { Say 'This folder is not connected to GitHub, so this builds what is already here.'; return }
  if ($Quiet) { $env:GIT_TERMINAL_PROMPT = '0'; $env:GCM_INTERACTIVE = 'never' } # nobody is there to answer a sign-in window
  $said = Invoke-Tool 'git' @('fetch', '--quiet', 'origin')
  if ($Code -ne 0) {
    if ($Quiet) { throw "GitHub could not be reached: $($said -join ' ')" }
    Say "GitHub could not be reached, so this builds what is already here. ($($said -join ' '))"
    return
  }
  $branch = "$(Invoke-Tool 'git' @('rev-parse', '--abbrev-ref', 'HEAD'))"
  if ($branch -ne 'main') {
    # A draft that was tried here and has been merged since: from now on the folder follows main again.
    [void](Invoke-Tool 'git' @('merge-base', '--is-ancestor', 'HEAD', 'origin/main'))
    $merged = $Code -eq 0
    $own = @(Invoke-Tool 'git' @('status', '--porcelain', '--untracked-files=no'))
    if ($merged -and -not $own.Count) {
      [void](Invoke-Tool 'git' @('switch', '--quiet', 'main'))
      if ($Code -eq 0) { Say "The draft you were trying ($branch) is merged, so this folder is back on main."; $branch = 'main' }
    }
  }
  $said = Invoke-Tool 'git' @('merge', '--quiet', '--ff-only', '@{upstream}')
  if ($Code -ne 0) {
    if ($Quiet) { throw "The newest files could not be put in place on ${branch}: $($said -join ' ')" }
    Say "The newest files could not be put in place, so this builds what is already here. ($($said -join ' '))"
  }
}

function Get-Version {
  try { return [string]([IO.File]::ReadAllText((Join-Path $Dist 'manifest.json')) | ConvertFrom-Json).version } catch { return '' }
}
# Is the Clearslip in dist\ one with Strong mode? The daily check keeps it that way.
function Test-Strong {
  $manifest = Join-Path $Dist 'manifest.json'
  return (Test-Path -LiteralPath $manifest) -and [IO.File]::ReadAllText($manifest) -match '"debugger"'
}

# Returns the sentence to show.
function Update-Clearslip {
  $strong = $Action -eq 'strong' -or ($Quiet -and (Test-Strong))
  $before = Get-Version
  Update-Source
  Use-Node
  $flag = @(if ($strong) { 'strong' })
  [void](Invoke-Tool 'node' (@('scripts/is-current.mjs') + $flag))
  if ($Code -eq 0) { return "You have the newest Clearslip ($(Get-Version))." }
  Say 'Building...'
  $npm = if ($OnWindows) { 'npm.cmd' } else { 'npm' }
  Invoke-Step 'Getting the build tools' $npm @('ci', '--ignore-scripts', '--no-audit', '--no-fund')
  Invoke-Step 'The build' $npm (@('run', 'build') + @(if ($strong) { '--'; '--strong' }))
  $now = Get-Version
  if (-not $before) { return "Clearslip $now is built." }
  if ($before -match '^1\.[0-4]\.') { return "Updated Clearslip from $before to $now. One last click, because $before can't do it by itself: open chrome://extensions and press the round arrow on Clearslip. Your settings stay as they are." }
  if ($before -eq $now) { return "Clearslip $now is built again from the newest files. Chrome switches to it by itself within a few minutes." }
  return "Updated Clearslip from $before to $now. Chrome switches to it by itself within a few minutes. Your settings stay as they are."
}

function Test-Tasks { return Test-Command 'Register-ScheduledTask' }
function Get-DailyArguments { return "-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$(Join-Path $PSScriptRoot 'update.ps1')`" daily" }
# "on" for a check of this folder, "other" when it is of another copy (the folder was moved), or "off".
function Get-Daily {
  $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  if (-not $task) { return 'off' }
  if (@($task.Actions)[0].Arguments -eq (Get-DailyArguments)) { return 'on' }
  return 'other'
}
function Add-Daily {
  $run = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument (Get-DailyArguments)
  $when = New-ScheduledTaskTrigger -Daily -At '12:00' -RandomDelay (New-TimeSpan -Hours 2)
  $how = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 20)
  [void](Register-ScheduledTask -TaskName $TaskName -Description "Looks once a day for a newer Clearslip and builds it in $Repo. Made by update.cmd; `"update.cmd daily-off`" removes it." -Action $run -Trigger $when -Settings $how -Force)
  if (Test-Path -LiteralPath $NoDaily) { Remove-Item -LiteralPath $NoDaily -Force }
  Say 'Done: once a day, around noon or when the PC is next on, Clearslip brings itself up to date. "update.cmd daily-off" stops it.'
}
function Remove-Daily {
  if ((Test-Tasks) -and (Get-Daily) -ne 'off') { Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false }
  Write-Note $NoDaily 'You said no to the daily check. "update.cmd daily-on" switches it on.'
}
function Request-Daily {
  if (-not (Test-Tasks) -or (Test-Path -LiteralPath $NoDaily) -or (Get-Daily) -eq 'on') { return }
  Say
  if (-not (Confirm-Yes 'Look for a new version once a day, by itself?')) { Remove-Daily; Say 'Fine. Double-click update.cmd whenever you like.'; return }
  try { Add-Daily } catch { Say "Windows did not allow the daily check ($($_.Exception.Message)). Double-click update.cmd now and then instead." }
}

function Show-ChromeSteps {
  if (-not $Yes) { try { Start-Process 'chrome' } catch { Say 'Open Chrome now.' } }
  Say
  Say 'Three steps in Chrome, only this once:'
  Say
  Say '  1. Open the Extensions page: type this in the address bar and press Enter (it is copied, so Ctrl+V works):'
  Say '       chrome://extensions'
  try { Set-Clipboard -Value 'chrome://extensions' } catch { }
  Wait-Enter '     Press Enter here when you see that page'
  Say
  Say '  2. Turn on "Developer mode" (top right) and leave it on. Chrome switches Clearslip off without it.'
  Say '  3. Is a Clearslip from this folder in the list already? Then there is nothing to do.'
  Say '     If not: press "Load unpacked" (top left), click the "Folder" box at the bottom, press Ctrl+V, then "Select Folder". The folder is:'
  Say "       $Dist"
  try { Set-Clipboard -Value $Dist } catch { }
  Say
  Say 'Switch off other ad blockers, the Chrome Web Store copy of Clearslip included. Two at once get in each other''s way.'
}

# One at a time: the daily check and a double-click would undo each other's work. Windows closes and deletes this file when
# the script ends, however it ends.
function Wait-Turn {
  $file = Join-Path ([IO.Path]::GetTempPath()) 'clearslip-update.lock'
  for ($tries = 0; $tries -lt 240; $tries++) {
    try { return New-Object IO.FileStream($file, 'OpenOrCreate', 'ReadWrite', 'None', 8, 'DeleteOnClose') }
    catch { Start-Sleep -Milliseconds 500 }
  }
  throw 'Another Clearslip update is still busy. Try again in a few minutes.'
}

$exit = 0
$turn = $null
Push-Location -LiteralPath $Repo
try {
  $turn = Wait-Turn
  switch ($Action) {
    'daily-on' { if (Test-Tasks) { Add-Daily } else { Say 'This PC has no daily tasks.' } }
    'daily-off' { Remove-Daily; Say 'The daily check is off.' }
    'daily' {
      $result = try { Update-Clearslip } catch { $exit = 1; "It did not work: $($_.Exception.Message)" }
      # There is no window to read, so the last result waits here for the question "why didn't it update?".
      Write-Note $LastCheck "$(Get-Date -Format 'yyyy-MM-dd HH:mm')  $result"
    }
    default {
      $first = -not (Get-Version)
      $result = Update-Clearslip
      Say
      Say $result
      if ($first) { Show-ChromeSteps }
      Request-Daily
      if (Test-Path -LiteralPath $LastCheck) { Say; Say "Last daily check: $([IO.File]::ReadAllText($LastCheck))" }
    }
  }
}
catch {
  $exit = 1
  Say
  Say "It did not work: $($_.Exception.Message)"
  Say 'Nothing in Chrome changed: the Clearslip you have keeps working.'
}
finally {
  Pop-Location
  if ($turn) { $turn.Dispose() } # before the window waits for its Enter
}
if (-not $Quiet) { Say; Wait-Enter 'Press Enter to close this window' }
exit $exit
