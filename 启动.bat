@echo off
cd /d "%~dp0"
echo Starting local server at http://localhost:8000 ...
start "" /min cmd /c "python -m http.server 8000"
timeout /t 2 >nul
start "" "http://localhost:8000/index.html"
echo Server window is minimized in the taskbar. Close it to stop the server.
timeout /t 3 >nul
