@echo off
setlocal
cd /d "%~dp0"
set "PROJECT_PYTHON=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
if exist ".venv\Scripts\python.exe" set "PROJECT_PYTHON=%CD%\.venv\Scripts\python.exe"
if not exist "%PROJECT_PYTHON%" (
    echo Python 3.12 not found. See README.md.
    goto fail
)
set "NUMBA_CACHE_DIR=%CD%\.u2net\numba"
title Remove BG Studio
if /i "%~1"=="--check" (
    "%PROJECT_PYTHON%" -m backend.launch --check
) else (
    "%PROJECT_PYTHON%" -m backend.launch
)
if errorlevel 1 goto fail
exit /b 0
:fail
if /i not "%~1"=="--check" pause
exit /b 1
