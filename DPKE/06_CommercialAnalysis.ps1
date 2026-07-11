param([string]$ProjectRoot = (Get-Location).Path)
. "$PSScriptRoot\_Common.ps1"
$ProjectRoot = Resolve-ProjectRoot $ProjectRoot

Write-Step "06 - Analizando viabilidad comercial (dos mercados: USD y MXN)"
$meta = Read-Metadata $ProjectRoot

$fileCount = if ($meta.Contains('structure')) { $meta.structure.file_count } else { 0 }
$loc = if ($meta.Contains('technical')) { $meta.technical.total_lines_of_code } else { 0 }
$productType = if ($meta.Contains('identity') -and $meta.identity.Contains('product_type')) { $meta.identity.product_type } else { 'producto_digital_mixto' }

$complexity = [math]::Min(100, [math]::Round(($fileCount * 2) + ($loc / 10)))

# Tabla base en USD (mercado Gumroad / internacional)
$priceTableUsd = @{
    'plantilla_notion'       = @{ min = 7;  max = 25 }
    'automatizacion_script'  = @{ min = 15; max = 60 }
    'herramienta_excel'      = @{ min = 10; max = 40 }
    'ebook_planificador'     = @{ min = 5;  max = 20 }
    'plantilla_documento'    = @{ min = 5;  max = 15 }
    'producto_digital_mixto' = @{ min = 8;  max = 30 }
}
$rangeUsd = $priceTableUsd[$productType]
if (-not $rangeUsd) { $rangeUsd = @{ min = 8; max = 30 } }

$adjust = [math]::Round(($complexity / 100) * ($rangeUsd.max - $rangeUsd.min))
$suggestedMinUsd = $rangeUsd.min
$suggestedMaxUsd = [math]::Min($rangeUsd.max, $rangeUsd.min + $adjust + ($rangeUsd.max - $rangeUsd.min) * 0.3)

# El precio en MXN NO es una conversión automática de tipo de cambio en vivo
# (eso cambiaría metadata.json cada vez que corras el script sin que el
# producto haya cambiado). Es una tabla independiente pensada para el poder
# adquisitivo del mercado mexicano, con un multiplicador aproximado como
# referencia. Ajusta $fxEstimate si quieres recalibrar.
$fxEstimate = 18.5
$priceTableMxn = @{
    'plantilla_notion'       = @{ min = 90;  max = 350 }
    'automatizacion_script'  = @{ min = 200; max = 900 }
    'herramienta_excel'      = @{ min = 150; max = 600 }
    'ebook_planificador'     = @{ min = 70;  max = 280 }
    'plantilla_documento'    = @{ min = 70;  max = 200 }
    'producto_digital_mixto' = @{ min = 120; max = 450 }
}
$rangeMxn = $priceTableMxn[$productType]
if (-not $rangeMxn) { $rangeMxn = @{ min = [math]::Round($suggestedMinUsd * $fxEstimate); max = [math]::Round($suggestedMaxUsd * $fxEstimate) } }

$adjustMxn = [math]::Round(($complexity / 100) * ($rangeMxn.max - $rangeMxn.min))
$suggestedMinMxn = $rangeMxn.min
$suggestedMaxMxn = [math]::Min($rangeMxn.max, $rangeMxn.min + $adjustMxn + ($rangeMxn.max - $rangeMxn.min) * 0.3)

$channelFit = [ordered]@{
    gumroad_usd           = "alta - mercado EE.UU./internacional"
    mercadopago_mxn        = "alta - mercado Mexico"
    notion_catalogo         = "alta"
    amazon_kdp               = if ($productType -eq 'ebook_planificador') { "media - requiere formateo a libro" } else { "baja - KDP es para libros/ebooks" }
}

$meta.commercial = [ordered]@{
    complexity_score               = $complexity
    fx_estimate_used                = $fxEstimate
    fx_estimate_note                 = "Referencia manual, no es tipo de cambio en vivo. Ajusta $fxEstimate en 06_CommercialAnalysis.ps1 si quieres recalibrar."
    suggested_price_range_usd         = [ordered]@{ min = $suggestedMinUsd; max = [math]::Round($suggestedMaxUsd, 2) }
    suggested_price_range_mxn          = [ordered]@{ min = $suggestedMinMxn; max = [math]::Round($suggestedMaxMxn, 2) }
    recommended_channels                = @('mercadopago_mxn', 'gumroad_usd', 'notion_catalogo')
    channel_fit                          = $channelFit
}

Save-Metadata $ProjectRoot $meta
Write-Done "USD sugerido: `$$suggestedMinUsd - `$$([math]::Round($suggestedMaxUsd,2)) | MXN sugerido: `$$suggestedMinMxn - `$$([math]::Round($suggestedMaxMxn,2))"
