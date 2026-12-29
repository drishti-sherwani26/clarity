@echo off
setlocal

set "FOUND=0"

call :StopPort 5000
call :StopPort 5174

if "%FOUND%"=="0" (
    echo No Clarity processes found listening on ports 5000 or 5174.
) else (
    echo Done.
)

timeout /t 2 /nobreak >nul
endlocal
exit /b 0

:StopPort
set "PORT=%~1"
for /f "tokens=5" %%a in ('netstat -ano ^| findstr /r /c:":%PORT% .*LISTENING"') do (
    if not "%%a"=="0" (
        set "FOUND=1"
        tasklist /fi "PID eq %%a" /nh 2>nul | findstr /i "%%a" >nul
        if not errorlevel 1 (
            echo Stopping process %%a on port %PORT%...
            taskkill /PID %%a /T /F >nul 2>&1
        )
    )
)
exit /b 0
