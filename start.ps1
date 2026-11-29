# 一键启动：确保本地服务在跑，然后直接打开浏览器
# 被 启动.vbs / 启动.bat 调用；也可以右键“使用 PowerShell 运行”

param([switch]$NoOpen)

$ErrorActionPreference = 'Stop'

$root = $PSScriptRoot
$port = 3000
$url = "http://localhost:$port"
$nodeExe = 'D:\Node\node.exe'
$outLog = Join-Path $root '启动日志.txt'
$errLog = Join-Path $root '启动错误.txt'

function Show-Msg($text, $title, $icon) {
  try {
    Add-Type -AssemblyName PresentationFramework
    [System.Windows.MessageBox]::Show($text, $title, 'OK', $icon) | Out-Null
  } catch {
    Write-Host $text
  }
}

function Test-Port {
  try {
    $client = New-Object System.Net.Sockets.TcpClient
    $iar = $client.BeginConnect('127.0.0.1', $port, $null, $null)
    $ok = $iar.AsyncWaitHandle.WaitOne(700)
    if ($ok -and $client.Connected) { $client.Close(); return $true }
    $client.Close()
  } catch { }
  return $false
}

# 1) 服务已经在跑：直接开浏览器
if (Test-Port) {
  if (-not $NoOpen) { Start-Process $url }
  exit 0
}

# 2) 检查环境
if (-not (Test-Path -LiteralPath $nodeExe)) {
  Show-Msg "找不到 Node 程序：`n$nodeExe`n`n项目依赖 D 盘这个 Node，路径不对就起不来。" '圣诞树启动失败' 'Error'
  exit 1
}

$viteJs = Join-Path $root 'node_modules\vite\bin\vite.js'
if (-not (Test-Path -LiteralPath $viteJs)) {
  Show-Msg "找不到 vite（node_modules 可能被删了）：`n$viteJs`n`n在项目目录执行 npm install 可以恢复。" '圣诞树启动失败' 'Error'
  exit 1
}

# 3) 后台起服务（不显示黑窗口），日志落到项目里
Remove-Item -LiteralPath $outLog, $errLog -ErrorAction SilentlyContinue
$proc = Start-Process -FilePath $nodeExe `
  -ArgumentList 'node_modules\vite\bin\vite.js', '--port', $port, '--strictPort' `
  -WorkingDirectory $root `
  -WindowStyle Hidden `
  -RedirectStandardOutput $outLog `
  -RedirectStandardError $errLog `
  -PassThru

# 4) 最多等 60 秒
$started = $false
for ($i = 0; $i -lt 120; $i++) {
  if (Test-Port) { $started = $true; break }
  if ($proc.HasExited) { break }
  Start-Sleep -Milliseconds 500
}

if ($started) {
  if (-not $NoOpen) { Start-Process $url }
  exit 0
}

# 5) 失败：把现场情况告诉用户，不要把窗口一闪而过
$detail = ''
if ($proc.HasExited) { $detail += "服务进程已退出，退出码 $($proc.ExitCode)。`n" }
foreach ($f in @($errLog, $outLog)) {
  if (Test-Path -LiteralPath $f) {
    $tail = Get-Content -LiteralPath $f -Tail 20 -ErrorAction SilentlyContinue
    if ($tail) { $detail += "`n[$([System.IO.Path]::GetFileName($f))]`n" + ($tail -join "`n") }
  }
}
Show-Msg "本地服务没能在 60 秒内起来。`n`n$detail`n`n常见原因：3000 端口被别的程序占用（比如上次没关干净）。`n处理办法：关掉之前开的服务窗口，或在项目目录执行 npm run dev 看报错。" '圣诞树启动失败' 'Error'
exit 1
