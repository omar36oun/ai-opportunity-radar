@echo off
rem Starts the radar on http://127.0.0.1:5050 and opens it in the default browser.
cd /d "%~dp0.."
if not exist node_modules call npm install --omit=dev
start "" http://127.0.0.1:5050
node server.js
