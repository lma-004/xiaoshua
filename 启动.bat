@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo 没有检测到 Node.js，请先到 https://nodejs.org 安装 LTS 版本。
  pause
  exit /b 1
)
if not exist "node_modules\electron" (
  echo 首次运行，正在安装依赖，请稍候……
  call npm install
  if errorlevel 1 (
    echo 依赖安装失败，请检查网络；也可以先执行 npm config set registry https://registry.npmmirror.com 再重试。
    pause
    exit /b 1
  )
)
call npm start
