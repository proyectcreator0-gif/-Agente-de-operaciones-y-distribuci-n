param([string]$ProjectRoot = (Get-Location).Path)
. "$PSScriptRoot\_Common.ps1"
$ProjectRoot = Resolve-ProjectRoot $ProjectRoot

Write-Step "01 - Analizando identidad del producto"
$meta = Read-Metadata $ProjectRoot
$files = Get-ProjectFiles $ProjectRoot

$categoryMap = @{
    '.gs'   = @('automatizacion', 'google_apps_script')
    '.py'   = @('herramienta', 'python')
    '.ps1'  = @('herramienta', 'powershell')
    '.xlsx' = @('hoja_de_calculo', 'excel')
    '.csv'  = @('datos', 'csv')
    '.docx' = @('documento', 'word')
    '.pdf'  = @('ebook', 'pdf')
    '.md'   = @('documentacion', 'markdown')
}

$tags = New-Object System.Collections.Generic.HashSet[string]
foreach ($f in $files) {
    $ext = $f.Extension.ToLower()
    if ($categoryMap.ContainsKey($ext)) {
        foreach ($t in $categoryMap[$ext]) { [void]$tags.Add($t) }
    }
}

$hasNotionSignal = $files | Where-Object { $_.FullName -match 'Notion' -or $_.Name -match 'NOTION' }
if ($hasNotionSignal) { [void]$tags.Add('notion_template') }

$primaryType = 'producto_digital_mixto'
if ($tags.Contains('notion_template'))      { $primaryType = 'plantilla_notion' }
elseif ($tags.Contains('automatizacion'))   { $primaryType = 'automatizacion_script' }
elseif ($tags.Contains('hoja_de_calculo'))  { $primaryType = 'herramienta_excel' }
elseif ($tags.Contains('ebook'))            { $primaryType = 'ebook_planificador' }
elseif ($tags.Contains('documento'))        { $primaryType = 'plantilla_documento' }

$slug = ((Split-Path $ProjectRoot -Leaf) -replace '[^a-zA-Z0-9]+', '-').Trim('-').ToLower()

if (-not $meta.Contains('identity')) { $meta.identity = [ordered]@{} }
$meta.identity.slug = $slug
$meta.identity.product_type = $primaryType
$meta.identity.tags = @($tags)
if (-not $meta.identity.Contains('version') -or -not $meta.identity.version) { $meta.identity.version = "1.0.0" }
if (-not $meta.identity.Contains('language') -or -not $meta.identity.language) { $meta.identity.language = "es" }

Save-Metadata $ProjectRoot $meta
Write-Done "Tipo de producto detectado: $primaryType"
