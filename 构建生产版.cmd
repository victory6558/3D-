@echo off
cd /d "%~dp0"
set NODE_EXE=D:\Node\node.exe
if not exist "%NODE_EXE%" set NODE_EXE=node
"%NODE_EXE%" "node_modules\vite\bin\vite.js" build
echo.
echo Build finished: %~dp0dist
pause
