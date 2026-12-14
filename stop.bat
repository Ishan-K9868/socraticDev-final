@echo off
setlocal EnableExtensions DisableDelayedExpansion
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy\local.ps1" -Action stop %*
set "result=%ERRORLEVEL%"
if not "%result%"=="0" if "%~1"=="" if not defined CI pause
exit /b %result%
