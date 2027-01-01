@echo off
rem Brings your own Clearslip up to date and builds it. Double-click to run. The work is done by scripts\update.ps1, which
rem you can read in Notepad; it also says what "update.cmd daily-on", "daily-off" and "strong" do.
set "CLEARSLIP=%~dp0scripts\update.ps1"
cd /d "%~dp0"
rem Started from PowerShell 7, Windows PowerShell would look for its own commands in the wrong place.
set "PSModulePath="
rem "(goto)" ends this file but not its last line: an update can replace this file while it runs, and Windows would
rem carry on reading somewhere in the middle of the new one.
(goto) 2>nul & powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%CLEARSLIP%" %*
