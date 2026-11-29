@echo off
chcp 65001 >nul
title 圣诞树 · 本地服务
cd /d "%~dp0"

echo.
echo   正在启动本地预览服务...
echo   起来之后浏览器会自动打开 http://localhost:3000
echo   这个黑窗口就是服务本身，用完直接关掉窗口即可停止。
echo.

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1"

echo.
echo 脚本已结束。如果浏览器没有自动打开，把上面的提示截图发我。
pause >nul
