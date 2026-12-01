# 在桌面创建「流程待办栏」快捷方式，双击直接启动（不经过 pnpm）
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$exe = Join-Path $root "node_modules\electron\dist\electron.exe"

if (-not (Test-Path $exe)) {
  Write-Host "找不到 Electron：$exe"
  Write-Host "请先在项目目录运行：pnpm install"
  exit 1
}

$desktop = [Environment]::GetFolderPath("Desktop")
$lnkPath = Join-Path $desktop "流程待办栏.lnk"

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($lnkPath)
$shortcut.TargetPath = $exe
$shortcut.Arguments = ". --no-sandbox"
$shortcut.WorkingDirectory = $root
$shortcut.IconLocation = "$exe,0"
$shortcut.Description = "流程待办栏 - 本地流程执行与证据留存"
$shortcut.Save()

Write-Host "已创建快捷方式：$lnkPath"
Write-Host "目标：$exe . --no-sandbox"
