param(
  [string]$Version = "0.4.0",
  [string]$Repository = "XuZhaoTong/xiaobenben-releases",
  [string]$Notes = "小本本更新"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$sourceDir = Join-Path $root "src-tauri\target\release\bundle\nsis"
$sourceInstaller = Join-Path $sourceDir "小本本_$($Version)_x64-setup.exe"
$sourceSignature = "$sourceInstaller.sig"

if (!(Test-Path $sourceInstaller)) {
  throw "Installer not found: $sourceInstaller"
}
if (!(Test-Path $sourceSignature)) {
  throw "Updater signature not found: $sourceSignature"
}

$releaseDir = Join-Path $root "release\v$Version"
New-Item -ItemType Directory -Path $releaseDir -Force | Out-Null

$assetName = "xiaobenben_$($Version)_x64-setup.exe"
$installer = Join-Path $releaseDir $assetName
$signaturePath = "$installer.sig"
Copy-Item -LiteralPath $sourceInstaller -Destination $installer -Force
Copy-Item -LiteralPath $sourceSignature -Destination $signaturePath -Force

$signature = (Get-Content -LiteralPath $signaturePath -Raw).Trim()
$downloadUrl = "https://github.com/$Repository/releases/download/v$Version/$assetName"
$latest = [ordered]@{
  version = $Version
  notes = $Notes
  pub_date = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
  platforms = [ordered]@{
    "windows-x86_64" = [ordered]@{
      signature = $signature
      url = $downloadUrl
    }
  }
}

$latest | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $releaseDir "latest.json") -Encoding utf8
$hash = (Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash
"$hash  $assetName" | Set-Content -LiteralPath (Join-Path $releaseDir "SHA256SUMS.txt") -Encoding ascii

@"
# 小本本 $Version

$Notes

- 安装包：$assetName
- 自动更新清单：latest.json
- 更新签名：$assetName.sig
- SHA256：$hash
"@ | Set-Content -LiteralPath (Join-Path $releaseDir "RELEASE_NOTES.md") -Encoding utf8

Write-Host "Prepared release: $releaseDir"
Write-Host "Updater endpoint: https://github.com/$Repository/releases/latest/download/latest.json"
