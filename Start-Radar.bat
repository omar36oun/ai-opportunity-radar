@echo off
rem One-click start: installs dependencies on first run, starts the radar, begins collecting
rem from all sources, and opens the page. Close this window to stop the program.
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js 20 or newer is required: https://nodejs.org & pause & exit /b 1)
if not exist node_modules call npm install --omit=dev
set RADAR_REFRESH_ON_START=1
start "" http://127.0.0.1:5050
node server.js
pause
