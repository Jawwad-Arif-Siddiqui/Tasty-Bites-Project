@echo off
REM Starts Tasty Bites on Windows. Double-click this file.
cd /d "%~dp0backend"
py -m pip install -r requirements.txt
py app.py
pause
