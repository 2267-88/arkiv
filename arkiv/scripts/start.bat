@echo off
chcp 65001 >nul
cd /d "%~dp0.."
where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js 22+ not found. Please install it from https://nodejs.org/ and try again.
  pause
  exit /b 1
)
node "%~dp0launcher.cjs" start
