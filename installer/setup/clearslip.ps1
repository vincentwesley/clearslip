# Installs, updates and removes Clearslip on a Windows PC, for the signed-in user only (no administrator rights).
# Started by "Install Clearslip.cmd", "Update Clearslip.cmd" and "Uninstall Clearslip.cmd". Works in Windows PowerShell 5.1.
#
# What it touches: one folder (%LOCALAPPDATA%\Clearslip) and, only if you say yes, one daily task of your own.
# What it downloads: latest.json and Clearslip.zip from the address in download.json, nothing else. It sends nothing.
param(
  [Parameter(Mandatory = $true, Position = 0)][ValidateSet('install', 'update', 'daily', 'uninstall')][string]$Action,
  # The next three are for the automatic tests: another folder, another task name, and "yes" to every question.
  [string]$Root = (Join-Path $env:LOCALAPPDATA 'Clearslip'),
  [string]$TaskName = "Clearslip update ($env:USERNAME)",
  [switch]$Yes
)
Set-StrictMode -Version 2
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue' # the progress bar makes downloads many times slower in PowerShell 5.1

$Here = Split-Path -Parent $PSScriptRoot        # the folder with the .cmd files
$Extension = Join-Path $Root 'extension'        # the folder Chrome loads
$Marker = Join-Path $Root 'clearslip-folder.txt' # this file is what allows Uninstall to delete the folder
$MarkerText = 'This folder belongs to Clearslip. Uninstall Clearslip.cmd removes it.'
$Commands = @('Update Clearslip.cmd', 'Uninstall Clearslip.cmd')
$MaxAnswer = 10KB
$MaxBytes = 30MB
$MaxUnpacked = 150MB

function Say([string]$Text = '') { if ($Action -ne 'daily') { Write-Host $Text } }
function Wait-Enter([string]$Text) { if (-not $Yes) { [void](Read-Host $Text) } }
function Confirm-Yes([string]$Question) {
  if ($Yes) { return $true }
  while ($true) {
    $answer = (Read-Host "$Question Type Y or N, then Enter").Trim()
    if ($answer -match '^(y|yes)$') { return $true }
    if ($answer -match '^(n|no)$') { return $false }
  }
}

function Read-Json([string]$Path) { [IO.File]::ReadAllText($Path) | ConvertFrom-Json }

# The version of the Clearslip in this folder, or nothing when there is no whole Clearslip in it.
function Get-ClearslipVersion([string]$Folder) {
  foreach ($name in 'manifest.json', 'background.js', 'build.json') {
    if (-not (Test-Path -LiteralPath (Join-Path $Folder $name) -PathType Leaf)) { return $null }
  }
  try { return [version](Read-Json (Join-Path $Folder 'manifest.json')).version } catch { return $null }
}

# Every file below $Folder, as paths relative to it. Built up name by name: Windows can give the same folder two
# spellings (C:\Users\ALEXAN~1 and C:\Users\Alexander), so cutting one off the front of the other goes wrong.
# Chrome keeps its own files in _metadata; those are not ours.
function Get-RelativeFiles([string]$Folder, [string]$Below = '') {
  foreach ($item in Get-ChildItem -LiteralPath $Folder -Force) {
    $rel = if ($Below) { Join-Path $Below $item.Name } else { $item.Name }
    if (-not $item.PSIsContainer) { $rel }
    elseif ($rel -ne '_metadata') { Get-RelativeFiles (Join-Path $Folder $item.Name) $rel }
  }
}

function Test-SameFile([string]$A, [string]$B) {
  if (-not (Test-Path -LiteralPath $B -PathType Leaf)) { return $false }
  return (Get-FileHash -LiteralPath $A -Algorithm SHA256).Hash -eq (Get-FileHash -LiteralPath $B -Algorithm SHA256).Hash
}

# Makes $To hold exactly the files of $From. build.json goes last: a running Clearslip that sees a new one there knows
# that every other file is in place, and reloads itself.
function Copy-Folder([string]$From, [string]$To) {
  [void](New-Item -ItemType Directory -Force -Path $To)
  $files = @(Get-RelativeFiles $From)
  $ordered = @($files | Where-Object { $_ -ne 'build.json' }) + @($files | Where-Object { $_ -eq 'build.json' })
  $stale = @(Get-RelativeFiles $To | Where-Object { $files -notcontains $_ })
  foreach ($rel in $ordered) {
    if ($rel -eq 'build.json') { foreach ($old in $stale) { Remove-Item -LiteralPath (Join-Path $To $old) -Force } }
    $source = Join-Path $From $rel
    $target = Join-Path $To $rel
    if (Test-SameFile $source $target) { continue }
    [void](New-Item -ItemType Directory -Force -Path (Split-Path -Parent $target))
    Copy-Item -LiteralPath $source -Destination $target -Force
    if (-not (Test-SameFile $source $target)) { throw "Could not copy $rel." }
    try { Unblock-File -LiteralPath $target } catch { } # Windows' "came from the internet" mark; harmless when it stays
  }
}

