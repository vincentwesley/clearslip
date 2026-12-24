@echo off
rem Uninstall Clearslip. Double-click to run. The work is done by setup\clearslip.ps1, which you can read in Notepad.
set "CLEARSLIP=%~dp0setup\clearslip.ps1"
if not exist "%CLEARSLIP%" (
  echo Unzip Clearslip.zip first: right-click it, choose "Extract All", then run this file from the new folder.
  pause
  exit /b 1
)
cd /d "%TEMP%"
rem Started from PowerShell 7, Windows PowerShell would look for its own commands in the wrong place.
set "PSModulePath="
rem One line on purpose: Uninstall deletes the folder this file is in while it runs.
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%CLEARSLIP%" uninstall %* & exit /b
