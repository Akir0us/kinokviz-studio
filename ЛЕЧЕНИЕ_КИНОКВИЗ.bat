@echo off
chcp 65001 >nul
setlocal
set "ROOT=%~dp0"
pushd "%ROOT%"
if exist "КИНОКВИЗ.exe" (
    start "" "КИНОКВИЗ.exe" --doctor
    popd
    exit /b 0
)
where node >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    start "" /b node "server.js" --doctor
    popd
    exit /b 0
)
start "" "doctor.html"
popd
exit /b 0
