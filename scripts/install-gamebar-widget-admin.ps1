param(
  [string]$PackageDir
)

$ErrorActionPreference = "Stop"

if (-not $PackageDir) {
  $PackageDir = Join-Path (Split-Path -Parent $PSScriptRoot) "gamebar-widget\AppPackages\XiaoBenBenGameBar_1.0.0.0_x64_Debug_Test"
}

$packageDirPath = Resolve-Path $PackageDir
$msix = Join-Path $packageDirPath "XiaoBenBenGameBar_1.0.0.0_x64_Debug.msix"
$cert = Join-Path $packageDirPath "XiaoBenBenGameBar_1.0.0.0_x64_Debug.cer"
$dependencyDir = Join-Path $packageDirPath "Dependencies\x64"
$log = Join-Path $env:TEMP "xiaobenben-gamebar-install.log"

"[$(Get-Date -Format o)] Installing XiaoBenBen Game Bar widget" | Set-Content -Path $log -Encoding UTF8

if (-not (Test-Path $msix)) {
  throw "MSIX not found: $msix"
}

if (-not (Test-Path $cert)) {
  throw "Certificate not found: $cert"
}

certutil.exe -addstore Root $cert | Add-Content -Path $log -Encoding UTF8
certutil.exe -addstore TrustedPeople $cert | Add-Content -Path $log -Encoding UTF8

$existing = Get-AppxPackage -Name XiaoBenBen.GameBarWidget -ErrorAction SilentlyContinue
if ($existing) {
  Remove-AppxPackage -Package $existing.PackageFullName -ErrorAction SilentlyContinue
}

$deps = @()
if (Test-Path $dependencyDir) {
  $deps = Get-ChildItem -Path $dependencyDir -Filter *.appx | Select-Object -ExpandProperty FullName
}

if ($deps.Count -gt 0) {
  Add-AppxPackage -Path $msix -DependencyPath $deps -ForceApplicationShutdown -ErrorAction Stop
} else {
  Add-AppxPackage -Path $msix -ForceApplicationShutdown -ErrorAction Stop
}

Get-Process | Where-Object { $_.ProcessName -match "GameBar|XboxPcAppFT" } | Stop-Process -Force -ErrorAction SilentlyContinue

$pkg = Get-AppxPackage -Name XiaoBenBen.GameBarWidget -ErrorAction Stop
"Installed: $($pkg.PackageFullName)" | Add-Content -Path $log -Encoding UTF8
"InstallLocation: $($pkg.InstallLocation)" | Add-Content -Path $log -Encoding UTF8
