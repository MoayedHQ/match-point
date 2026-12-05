@echo off
cd /d "%~dp0"

if not exist cfg\secrets.cfg (
    echo cfg\secrets.cfg is missing. Create it and fill it in. See CONFIG.md.
    pause
    exit /b 1
)

if not exist FXServer\FXServer.exe (
    echo FXServer\FXServer.exe is missing. Extract the FiveM server artifacts into the FXServer folder.
    pause
    exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0resources\[matchpoint]\[core]\mp_base\server\boot\.dbinit.ps1"

FXServer\FXServer.exe +set onesync on +exec cfg/server.cfg
pause
