param([string]$ProjectRoot = (Get-Location).Path)
. "$PSScriptRoot\_Common.ps1"
$ProjectRoot = Resolve-ProjectRoot $ProjectRoot

Write-Step "07 - Calculando evidencia y completitud"
$meta = Read-Metadata $ProjectRoot

$docFlags = if ($meta.Contains('documentation')) { $meta.documentation.flags } else { [ordered]@{} }
$files = Get-ProjectFiles $ProjectRoot
$hasScreenshots = [bool]($files | Where-Object { $_.Extension.ToLower() -in '.png', '.jpg', '.jpeg' })
$hasVideo = [bool]($files | Where-Object { $_.Extension.ToLower() -in '.mp4', '.mov' })

$pricingDefined = $meta.Contains('pricing') -and $meta.pricing.Contains('usd') -and $meta.pricing.usd -gt 0 -and $meta.pricing.Contains('mxn') -and $meta.pricing.mxn -gt 0

$checklist = [ordered]@{
    readme                 = [bool]$docFlags['has_readme']
    installation_guide      = [bool]$docFlags['has_installation_guide']
    license                 = [bool]$docFlags['has_license']
    delivery_instructions   = [bool]$docFlags['has_delivery_instructions']
    screenshots              = $hasScreenshots
    demo_video                = $hasVideo
    pricing_defined_both_markets = $pricingDefined
    keywords_defined           = ($meta.keywords.Count -gt 0)
}

$total = $checklist.Keys.Count
$met = ($checklist.Values | Where-Object { $_ -eq $true }).Count
$percent = [math]::Round(($met / $total) * 100)
$missing = $checklist.Keys | Where-Object { -not $checklist[$_] }

$meta.evidence = [ordered]@{
    checklist               = $checklist
    completeness_percent     = $percent
    missing_items             = @($missing)
}

Save-Metadata $ProjectRoot $meta
Write-Done "Completitud: $percent% ($($missing.Count) pendientes)"
