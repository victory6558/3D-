# 把 dist 全部文件嵌进一个 exe，产出一个双击即用的便携版
# 用法：在项目根目录执行  powershell -ExecutionPolicy Bypass -File pack\build-exe.ps1
#      加 -SkipBuild 可跳过 vite build，直接拿现有 dist 打包

param([switch]$SkipBuild)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$distDir = Join-Path $root 'dist'
$packDir = Join-Path $root 'pack'
$outDir = Join-Path $root '发布'
$exeName = '圣诞树-极光夜.exe'
$outExe = Join-Path $outDir $exeName
$csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'

if (-not (Test-Path -LiteralPath $csc)) {
  throw "找不到系统自带的 C# 编译器：$csc（需要 .NET Framework 4.x，Win10/11 默认都有）"
}

if (-not $SkipBuild) {
  Write-Host '[1/4] 构建前端产物...' -ForegroundColor Cyan
  $env:npm_config_cache = Join-Path $root '.npm-cache'
  & D:\Node\node.exe D:\Node\node_modules\npm\bin\npm-cli.js run build
  if ($LASTEXITCODE -ne 0) { throw 'vite build 失败' }
} else {
  Write-Host '[1/4] 跳过构建，使用现有 dist' -ForegroundColor DarkGray
}

if (-not (Test-Path -LiteralPath $distDir)) { throw "dist 目录不存在：$distDir" }

# ---------- 程序图标 ----------
Write-Host '[2/4] 生成程序图标...' -ForegroundColor Cyan
$icoPath = Join-Path $packDir 'app.ico'
Add-Type -AssemblyName System.Drawing

$bmp = New-Object System.Drawing.Bitmap 64, 64
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.Clear([System.Drawing.Color]::Transparent)

$treeBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 28, 138, 88))
$pts = @(
  (New-Object System.Drawing.Point 32, 10),
  (New-Object System.Drawing.Point 60, 56),
  (New-Object System.Drawing.Point 4, 56)
)
$g.FillPolygon($treeBrush, $pts)

$trunkBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 92, 62, 36))
$g.FillRectangle($trunkBrush, 27, 54, 10, 8)

$starBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 255, 214, 130))
$g.FillEllipse($starBrush, 25, 0, 15, 15)

$g.Dispose()
$icon = [System.Drawing.Icon]::FromHandle($bmp.GetHicon())
$fs = [System.IO.File]::Create($icoPath)
$icon.Save($fs)
$fs.Close()
$bmp.Dispose()
$treeBrush.Dispose(); $trunkBrush.Dispose(); $starBrush.Dispose()

# ---------- 收集资源 ----------
Write-Host '[3/4] 收集 dist 资源...' -ForegroundColor Cyan
$files = Get-ChildItem -LiteralPath $distDir -Recurse -File
if ($files.Count -eq 0) { throw 'dist 里没有文件' }

$resArgs = New-Object System.Collections.Generic.List[string]
$totalMb = 0
foreach ($f in $files) {
  $rel = $f.FullName.Substring($distDir.Length + 1).Replace('\', '/')
  $resName = 'res.' + $rel.Replace('/', '.')
  $resArgs.Add('/resource:' + $f.FullName + ',' + $resName)
  $totalMb += $f.Length / 1MB
}
Write-Host ("      共 {0} 个文件，{1:N1} MB" -f $files.Count, $totalMb) -ForegroundColor DarkGray

# ---------- 编译 ----------
Write-Host '[4/4] 编译单文件 exe...' -ForegroundColor Cyan
if (-not (Test-Path -LiteralPath $outDir)) { New-Item -ItemType Directory -Path $outDir | Out-Null }
if (Test-Path -LiteralPath $outExe) { Remove-Item -LiteralPath $outExe -Force }

$cscArgs = @(
  '/nologo',
  '/target:winexe',
  '/platform:anycpu',
  '/optimize+',
  '/codepage:65001',
  ('/out:' + $outExe),
  ('/win32icon:' + $icoPath),
  '/r:System.dll',
  '/r:System.Drawing.dll',
  '/r:System.Windows.Forms.dll',
  (Join-Path $packDir 'Program.cs')
) + $resArgs.ToArray()

& $csc $cscArgs
if ($LASTEXITCODE -ne 0) { throw 'C# 编译失败' }
if (-not (Test-Path -LiteralPath $outExe)) { throw '没有生成 exe' }

$sizeMb = (Get-Item -LiteralPath $outExe).Length / 1MB
Write-Host ''
Write-Host ("完成：{0}" -f $outExe) -ForegroundColor Green
Write-Host ("体积：{0:N1} MB" -f $sizeMb) -ForegroundColor Green
