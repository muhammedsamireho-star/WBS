@echo off
title WBS Design - Windows EXE Builder
echo ============================================
echo   WBS Design - Build Windows EXE Installer
echo ============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed!
  echo Please install Node.js LTS from https://nodejs.org and run this file again.
  pause
  exit /b 1
)

echo [1/4] Installing project dependencies...
call npm install
if errorlevel 1 goto :error

echo.
echo [2/4] Building web assets for offline desktop use...
call npm run build
if errorlevel 1 goto :error

echo.
echo [3/4] Installing Electron packager tools...
call npm install --no-save electron electron-builder
if errorlevel 1 goto :error

echo.
echo [4/4] Packaging Windows .exe installer and portable app...
call npx electron-builder --win --config electron-builder.yml
if errorlevel 1 goto :error

echo.
echo ============================================
echo   SUCCESS! Your EXE files are inside: release\
echo ============================================
explorer release
pause
exit /b 0

:error
echo.
echo [FAILED] Build stopped due to an error above.
pause
exit /b 1
