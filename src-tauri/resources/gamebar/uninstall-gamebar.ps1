param()

$ErrorActionPreference = "SilentlyContinue"
$packageName = "XiaoBenBen.GameBarWidget"
$certificatePath = Join-Path $PSScriptRoot "XiaoBenBenGameBar.cer"

Get-AppxPackage -Name $packageName |
  Remove-AppxPackage -ErrorAction SilentlyContinue

if (Test-Path -LiteralPath $certificatePath) {
  $certificate = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new($certificatePath)
  & certutil.exe -user -delstore TrustedPeople $certificate.Thumbprint | Out-Null
}
