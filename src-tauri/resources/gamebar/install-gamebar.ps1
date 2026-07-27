param()

$ErrorActionPreference = "Stop"
$packageName = "XiaoBenBen.GameBarWidget"
$packagePath = Join-Path $PSScriptRoot "XiaoBenBenGameBar_1.0.0.0_x64.msix"
$certificatePath = Join-Path $PSScriptRoot "XiaoBenBenGameBar.cer"
$dependencyDir = Join-Path $PSScriptRoot "dependencies"
$logPath = Join-Path $env:LOCALAPPDATA "XiaoBenBen\gamebar-install.log"

New-Item -ItemType Directory -Path (Split-Path -Parent $logPath) -Force | Out-Null
"[$(Get-Date -Format o)] Installing Game Bar widget" | Set-Content -LiteralPath $logPath -Encoding utf8

if (!(Test-Path -LiteralPath $packagePath)) {
  throw "Game Bar package not found: $packagePath"
}
if (!(Test-Path -LiteralPath $certificatePath)) {
  throw "Game Bar certificate not found: $certificatePath"
}

& certutil.exe -user -addstore TrustedPeople $certificatePath 2>&1 |
  Add-Content -LiteralPath $logPath -Encoding utf8
if ($LASTEXITCODE -ne 0) {
  throw "Unable to trust the Game Bar package certificate."
}

Get-AppxPackage -Name $packageName -ErrorAction SilentlyContinue |
  Remove-AppxPackage -ErrorAction SilentlyContinue

$dependencies = @()
if (Test-Path -LiteralPath $dependencyDir) {
  $dependencies = @(Get-ChildItem -LiteralPath $dependencyDir -Filter *.appx |
    Select-Object -ExpandProperty FullName)
}

if ($dependencies.Count -gt 0) {
  Add-AppxPackage -Path $packagePath -DependencyPath $dependencies -ForceApplicationShutdown
} else {
  Add-AppxPackage -Path $packagePath -ForceApplicationShutdown
}

$package = Get-AppxPackage -Name $packageName -ErrorAction Stop
"Installed: $($package.PackageFullName)" | Add-Content -LiteralPath $logPath -Encoding utf8
