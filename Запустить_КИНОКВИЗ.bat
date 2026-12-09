@echo off
chcp 65001 >nul
setlocal
set "ROOT=%~dp0"
pushd "%ROOT%"
if exist "КИНОКВИЗ.exe" (
    start "" "КИНОКВИЗ.exe" %*
    popd
    exit /b 0
)
where node >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    start "" /b node "server.js" %*
    popd
    exit /b 0
)
start "" "index.html"
popd
exit /b 0
