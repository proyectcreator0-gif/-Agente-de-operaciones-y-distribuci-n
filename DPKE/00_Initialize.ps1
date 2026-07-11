param([string]$ProjectRoot = (Get-Location).Path)
. "$PSScriptRoot\_Common.ps1"
$ProjectRoot = Resolve-ProjectRoot $ProjectRoot

Write-Step "00 - Inicializando metadata.json en $ProjectRoot"
$meta = Read-Metadata $ProjectRoot

if (-not $meta.Contains('identity')) { $meta.identity = [ordered]@{} }
if (-not $meta.identity.Contains('project_id') -or -not $meta.identity.project_id) {
    $meta.identity.project_id = [guid]::NewGuid().ToString()
}
$meta.identity.dpke_version = "1.0"
$meta.identity.initialized_at = (Get-Date).ToString("o")

if (-not $meta.title) { $meta.title = Split-Path $ProjectRoot -Leaf }
if ($null -eq $meta.keywords) { $meta.keywords = @() }

Save-Metadata $ProjectRoot $meta
Write-Done "metadata.json listo en $(Join-Path $ProjectRoot 'metadata.json')"
