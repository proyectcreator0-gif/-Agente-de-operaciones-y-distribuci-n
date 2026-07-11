param([string]$ProjectRoot = (Get-Location).Path)
. "$PSScriptRoot\_Common.ps1"
$ProjectRoot = Resolve-ProjectRoot $ProjectRoot

Write-Step "10 - Validando y exportando"
$meta = Read-Metadata $ProjectRoot

$required = @('title', 'description', 'keywords')
$missing = $required | Where-Object {
    $v = $meta[$_]
    (-not $v) -or ($v -is [array] -and $v.Count -eq 0) -or ($v -is [string] -and $v.Trim() -eq '')
}

$pricingOk = $meta.Contains('pricing') -and $meta.pricing.Contains('usd') -and $meta.pricing.usd -gt 0 -and $meta.pricing.Contains('mxn') -and $meta.pricing.mxn -gt 0
if (-not $pricingOk) { $missing += 'pricing.usd/pricing.mxn' }

# El contenido en inglés es obligatorio SOLO si vas a vender en el mercado
# USD (Gumroad). No se autogenera ni se traduce: tiene que ser nativo,
# escrito a mano en metadata.json. Si pricing.usd es 0, se omite esta
# validación porque ese producto no se va a listar en ese mercado.
$sellsInUsd = $meta.Contains('pricing') -and $meta.pricing.Contains('usd') -and $meta.pricing.usd -gt 0
if ($sellsInUsd) {
    if (-not $meta.title_en -or $meta.title_en.Trim() -eq '') { $missing += 'title_en' }
    if (-not $meta.description_en -or $meta.description_en.Trim() -eq '') { $missing += 'description_en' }
    if ($null -eq $meta.keywords_en -or $meta.keywords_en.Count -eq 0) { $missing += 'keywords_en' }
}

$ready = $missing.Count -eq 0

$meta.export = [ordered]@{
    schema_version              = "1.0"
    validated_at                  = (Get-Date).ToString("o")
    ready_for_release              = $ready
    missing_required_fields         = @($missing)
}

Save-Metadata $ProjectRoot $meta

$completeness = if ($meta.Contains('evidence')) { $meta.evidence.completeness_percent } else { 0 }
$missingItems = if ($meta.Contains('evidence')) { ($meta.evidence.missing_items -join ', ') } else { '' }
$priceRangeUsd = if ($meta.Contains('commercial')) { "`$$($meta.commercial.suggested_price_range_usd.min) - `$$($meta.commercial.suggested_price_range_usd.max) USD" } else { 'N/D' }
$priceRangeMxn = if ($meta.Contains('commercial')) { "`$$($meta.commercial.suggested_price_range_mxn.min) - `$$($meta.commercial.suggested_price_range_mxn.max) MXN" } else { 'N/D' }
$priceUsd = if ($meta.Contains('pricing')) { $meta.pricing.usd } else { $meta.price }
$priceMxn = if ($meta.Contains('pricing')) { $meta.pricing.mxn } else { 'N/D' }
$englishStatus = if (-not $sellsInUsd) { "N/A (no se vende en USD)" } elseif ($meta.title_en -and $meta.description_en) { "Completo" } else { "FALTA - obligatorio antes de publicar en Gumroad" }

$summary = @"
# $($meta.title)

**Tipo:** $($meta.identity.product_type)
**Precio Gumroad (USD):** `$$priceUsd
**Precio Mercado Pago (MXN):** `$$priceMxn
**Contenido nativo en inglés:** $englishStatus
**Listo para publicar:** $(if ($ready) { "Si" } else { "No - faltan: $($missing -join ', ')" })

## Descripcion (ES)
$($meta.description)

## Description (EN)
$(if ($meta.description_en) { $meta.description_en } else { '(pendiente)' })

## Palabras clave
$($meta.keywords -join ', ')

## Completitud
$completeness% (pendientes: $missingItems)

## Rangos de precio sugeridos
- USD (Gumroad): $priceRangeUsd
- MXN (Mercado Pago): $priceRangeMxn
"@

$summaryPath = Join-Path $ProjectRoot "metadata_summary.md"
Set-Content -Path $summaryPath -Value $summary -Encoding UTF8

if ($ready) {
    Write-Done "metadata.json listo para publicar"
} else {
    Write-WarnMsg "Faltan campos requeridos: $($missing -join ', ')"
}
Write-Done "Resumen humano exportado en metadata_summary.md"