# Is $Root the folder this script made? Anything else with that name is left alone.
function Test-OurFolder {
  if (-not (Test-Path -LiteralPath $Marker -PathType Leaf) -or [IO.File]::ReadAllText($Marker).Trim() -ne $MarkerText) { return $false }
  return ((Get-Item -LiteralPath $Root -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0
}

# Puts the Clearslip in $From in place. If anything goes wrong half way, the version that was there comes back.
function Install-Files([string]$From) {
  $new = Join-Path $From 'extension'
  if (-not (Get-ClearslipVersion $new)) { throw 'This Clearslip is not complete. Unzip Clearslip.zip again, all of it, and try once more.' }
  if ((Test-Path -LiteralPath $Root) -and @(Get-ChildItem -LiteralPath $Root -Force).Count -and -not (Test-OurFolder)) { throw "There is already something else in $Root, so nothing was changed." }
  [void](New-Item -ItemType Directory -Force -Path $Root)
  [IO.File]::WriteAllText($Marker, $MarkerText)
  $backup = Join-Path $Root 'previous'
  $had = Get-ClearslipVersion $Extension
  if ($had) { Copy-Folder $Extension $backup }
  try { Copy-Folder $new $Extension }
  catch {
    $why = $_
    if ($had) { Copy-Folder $backup $Extension }
    throw $why
  }
  # The update and uninstall files themselves. An address that is already here is not replaced by an empty one.
  $keep = Get-DownloadAddress $Root
  Copy-Folder (Join-Path $From 'setup') (Join-Path $Root 'setup')
  if ($keep -and -not (Get-DownloadAddress $Root)) { [IO.File]::WriteAllText((Join-Path $Root 'setup/download.json'), (@{ url = $keep } | ConvertTo-Json)) }
  foreach ($name in $Commands) { Copy-Item -LiteralPath (Join-Path $From $name) -Destination (Join-Path $Root $name) -Force }
}

# The one address new versions come from, or nothing when this copy has none.
function Get-DownloadAddress([string]$Folder) {
  $file = Join-Path $Folder 'setup/download.json'
  if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { return $null }
  try { $url = [string](Read-Json $file).url } catch { return $null }
  # Always encrypted. The other form is this same PC, for the automatic tests.
  if ($url -match '^https://[a-z0-9.-]+/[A-Za-z0-9/_-]+/\z' -or $url -match '^http://127\.0\.0\.1:\d+/[A-Za-z0-9/_-]+/\z') { return $url }
  return $null
}

# Downloads one file, and stops as soon as it is larger than it can rightly be. No redirects: only the one address.
function Get-File([string]$Url, [string]$To, [long]$Max) {
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $request = [Net.WebRequest]::Create($Url)
  $request.AllowAutoRedirect = $false
  $request.UserAgent = 'Clearslip'
  $request.Timeout = 60000
  $request.ReadWriteTimeout = 60000
  try { $response = $request.GetResponse() }
  catch { throw "The download address could not be reached ($($_.Exception.GetBaseException().Message)). Nothing was changed. Try again later." }
  try {
    if ([int]$response.StatusCode -ne 200) { throw 'The download address did not answer as expected. Nothing was changed.' }
    $in = $response.GetResponseStream()
    $out = [IO.File]::Create($To)
    try {
      $buffer = New-Object byte[] 65536
      $total = 0
      while (($count = $in.Read($buffer, 0, $buffer.Length)) -gt 0) {
        $total += $count
        if ($total -gt $Max) { throw 'The download is larger than Clearslip ever is, so it was thrown away. Nothing was changed.' }
        $out.Write($buffer, 0, $count)
      }
    }
    finally { $out.Dispose() }
  }
  finally { $response.Dispose() }
}

function Expand-Checked([string]$Zip, [string]$To) {
  Add-Type -AssemblyName System.IO.Compression
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $archive = [IO.Compression.ZipFile]::OpenRead($Zip)
  try {
    $total = 0
    foreach ($entry in $archive.Entries) {
      $total += $entry.Length
      $name = $entry.FullName
      # Nothing may land outside the folder it is unpacked to.
      if ($total -gt $MaxUnpacked -or $name -match '^[\\/]' -or $name -match ':' -or $name -match '(^|[\\/])\.\.([\\/]|$)') { throw 'The downloaded file is not a Clearslip zip.' }
      if ($name -match '[\\/]$') { continue }
      $target = Join-Path $To $name
      [void](New-Item -ItemType Directory -Force -Path (Split-Path -Parent $target))
      [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $target, $true)
    }
  }
  finally { $archive.Dispose() }
}

# Looks for a newer version and puts it in place. Returns the sentence to show.
function Update-Clearslip {
  $current = Get-ClearslipVersion $Extension
  if (-not $current) { throw 'Clearslip is not installed on this PC yet. Use "Install Clearslip.cmd" first.' }
  $url = Get-DownloadAddress $Root
  if (-not $url) { return "You have Clearslip $current. This copy has no download address, so ask Vin for the newest Clearslip.zip, unzip it and double-click `"Install Clearslip.cmd`" in it." }
  $work = Join-Path $Root 'download'
  if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
  [void](New-Item -ItemType Directory -Force -Path $work)
  try {
    $latestFile = Join-Path $work 'latest.json'
    Get-File ($url + 'latest.json') $latestFile $MaxAnswer
    $latest = Read-Json $latestFile
    $sha = [string]$latest.sha256
    if ([string]$latest.version -notmatch '^\d+\.\d+\.\d+$' -or $sha -notmatch '^[0-9a-f]{64}$') { throw 'The download address did not answer as expected. Nothing was changed.' }
    if ([version]$latest.version -le $current) { return "You have the newest Clearslip ($current)." }
    $zip = Join-Path $work 'Clearslip.zip'
    Get-File ($url + 'Clearslip.zip') $zip $MaxBytes
    if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $sha) { throw 'The download was incomplete or changed on the way, so it was thrown away. Nothing was changed. Try again later.' }
    $unpacked = Join-Path $work 'new'
    Expand-Checked $zip $unpacked
    $from = Join-Path $unpacked 'Clearslip'
    if ((Get-ClearslipVersion (Join-Path $from 'extension')) -ne [version]$latest.version) { throw 'The download is not the version it should be, so it was thrown away. Nothing was changed.' }
    Install-Files $from
    return "Updated Clearslip from $current to $($latest.version). Chrome switches to it by itself within a few minutes. Your settings stay as they are."
  }
  finally { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue }
}

function Test-Tasks { return [bool](Get-Command Register-ScheduledTask -ErrorAction SilentlyContinue) }
function Add-DailyTask {
  $script = Join-Path $Root 'setup\clearslip.ps1'
  $run = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$script`" daily"
  $when = New-ScheduledTaskTrigger -Daily -At '12:00' -RandomDelay (New-TimeSpan -Hours 2)
  $how = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
  [void](Register-ScheduledTask -TaskName $TaskName -Description 'Looks once a day for a newer Clearslip. Made by Install Clearslip.cmd; Uninstall Clearslip.cmd removes it.' -Action $run -Trigger $when -Settings $how -Force)
}
function Remove-DailyTask {
  if ((Test-Tasks) -and (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue)) { Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false }
}

function Copy-Text([string]$Text) {
  try { Set-Clipboard -Value $Text; return $true } catch { return $false }
}

function Show-ChromeSteps {
  if (-not $Yes) { try { Start-Process 'chrome' } catch { Say 'Open Chrome now.' } }
  Say
  Say 'Four steps in Chrome, only this once:'
  Say
  Say '  1. Open the Extensions page: type this in the address bar and press Enter (it is copied, so Ctrl+V works):'
  Say '       chrome://extensions'
  [void](Copy-Text 'chrome://extensions')
  Wait-Enter '     Press Enter here when you see that page'
  Say
  Say '  2. Turn on "Developer mode" (top right) and leave it on. Chrome switches Clearslip off without it.'
  Say '  3. Press "Load unpacked" (top left). Click the "Folder" box at the bottom, press Ctrl+V, then "Select Folder". The folder is:'
  Say "       $Extension"
  [void](Copy-Text $Extension)
  Say '  4. Turn off other ad blockers, and any older Clearslip in the list. Two at once get in each other''s way.'
  Say
  Say 'Coming from an older Clearslip? In the old one: Full receipt > Export settings. In the new one: Full receipt > Import settings. Then remove the old one.'
}

function Invoke-Install {
  if ((Resolve-Path -LiteralPath $Here).ProviderPath -eq $Root) { throw 'Clearslip is already installed from here. Use "Update Clearslip.cmd".' }
  $new = Get-ClearslipVersion (Join-Path $Here 'extension')
  if (-not $new) { throw 'Some files are missing. Right-click Clearslip.zip, choose "Extract All", and run "Install Clearslip.cmd" from the folder that makes.' }
  $had = Get-ClearslipVersion $Extension
  Say "Clearslip $new, by Vin, Vin's Atelier. For Vin and his friends; free, never for sale."
  Say
  Say 'Clearslip removes ads on YouTube, which YouTube''s terms of service do not allow.'
  Say 'YouTube may act on the account you watch with, up to suspending it.'
  Say
  if (-not (Confirm-Yes 'Install it?')) { Say 'Nothing was installed.'; return }
  if ($had -and $had -gt $new -and -not (Confirm-Yes "You already have a newer one ($had). Go back to ${new}?")) { Say "Kept Clearslip $had."; return }
  Install-Files $Here
  Say "Copied to $Root"
  if ((Get-DownloadAddress $Root) -and (Test-Tasks)) {
    Say
    if (Confirm-Yes 'Look for a new version once a day, by itself? It only downloads; it sends nothing about you.') {
      try { Add-DailyTask; Say 'Done. "Uninstall Clearslip.cmd" takes it away again.' }
      catch { Say "Windows did not allow the daily task ($($_.Exception.Message)). Double-click `"Update Clearslip.cmd`" now and then instead." }
    }
    else { Remove-DailyTask; Say 'Fine. Double-click "Update Clearslip.cmd" in that folder whenever you like.' }
  }
  if ($had) { Say; Say 'Clearslip was here already, so there is nothing to do in Chrome: it switches to this version within a few minutes, with your settings.' }
  else { Show-ChromeSteps }
}

function Invoke-Uninstall {
  Say 'First remove Clearslip in Chrome: open chrome://extensions and press "Remove" on Clearslip.'
  Say 'That also deletes the sites you paused and the things you hid. To keep them: Full receipt > Export settings, before you remove it.'
  Say
  if (-not (Confirm-Yes 'Delete Clearslip''s files from this PC and stop its daily check?')) { Say 'Nothing was deleted.'; return }
  Remove-DailyTask
  if (-not (Test-Path -LiteralPath $Root)) { Say 'Clearslip was not installed on this PC.'; return }
  if (-not (Test-OurFolder)) { throw "$Root does not look like the folder Clearslip made, so it was left alone." }
  # Deleting a folder can go on into what a link in it leads to. Clearslip never makes one.
  if (@(Get-ChildItem -LiteralPath $Root -Recurse -Force | Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint }).Count) { throw "Something in $Root leads to another folder, so nothing was deleted. Ask Vin." }
  Remove-Item -LiteralPath $Root -Recurse -Force
  Say 'Clearslip is gone from this PC.'
}

# One at a time: the daily check and a double-click would undo each other's work. A file only one of them can have open;
# Windows closes and deletes it when this ends, however it ends.
$Turn = $null
function Wait-Turn {
  $file = Join-Path ([IO.Path]::GetTempPath()) 'clearslip-setup.lock'
  for ($tries = 0; $tries -lt 120; $tries++) {
    try { return New-Object IO.FileStream($file, 'OpenOrCreate', 'ReadWrite', 'None', 8, 'DeleteOnClose') }
    catch { Start-Sleep -Milliseconds 500 }
  }
  throw 'Another Clearslip window or its daily check is still busy. Close it, or try again in a few minutes.'
}

$code = 0
try {
  $Turn = Wait-Turn
  switch ($Action) {
    'install' { Invoke-Install }
    'update' { Say (Update-Clearslip) }
    'uninstall' { Invoke-Uninstall }
    'daily' {
      # No window to read, so the last result is kept in one small file, for "why didn't it update?".
      $result = try { Update-Clearslip } catch { $code = 1; $_.Exception.Message }
      if (Test-Path -LiteralPath $Root) { [IO.File]::WriteAllText((Join-Path $Root 'last-check.txt'), "$(Get-Date -Format 'yyyy-MM-dd HH:mm')  $result") }
    }
  }
}
catch {
  $code = 1
  Say
  Say "It did not work: $($_.Exception.Message)"
}
if ($Turn) { $Turn.Dispose() } # before the window waits for its Enter
if ($Action -ne 'daily') { Say; Wait-Enter 'Press Enter to close this window' }
exit $code
