param([string]$ProjectRoot = (Get-Location).Path)
. "$PSScriptRoot\_Common.ps1"
$ProjectRoot = Resolve-ProjectRoot $ProjectRoot

Write-Step "02 - Escaneando el árbol completo de archivos"
$meta = Read-Metadata $ProjectRoot
$files = Get-ProjectFiles $ProjectRoot

$extCounts = [ordered]@{}
$totalSize = 0
$tree = @()

foreach ($f in $files) {
    $ext = if ($f.Extension) { $f.Extension.ToLower() } else { '(sin extensión)' }
    if (-not $extCounts.Contains($ext)) { $extCounts[$ext] = 0 }
    $extCounts[$ext]++
    $totalSize += $f.Length

    $rel = $f.FullName.Substring($ProjectRoot.Length).TrimStart('\', '/')
    $tree += [ordered]@{ path = $rel; size_kb = [math]::Round($f.Length / 1KB, 1) }
}

# El árbol completo real siempre se calcula; se trunca solo lo que se
# guarda en el JSON para no disparar el tamaño del archivo sin límite.
$treeToStore = $tree | Select-Object -First 300
$truncated = $tree.Count -gt 300

$entryPoints = $files | Where-Object { $_.Name -match '^(README|LEEME|GUIA|INDEX)' } | ForEach-Object {
    $_.FullName.Substring($ProjectRoot.Length).TrimStart('\', '/')
}

$meta.structure = [ordered]@{
    file_count      = $files.Count
    total_size_kb   = [math]::Round($totalSize / 1KB, 1)
    extensions      = $extCounts
    entry_points    = @($entryPoints)
    tree            = @($treeToStore)
    tree_truncated  = $truncated
    scanned_at      = (Get-Date).ToString("o")
}

Save-Metadata $ProjectRoot $meta
Write-Done "$($files.Count) archivos mapeados ($([math]::Round($totalSize / 1KB, 1)) KB)"
