param(
    [string]$ProjectRoot = (Get-Location).Path,
    [switch]$Interactive,
    [switch]$SkipAI
)

$scripts = @(
    '00_Initialize.ps1',
    '01_Identity.ps1',
    '02_ProjectStructure.ps1',
    '03_Documentation.ps1',
    '04_TechnicalAnalysis.ps1',
    '05_MarketingKnowledge.ps1',
    '06_CommercialAnalysis.ps1',
    '07_EvidenceEngine.ps1',
    '08_AISummary.ps1',
    '09_ExecutiveBrain.ps1',
    '10_Export.ps1'
)

foreach ($s in $scripts) {
    $path = Join-Path $PSScriptRoot $s
    switch ($s) {
        '08_AISummary.ps1'    { & $path -ProjectRoot $ProjectRoot -SkipAI:$SkipAI }
        '09_ExecutiveBrain.ps1' { & $path -ProjectRoot $ProjectRoot -Interactive:$Interactive }
        default                { & $path -ProjectRoot $ProjectRoot }
    }
}

Write-Host ""
Write-Host "DPKE completo para: $ProjectRoot" -ForegroundColor Magenta
Write-Host "Cuando el metadata.json diga ready_for_release: true, sube la carpeta completa a tu Inbox de Drive." -ForegroundColor Magenta
