param([string]$ProjectRoot = (Get-Location).Path)
. "$PSScriptRoot\_Common.ps1"
$ProjectRoot = Resolve-ProjectRoot $ProjectRoot

Write-Step "04 - Analizando componentes técnicos"
$meta = Read-Metadata $ProjectRoot
$files = Get-ProjectFiles $ProjectRoot | Where-Object { $_.Extension.ToLower() -in '.gs', '.py', '.ps1', '.js' }

$stackMap = @{ '.gs' = 'Google Apps Script'; '.py' = 'Python'; '.ps1' = 'PowerShell'; '.js' = 'JavaScript' }
$stack = New-Object System.Collections.Generic.HashSet[string]
$dependencies = New-Object System.Collections.Generic.HashSet[string]
$totalLines = 0
$totalFunctions = 0
$codeFiles = @()

foreach ($f in $files) {
    $ext = $f.Extension.ToLower()
    [void]$stack.Add($stackMap[$ext])

    $content = Get-TextFromFile $f.FullName
    $lines = ($content -split "`n").Count
    $totalLines += $lines

    $funcMatches = [regex]::Matches($content, 'function\s+\w+|def\s+\w+')
    $totalFunctions += $funcMatches.Count

    $depMatches = [regex]::Matches($content, 'import\s+([\w\.]+)|require\(["'']([\w\-\./]+)["'']\)')
    foreach ($m in $depMatches) {
        $dep = if ($m.Groups[1].Value) { $m.Groups[1].Value } else { $m.Groups[2].Value }
        if ($dep) { [void]$dependencies.Add($dep) }
    }

    $rel = $f.FullName.Substring($ProjectRoot.Length).TrimStart('\', '/')
    $codeFiles += [ordered]@{ path = $rel; lines = $lines; functions = $funcMatches.Count }
}

$meta.technical = [ordered]@{
    stack                   = @($stack)
    code_files               = $codeFiles
    total_lines_of_code      = $totalLines
    functions_detected       = $totalFunctions
    dependencies_mentioned   = @($dependencies)
}

Save-Metadata $ProjectRoot $meta
Write-Done "Stack detectado: $($(@($stack)) -join ', ')"
