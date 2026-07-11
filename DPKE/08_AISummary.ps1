param(
    [string]$ProjectRoot = (Get-Location).Path,
    [switch]$SkipAI
)
. "$PSScriptRoot\_Common.ps1"
$ProjectRoot = Resolve-ProjectRoot $ProjectRoot

Write-Step "08 - Generando resumen ejecutivo (IA opcional)"
$meta = Read-Metadata $ProjectRoot

$apiKey = $env:ANTHROPIC_API_KEY
if ($SkipAI -or -not $apiKey) {
    Write-WarnMsg "Sin ANTHROPIC_API_KEY (o -SkipAI): se omite el resumen con IA. Este paso es OPCIONAL y consume creditos de tu propia cuenta de Anthropic (no es gratuito) si lo activas."
    $meta.ai_summary = [ordered]@{
        generated                        = $false
        note                              = "Define ANTHROPIC_API_KEY y vuelve a correr este script para generar el resumen automaticamente, o llena estos campos a mano."
        executive_summary                 = ""
        gumroad_description_suggestion    = ""
        seo_keywords_suggestion           = @()
    }
    Save-Metadata $ProjectRoot $meta
    return
}

$context = [ordered]@{
    identity              = $meta.identity
    structure_summary      = [ordered]@{ file_count = $meta.structure.file_count; extensions = $meta.structure.extensions }
    documentation_flags     = $meta.documentation.flags
    technical                = $meta.technical
    marketing_excerpts        = $meta.marketing.raw_excerpts
    detected_strengths         = $meta.marketing.detected_strengths
    commercial                  = $meta.commercial
} | ConvertTo-Json -Depth 15 -Compress

$prompt = @"
Eres un analista de producto. Con este contexto extraido automaticamente de un producto digital, responde SOLO con un JSON (sin texto extra, sin backticks) con esta forma exacta:
{"executive_summary": "...", "gumroad_description_suggestion": "...", "seo_keywords_suggestion": ["...","..."]}

Reglas:
- executive_summary: 3-4 frases, en espanol, tono profesional.
- gumroad_description_suggestion: descripcion de venta lista para publicar, 80-150 palabras, en espanol.
- seo_keywords_suggestion: 6-10 palabras clave relevantes.

Contexto del producto:
$context
"@

$body = @{
    model      = "claude-sonnet-5"
    max_tokens = 1200
    messages   = @(@{ role = "user"; content = $prompt })
} | ConvertTo-Json -Depth 10

try {
    $response = Invoke-RestMethod -Uri "https://api.anthropic.com/v1/messages" -Method Post `
        -Headers @{ "x-api-key" = $apiKey; "anthropic-version" = "2023-06-01"; "content-type" = "application/json" } `
        -Body $body

    $text = $response.content[0].text
    $clean = $text -replace '```json', '' -replace '```', ''
    $parsed = $clean | ConvertFrom-Json

    $meta.ai_summary = [ordered]@{
        generated                        = $true
        model                             = "claude-sonnet-5"
        generated_at                       = (Get-Date).ToString("o")
        executive_summary                   = $parsed.executive_summary
        gumroad_description_suggestion       = $parsed.gumroad_description_suggestion
        seo_keywords_suggestion               = @($parsed.seo_keywords_suggestion)
    }
    Write-Done "Resumen generado con IA"
} catch {
    Write-WarnMsg "Fallo la llamada a la API de Anthropic: $($_.Exception.Message)"
    $meta.ai_summary = [ordered]@{
        generated             = $false
        note                   = "Error al llamar la API: $($_.Exception.Message)"
        executive_summary       = ""
        gumroad_description_suggestion = ""
        seo_keywords_suggestion  = @()
    }
}

Save-Metadata $ProjectRoot $meta
