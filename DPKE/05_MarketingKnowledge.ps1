param([string]$ProjectRoot = (Get-Location).Path)
. "$PSScriptRoot\_Common.ps1"
$ProjectRoot = Resolve-ProjectRoot $ProjectRoot

Write-Step "05 - Extrayendo conocimiento de marketing"
$meta = Read-Metadata $ProjectRoot
$files = Get-ProjectFiles $ProjectRoot | Where-Object { $_.Name -match 'Venta|Marketing|Posicionamiento|Pricing|Copy|Oferta' }

$excerpts = @()
$strengths = @()
foreach ($f in $files) {
    $text = Get-TextFromFile $f.FullName
    if (-not $text) { continue }

    $rel = $f.FullName.Substring($ProjectRoot.Length).TrimStart('\', '/')
    $excerptText = if ($text.Length -gt 600) { $text.Substring(0, 600) + "..." } else { $text }
    $excerpts += [ordered]@{ source = $rel; excerpt = $excerptText }

    $bullets = [regex]::Matches($excerptText, '(?m)^[\-\*•]\s+(.+)$') | ForEach-Object { $_.Groups[1].Value.Trim() }
    $strengths += $bullets
}

$existingAudience = ""
$existingPositioning = ""
if ($meta.Contains('marketing') -and $meta.marketing) {
    if ($meta.marketing.Contains('target_audience')) { $existingAudience = $meta.marketing.target_audience }
    if ($meta.marketing.Contains('positioning_notes')) { $existingPositioning = $meta.marketing.positioning_notes }
}

$meta.marketing = [ordered]@{
    source_files        = @($files.Name)
    raw_excerpts         = $excerpts
    detected_strengths   = @($strengths | Select-Object -Unique)
    target_audience      = $existingAudience
    positioning_notes    = $existingPositioning
}

Save-Metadata $ProjectRoot $meta
Write-Done "$($files.Count) fuentes analizadas, $($meta.marketing.detected_strengths.Count) fortalezas detectadas"
