@echo off
rem Builds (or rebuilds) your personal Clearslip from this folder. Double-click to run. Sends nothing anywhere
rem except git pull from your own GitHub repo and npm downloading the build tools listed in package-lock.json.
setlocal
cd /d "%~dp0"
echo Clearslip: building your personal copy...
echo.

where fnm >nul 2>nul && (
  for /f "tokens=*" %%i in ('fnm env --use-on-cd --shell cmd') do call %%i
  fnm use 24 >nul 2>nul
)
where node >nul 2>nul || (
  echo Node.js is not installed. Install Node 24 from https://nodejs.org and double-click this file again.
  goto :fail
)
for /f "tokens=1 delims=v." %%v in ('node -v') do set NODE_MAJOR=%%v
if %NODE_MAJOR% LSS 24 (
  echo Clearslip needs Node 24 or newer. This PC has:
  node -v
  goto :fail
)

where git >nul 2>nul && (
  git pull --ff-only || echo Could not fetch the latest version from GitHub, so this builds what is already here.
)

call npm ci --ignore-scripts --no-audit --no-fund || goto :fail
if /i "%~1"=="strong" (
  call npm run build -- --strong || goto :fail
) else (
  call npm run build || goto :fail
)

echo.
echo Done. Clearslip is built in:
echo   %~dp0dist
echo.
echo First time: in Chrome open chrome://extensions, turn on Developer mode (top right),
echo press "Load unpacked" and pick the dist folder above.
echo After an update there is nothing to do: Clearslip switches to the new build within a few minutes.
echo In a hurry: press the round reload arrow on it in chrome://extensions.
start "" chrome "chrome://extensions" >nul 2>nul
pause
exit /b 0

:fail
echo.
echo The build stopped, so nothing in Chrome changed. Your current Clearslip keeps working.
pause
exit /b 1
