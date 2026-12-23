@echo off
title EVE Fleet Loot ^& Market Dashboard
cd /d "%~dp0"

where py >nul 2>nul
if %ERRORLEVEL%==0 (
  py -3.14 app.py 2>nul || py -3 app.py
  goto :end
)

where python >nul 2>nul
if %ERRORLEVEL%==0 (
  python app.py
  goto :end
)

echo Python 3.14 wurde nicht gefunden. Bitte pruefe deine Python-Installation in PATH.
pause

:end
