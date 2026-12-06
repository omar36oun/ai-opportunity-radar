@echo off
cd /d "%~dp0"
start "AI Product Hunter Server" cmd /k "node server.js"
timeout /t 2 >nul
start http://localhost:5050
npx --yes cloudflared tunnel --url http://localhost:5050
pause
