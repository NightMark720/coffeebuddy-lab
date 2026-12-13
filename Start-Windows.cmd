@echo off
setlocal
pushd "%~dp0" || exit /b 1
py -3 -V >nul 2>&1
if not errorlevel 1 (
    py -3 server.py --open
) else (
    python server.py --open
)
if errorlevel 1 (
    echo Check Python 3 and the port. See README.md.
    pause
)
popd
