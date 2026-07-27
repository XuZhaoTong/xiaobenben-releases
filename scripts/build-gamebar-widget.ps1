param(
  [string]$Configuration = "Debug",
  [string]$Platform = "x64"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$project = Join-Path $root "gamebar-widget\XiaoBenBenGameBar.csproj"
$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"

if (!(Test-Path $project)) {
  throw "Game Bar widget project not found: $project"
}

if (!(Test-Path $vswhere)) {
  throw "Visual Studio Installer/vswhere not found. Install Visual Studio 2022 with Universal Windows Platform development."
}

$vsPath = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Workload.Universal -property installationPath
if (!$vsPath) {
  throw "Visual Studio UWP workload not found. Install 'Universal Windows Platform development'."
}

$msbuild = Join-Path $vsPath "MSBuild\Current\Bin\MSBuild.exe"
if (!(Test-Path $msbuild)) {
  throw "MSBuild not found: $msbuild"
}

& $msbuild $project /restore /p:Configuration=$Configuration /p:Platform=$Platform /p:AppxBundle=Never

$appx = Join-Path $root "gamebar-widget\bin\$Platform\$Configuration"
Write-Host "Built widget layout: $appx"
Write-Host "Deploy from Visual Studio, or try: Add-AppxPackage -Register `"$appx\AppxManifest.xml`""
