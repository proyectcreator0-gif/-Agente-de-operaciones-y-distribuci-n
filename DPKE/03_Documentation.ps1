param([string]$ProjectRoot = (Get-Location).Path)
. "$PSScriptRoot\_Common.ps1"
$ProjectRoot = Resolve-ProjectRoot $ProjectRoot

Write-Step "03 - Extrayendo documentación"
$meta = Read-Metadata $ProjectRoot
$files = Get-ProjectFiles $ProjectRoot | Where-Object { $_.Extension.ToLower() -in '.md', '.docx', '.txt' }

$docSummaries = [ordered]@{}
foreach ($f in $files) {
    $rel = $f.FullName.Substring($ProjectRoot.Length).TrimStart('\', '/')
    $text = Get-TextFromFile $f.FullName

    $headings = @()
    if ($f.Extension.ToLower() -eq '.md') {
        $headings = [regex]::Matches($text, '(?m)^#{1,3}\s+(.+)$') | ForEach-Object { $_.Groups[1].Value.Trim() }
    }

    $excerpt = if ($text.Length -gt 400) { $text.Substring(0, 400) + "..." } else { $text }
    $docSummaries[$rel] = [ordered]@{ headings = @($headings); excerpt = $excerpt }
}

$flags = [ordered]@{
    has_readme               = [bool]($files | Where-Object { $_.Name -match '^(README|LEEME)' })
    has_installation_guide   = [bool]($files | Where-Object { $_.Name -match 'INSTAL' })
    has_license               = [bool]($files | Where-Object { $_.Name -match 'LICEN' })
    has_delivery_instructions = [bool]($files | Where-Object { $_.Name -match 'ENTREGA|BIENVENIDA|DELIVERY' })
}

$meta.documentation = [ordered]@{
    files_found = @($files.Name)
    flags       = $flags
    summaries   = $docSummaries
}

Save-Metadata $ProjectRoot $meta
Write-Done "$($files.Count) documentos analizados"
