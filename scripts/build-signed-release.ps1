param()

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$tauriDir = Join-Path $root "src-tauri"
$keyPath = Join-Path $env:USERPROFILE ".tauri\xiaobenben-updater.key"
$passwordPath = Join-Path $env:USERPROFILE ".tauri\xiaobenben-updater.password.dpapi"

if (!(Test-Path -LiteralPath $keyPath) -or !(Test-Path -LiteralPath $passwordPath)) {
  throw "Updater signing key or protected password is missing."
}

$protectedPassword = (Get-Content -LiteralPath $passwordPath -Raw).Trim()
$securePassword = ConvertTo-SecureString $protectedPassword
$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)

try {
  $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
  $env:TAURI_SIGNING_PRIVATE_KEY = Get-Content -LiteralPath $keyPath -Raw
  $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = $password

  Push-Location $tauriDir
  try {
    cargo tauri build
    if ($LASTEXITCODE -ne 0) {
      throw "Tauri release build failed."
    }
  } finally {
    Pop-Location
  }
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
  Remove-Variable password -ErrorAction SilentlyContinue
  Remove-Item Env:\TAURI_SIGNING_PRIVATE_KEY -ErrorAction SilentlyContinue
  Remove-Item Env:\TAURI_SIGNING_PRIVATE_KEY_PASSWORD -ErrorAction SilentlyContinue
}

Write-Host "Signed desktop installer and updater signature are ready."
