# Lanceur Windows de Task : reconstruit seulement si les sources ont changé, puis démarre l'application.
# Utilisé par le raccourci créé par create-shortcuts.ps1. Ne pas lancer de build par défaut : `npm run start`
# sert le dernier build présent dans out/.
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Set-Location $repo
$Host.UI.RawUI.WindowTitle = 'Task'

# Fichiers qui influencent le build (les tests sont exclus).
$inputs = @(
  Get-ChildItem -Path 'src' -Recurse -File | Where-Object { $_.Name -notmatch '\.test\.' }
  Get-Item -Path 'package.json', 'package-lock.json', 'electron.vite.config.ts', 'tsconfig*.json' -ErrorAction SilentlyContinue
)
$latestSource = ($inputs | Measure-Object -Property LastWriteTime -Maximum).Maximum

$marker = Join-Path $repo 'out\main\index.js'
$needsBuild = -not (Test-Path $marker) -or ($latestSource -gt (Get-Item $marker).LastWriteTime)

if ($needsBuild) {
  Write-Host "Changements détectés (dernier : $latestSource) : build en cours..." -ForegroundColor Yellow
  npm run build
  if ($LASTEXITCODE -ne 0) {
    Write-Host "`nLe build a échoué. Appuie sur Entrée pour fermer." -ForegroundColor Red
    [void](Read-Host)
    exit $LASTEXITCODE
  }
} else {
  Write-Host 'Build à jour, lancement direct.' -ForegroundColor Green
}

# Réduit la console pendant que l'application tourne.
Add-Type -Namespace Win32 -Name Console -MemberDefinition @'
[DllImport("kernel32.dll")] public static extern System.IntPtr GetConsoleWindow();
[DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr hWnd, int nCmdShow);
'@
[void][Win32.Console]::ShowWindow([Win32.Console]::GetConsoleWindow(), 6)

npm run start
