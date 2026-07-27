param(
  [Parameter(Mandatory = $true)]
  [string]$Version,
  [string]$Repository = "XuZhaoTong/xiaobenben-releases",
  [switch]$ValidateOnly
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$releaseDir = Join-Path $root "release\v$Version"
$assetName = "xiaobenben_$($Version)_x64-setup.exe"
$assets = @(
  (Join-Path $releaseDir $assetName),
  (Join-Path $releaseDir "$assetName.sig"),
  (Join-Path $releaseDir "latest.json"),
  (Join-Path $releaseDir "SHA256SUMS.txt")
)
$notes = Join-Path $releaseDir "RELEASE_NOTES.md"
$tag = "v$Version"

if (!(Get-Command gh -ErrorAction SilentlyContinue)) {
  throw "GitHub CLI (gh) is not installed."
}

foreach ($asset in $assets) {
  if (!(Test-Path -LiteralPath $asset)) {
    throw "Release asset is missing: $asset"
  }
}
if (!(Test-Path -LiteralPath $notes)) {
  throw "Release notes are missing: $notes"
}

& gh auth status
if ($LASTEXITCODE -ne 0) {
  throw "GitHub CLI is not authenticated."
}

if ($ValidateOnly) {
  Write-Host "Release assets and GitHub authentication are ready for $tag."
  return
}

& gh release view $tag --repo $Repository *> $null
if ($LASTEXITCODE -eq 0) {
  & gh release upload $tag @assets --repo $Repository --clobber
  if ($LASTEXITCODE -ne 0) {
    throw "Failed to upload release assets."
  }
  & gh release edit $tag --repo $Repository --notes-file $notes --title "小本本 $Version"
} else {
  & gh release create $tag @assets --repo $Repository --title "小本本 $Version" --notes-file $notes
}

if ($LASTEXITCODE -ne 0) {
  throw "Failed to publish GitHub Release."
}

Write-Host "Published GitHub Release: https://github.com/$Repository/releases/tag/$tag"
