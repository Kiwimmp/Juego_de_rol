<#
.SYNOPSIS
  将 assets/libresprite/ 下修改过的所有 .ase 分层源文件批量导出为游戏内 PNG 素材。
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts/export-libresprite.ps1
  或直接运行：npm run art:export
#>
param(
  [string]$LibreSpriteExe = 'D:\Descargas\libresprite-v1.3-windows-x86_64\libresprite.exe',
  [string]$Filter = '.*'
)

$ErrorActionPreference = 'Stop'
$env:APPDATA=$env:TEMP  # Keep batch export isolated from the editor profile.
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if (-not (Test-Path $LibreSpriteExe)) {
  $cmd = Get-Command libresprite -ErrorAction SilentlyContinue
  if ($cmd) { $LibreSpriteExe = $cmd.Source }
  else { throw "未找到 LibreSprite 可执行文件，请通过 -LibreSpriteExe 参数指定路径。" }
}

$enemySpriteAlias = @{
  vanguard  = 'enemy_boar'
  bruiser   = 'enemy_goblin'
  assassin  = 'enemy_wolf'
  caster    = 'enemy_treant'
  healer    = 'enemy_slime'
  commander = 'enemy_skeleton'
}

$aseFiles = Get-ChildItem -Path 'assets/libresprite' -Filter '*.ase' -Recurse |
  Where-Object { $_.Name -notlike '_*' -and $_.BaseName -match $Filter }

$count = 0
foreach ($f in $aseFiles) {
  $category = $f.Directory.Name
  $baseName = $f.BaseName
  $pixelOut = Join-Path "assets/pixel/$category" "$baseName.png"
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $pixelOut) | Out-Null

  if ($category -eq 'fx') {
    $argsList = @('-b', ('"'+$f.FullName+'"'), '--sheet', $pixelOut, '--data', "assets/pixel/fx/$baseName.json", '--format','json-array')
  } else {
    $argsList = @('-b', ('"'+$f.FullName+'"'), '--save-as', $pixelOut)
  }
  $p = Start-Process -FilePath $LibreSpriteExe -ArgumentList $argsList -Wait -PassThru -WindowStyle Hidden
  if ($p.ExitCode -ne 0 -or !(Test-Path -LiteralPath $pixelOut)) { throw "导出失败：$($f.FullName)" }
  $count++

  # 同步导出桌面版 assets/sprites/ 副本
  if ($category -eq 'heroes') {
    Copy-Item -Force $pixelOut (Join-Path 'assets/sprites' "hero_$baseName.png")
  } elseif ($category -eq 'enemies' -and $enemySpriteAlias.ContainsKey($baseName)) {
    Copy-Item -Force $pixelOut (Join-Path 'assets/sprites' "$($enemySpriteAlias[$baseName]).png")
  }
}

& "$PSScriptRoot/export-field-art.ps1"
Write-Output "✅ 已通过 LibreSprite 批量导出 $count 个分层 .ase 素材至 assets/pixel/ 与 assets/sprites/！"
