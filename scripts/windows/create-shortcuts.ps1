# Crée un raccourci « Task » sur le Bureau et, si demandé, au démarrage de Windows.
# Usage (depuis la racine du dépôt) :
#   powershell -ExecutionPolicy Bypass -File scripts\windows\create-shortcuts.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\windows\create-shortcuts.ps1 -Startup
[CmdletBinding()]
param(
  [switch]$Startup,
  [switch]$NoDesktop
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$launcher = Join-Path $PSScriptRoot 'launch.ps1'
$iconDir = Join-Path $env:LOCALAPPDATA 'Task'
New-Item -ItemType Directory -Force $iconDir | Out-Null

# Icône .ico générée à partir de build/icon.png (le PNG est déjà produit par `npm run icons`).
$png = Join-Path $repo 'build\icon.png'
if (-not (Test-Path $png)) { throw "Icône introuvable : $png (lancer npm run icons)." }
Add-Type -AssemblyName System.Drawing
$src = [System.Drawing.Image]::FromFile($png)
$bmp = New-Object System.Drawing.Bitmap 256, 256
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.InterpolationMode = 'HighQualityBicubic'
$g.DrawImage($src, 0, 0, 256, 256)
$g.Dispose(); $src.Dispose()
$ms = New-Object System.IO.MemoryStream
$bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
$pngBytes = $ms.ToArray()
$ico = Join-Path $iconDir 'task.ico'
$fs = [System.IO.File]::Create($ico)
$w = New-Object System.IO.BinaryWriter $fs
$w.Write([UInt16]0); $w.Write([UInt16]1); $w.Write([UInt16]1)
$w.Write([Byte]0); $w.Write([Byte]0); $w.Write([Byte]0); $w.Write([Byte]0)
$w.Write([UInt16]1); $w.Write([UInt16]32); $w.Write([UInt32]$pngBytes.Length); $w.Write([UInt32]22)
$w.Write($pngBytes)
$w.Close(); $fs.Close()

$shell = New-Object -ComObject WScript.Shell
function New-TaskShortcut([string]$path) {
  $link = $shell.CreateShortcut($path)
  $link.TargetPath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
  $link.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$launcher`""
  $link.WorkingDirectory = $repo
  $link.WindowStyle = 1
  $link.IconLocation = "$ico,0"
  $link.Description = 'Lance Task (build si nécessaire, puis npm run start)'
  $link.Save()
  Write-Host "Raccourci créé : $path"
}

if (-not $NoDesktop) {
  New-TaskShortcut (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Task.lnk')
}
if ($Startup) {
  New-TaskShortcut (Join-Path ([Environment]::GetFolderPath('Startup')) 'Task.lnk')
}
