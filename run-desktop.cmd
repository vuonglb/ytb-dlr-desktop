@echo off
setlocal
cd /d "%~dp0"

set MODE=%~1
if "%MODE%"=="" set MODE=dev

set CORE_ROOT=%~dp0..\ytb-dlr-core

if not exist "%CORE_ROOT%\dist\index.js" (
  echo Building @vuonglb/audio-core...
  call npm --prefix "%CORE_ROOT%" install
  call npm --prefix "%CORE_ROOT%" run build
)

if not exist "node_modules\" (
  echo npm install in ytb-dlr-desktop...
  call npm install
)

if not exist "resources\bin\yt-dlp-dir\yt-dlp.exe" (
  echo prepare:bins...
  call npm run prepare:bins
)

if /I "%MODE%"=="prod" goto prod
if /I "%MODE%"=="start" goto prod

call npm run dev:desktop
goto :eof

:prod
call npm start