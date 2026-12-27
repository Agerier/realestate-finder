@echo off
cd /d "%~dp0"
start "" /min cmd /c "ping -n 3 127.0.0.1 >nul & explorer http://localhost:8765"
python -X utf8 server.py
pause
