param(
    [string]$ProjectRoot = (Get-Location).Path,
    [switch]$Interactive
)
. "$PSScriptRoot\_Common.ps1"
$ProjectRoot = Resolve-ProjectRoot $ProjectRoot

Write-Step "09 - Consolidando reglas ejecutivas (precio por mercado)"
$meta = Read-Metadata $ProjectRoot

$defaultFloorUsd = if ($meta.Contains('commercial')) { $meta.commercial.suggested_price_range_usd.min } else { 5 }
$defaultFloorMxn = if ($meta.Contains('commercial')) { $meta.commercial.suggested_price_range_mxn.min } else { 90 }

$rules = [ordered]@{
    price_floor_usd                          = $defaultFloorUsd
    price_floor_mxn                            = $defaultFloorMxn
    forbidden_channels                          = @()
    tone_of_voice                                = "profesional, directo, sin jerga tecnica innecesaria"
    license_type                                  = "uso personal, no revendible"
    support_contact                                = ""
    special_instructions_for_release_agent          = ""
}

if ($Interactive) {
    $inputFloorUsd = Read-Host "Precio de venta al publico en USD - Gumroad (Enter para usar $defaultFloorUsd)"
    if ($inputFloorUsd) { $rules.price_floor_usd = [double]$inputFloorUsd }

    $inputFloorMxn = Read-Host "Precio de venta al publico en MXN - Mercado Pago (Enter para usar $defaultFloorMxn)"
    if ($inputFloorMxn) { $rules.price_floor_mxn = [double]$inputFloorMxn }

    $inputForbidden = Read-Host "Canales prohibidos separados por coma (Enter para ninguno)"
    if ($inputForbidden) { $rules.forbidden_channels = @($inputForbidden -split ',' | ForEach-Object { $_.Trim() }) }

    $inputContact = Read-Host "Contacto de soporte para el comprador (Enter para omitir)"
    if ($inputContact) { $rules.support_contact = $inputContact }

    $inputInstructions = Read-Host "Instrucciones especiales para el agente de release (Enter para omitir)"
    if ($inputInstructions) { $rules.special_instructions_for_release_agent = $inputInstructions }
}

$meta.executive_rules = $rules

# El precio que se le muestra al comprador es un precio limpio por mercado,
# no una conversion automatica: MXN se fija para Mercado Pago, USD para
# Gumroad. Si ya lo definiste a mano en metadata.json, esto no lo pisa.
if (-not $meta.Contains('pricing')) { $meta.pricing = [ordered]@{} }
if (-not $meta.pricing.Contains('usd') -or -not $meta.pricing.usd -or $meta.pricing.usd -eq 0) {
    $meta.pricing.usd = $rules.price_floor_usd
}
if (-not $meta.pricing.Contains('mxn') -or -not $meta.pricing.mxn -or $meta.pricing.mxn -eq 0) {
    $meta.pricing.mxn = $rules.price_floor_mxn
}

# Se mantiene 'price' por compatibilidad con el resto del pipeline (evidencia,
# validacion final); representa el precio en USD como valor de referencia.
if (-not $meta.price -or $meta.price -eq 0) {
    $meta.price = $meta.pricing.usd
}

if ($meta.Contains('ai_summary') -and $meta.ai_summary.generated) {
    if (-not $meta.description) { $meta.description = $meta.ai_summary.gumroad_description_suggestion }
    if ($meta.keywords.Count -eq 0) { $meta.keywords = $meta.ai_summary.seo_keywords_suggestion }
}

Save-Metadata $ProjectRoot $meta
Write-Done "Precio minimo: `$$($rules.price_floor_usd) USD (Gumroad) / `$$($rules.price_floor_mxn) MXN (Mercado Pago)"
