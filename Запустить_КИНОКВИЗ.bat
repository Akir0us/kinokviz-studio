@echo off
chcp 65001 >nul
setlocal
set "ROOT=%~dp0"

if exist "%ROOT%КИНОКВИЗ.exe" (
    start "" "%ROOT%КИНОКВИЗ.exe" %*
    exit /b 0
)

where node >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    start "" /b node "%ROOT%server.js" %*
    exit /b 0
)

set "HTML_PATH=%ROOT%index.html"
set "HTML_URL=file:///%HTML_PATH:\=/%"
set "HTML_URL=%HTML_URL: =%%20%"
start "" "%HTML_URL%"
exit /b 0
