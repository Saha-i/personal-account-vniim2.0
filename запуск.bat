@echo off
title Poverka LK
cd /d "%~dp0"

if exist "%~dp0poverka-lk.exe" (
  start "Poverka server" /min cmd /c ""%~dp0poverka-lk.exe""
  set "LAUNCH_MODE=portable"
) else (
  where node >nul 2>nul
  if errorlevel 1 (
    echo Не найден poverka-lk.exe и не установлен Node.js.
    echo Скопируйте poverka-lk.exe в эту папку или установите Node.js.
    pause
    exit /b 1
  )
  start "Poverka server" /min cmd /c "cd /d ""%~dp0"" && node server.js"
  set "LAUNCH_MODE=node"
)

set "SERVER_URL=http://127.0.0.1:3000"
for /l %%i in (1,1,15) do (
  powershell -NoProfile -ExecutionPolicy Bypass -Command "try { Invoke-WebRequest -UseBasicParsing -Uri '%SERVER_URL%' -TimeoutSec 1 | Out-Null; exit 0 } catch { exit 1 }" >nul 2>nul
  if not errorlevel 1 goto server_ready
  timeout /t 1 /nobreak >nul
)
echo Сервер не ответил на %SERVER_URL%.
echo Проверьте окно сервера для текста ошибки.
pause
exit /b 1

:server_ready
start "" "%SERVER_URL%"
echo.
if "%LAUNCH_MODE%"=="portable" echo Сервер запущен из автономного poverka-lk.exe. Node.js не требуется.
if "%LAUNCH_MODE%"=="node" echo Сервер запущен через установленный Node.js.
echo Остановить сервер можно закрытием его окна.
pause
