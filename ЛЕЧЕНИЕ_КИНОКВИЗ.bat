@echo off
chcp 65001 >nul
setlocal
set "ROOT=%~dp0"

if exist "%ROOT%КИНОКВИЗ.exe" (
    start "" "%ROOT%КИНОКВИЗ.exe" --doctor
    exit /b 0
)

where node >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    start "" /b node "%ROOT%server.js" --doctor
    exit /b 0
)

start "" "%ROOT%doctor.html"
exit /b 0
