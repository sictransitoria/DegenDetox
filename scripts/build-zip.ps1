<#
  Degen Detox: build a Chrome Web Store upload zip.
  Usage (from anywhere):  powershell -ExecutionPolicy Bypass -File scripts\build-zip.ps1
  Output: dist-release\degen-detox-<version>.zip  (version read from manifest.json)
  Only extension runtime files are included (allowlist). Docs, scripts, and backups are left out.
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$manifestPath = Join-Path $root 'manifest.json'
$manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
$version = $manifest.version
if (-not $version) { throw 'manifest.json has no version.' }

# Allowlist: everything the extension needs at runtime, nothing else.
$include = @('manifest.json', '*.html', '*.js', '*.css', 'icons\*.png')
$files = foreach ($pattern in $include) { Get-ChildItem -Path (Join-Path $root $pattern) -File }
$files = $files | Sort-Object FullName -Unique

$outDir = Join-Path $root 'dist-release'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$zipPath = Join-Path $outDir "degen-detox-$version.zip"
if (Test-Path $zipPath) { Remove-Item $zipPath }

# Build with forward-slash entry names (Windows PowerShell's Compress-Archive can write backslashes,
# which the Chrome Web Store rejects).
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($zipPath, 'Create')
try {
  foreach ($f in $files) {
    $entry = $f.FullName.Substring($root.Length + 1).Replace('\', '/')
    [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $f.FullName, $entry, 'Optimal')
  }
} finally {
  $zip.Dispose()
}

$size = (Get-Item $zipPath).Length
Write-Host "Built $zipPath ($([math]::Round($size / 1KB, 1)) KB, $($files.Count) files, version $version)"
$files | ForEach-Object { Write-Host ('  ' + $_.FullName.Substring($root.Length + 1).Replace('\', '/')) }