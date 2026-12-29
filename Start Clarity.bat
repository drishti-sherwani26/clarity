@echo off
setlocal
cd /d "%~dp0"

set "STARTED=0"

netstat -ano | findstr /r /c:":5000 .*LISTENING" >nul 2>&1
if %errorlevel%==0 (
    echo Backend is already running on port 5000. Reusing existing instance.
) else (
    echo Starting Clarity API on port 5000...
    start "Clarity API" /D "%~dp0" cmd /k npm run api
    set "STARTED=1"
)

netstat -ano | findstr /r /c:":5174 .*LISTENING" >nul 2>&1
if %errorlevel%==0 (
    echo Frontend is already running on port 5174. Reusing existing instance.
) else (
    echo Starting Clarity Frontend on port 5174...
    start "Clarity Frontend" /D "%~dp0" cmd /k npm run dev
    set "STARTED=1"
)

if "%STARTED%"=="0" goto Ready
echo Waiting for frontend on port 5174...
set "WAIT_COUNT=0"

:WaitLoop
netstat -ano | findstr /r /c:":5174 .*LISTENING" >nul 2>&1
if %errorlevel%==0 goto Ready
set /a "WAIT_COUNT+=1"
if %WAIT_COUNT% geq 30 goto Ready
timeout /t 1 /nobreak >nul
goto WaitLoop

:Ready
echo Opening http://localhost:5174...
start "" "http://localhost:5174"

endlocal
