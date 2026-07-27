param(
  [string]$Configuration = "Release",
  [string]$Platform = "x64"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$project = Join-Path $root "gamebar-widget\XiaoBenBenGameBar.csproj"
$packageOutput = Join-Path $root "gamebar-widget\AppPackages\Unified"
$resourceDir = Join-Path $root "src-tauri\resources\gamebar"
$dependencyOutput = Join-Path $resourceDir "dependencies"
$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"

$vsPath = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Workload.Universal -property installationPath
if (!$vsPath) {
  throw "Visual Studio UWP workload not found."
}

$msbuild = Join-Path $vsPath "MSBuild\Current\Bin\MSBuild.exe"
& $msbuild $project /restore /m /p:Configuration=$Configuration /p:Platform=$Platform `
  /p:AppxBundle=Never /p:UapAppxPackageBuildMode=SideloadOnly `
  /p:AppxPackageDir="$packageOutput\" /p:GenerateAppxPackageOnBuild=true `
  /p:AppxPackageSigningEnabled=false
if ($LASTEXITCODE -ne 0) {
  throw "Game Bar package build failed."
}

$package = Get-ChildItem -Path $packageOutput -Recurse -Filter *.msix |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1
$certificate = Get-ChildItem Cert:\CurrentUser\My |
  Where-Object { $_.Subject -eq "CN=XiaoBenBen" -and $_.HasPrivateKey } |
  Sort-Object NotAfter -Descending |
  Select-Object -First 1
$signTool = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin" -Recurse -Filter signtool.exe |
  Where-Object FullName -Match "\\x64\\signtool.exe$" |
  Sort-Object FullName -Descending |
  Select-Object -First 1

if (!$package -or !$certificate -or !$signTool) {
  throw "Game Bar signing inputs are incomplete."
}

& $signTool.FullName sign /fd SHA256 /sha1 $certificate.Thumbprint /s My $package.FullName
if ($LASTEXITCODE -ne 0) {
  throw "Game Bar package signing failed."
}

New-Item -ItemType Directory -Path $resourceDir -Force | Out-Null
New-Item -ItemType Directory -Path $dependencyOutput -Force | Out-Null
Copy-Item -LiteralPath $package.FullName -Destination (Join-Path $resourceDir "XiaoBenBenGameBar_1.0.0.0_x64.msix") -Force
Export-Certificate -Cert $certificate -FilePath (Join-Path $resourceDir "XiaoBenBenGameBar.cer") -Force | Out-Null

$packageDir = Split-Path -Parent $package.FullName
Get-ChildItem -Path (Join-Path $packageDir "Dependencies\$Platform") -Filter *.appx |
  ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $dependencyOutput $_.Name) -Force
  }

Write-Host "Prepared Game Bar installer resources: $resourceDir"
