# _Common.ps1 — funciones compartidas por todo el pipeline DPKE
# (Digital Product Knowledge Extractor)

function Resolve-ProjectRoot([string]$ProjectRoot) {
    return (Resolve-Path $ProjectRoot).Path.TrimEnd('\', '/')
}

function Write-Step([string]$Message) {
    Write-Host "-> $Message" -ForegroundColor Cyan
}
function Write-Done([string]$Message) {
    Write-Host "   OK  $Message" -ForegroundColor Green
}
function Write-WarnMsg([string]$Message) {
    Write-Host "   !!  $Message" -ForegroundColor Yellow
}

# Convierte PSCustomObject / arrays (resultado de ConvertFrom-Json) en
# hashtables ordenados, para poder mezclarlos y editarlos fácilmente.
function ConvertTo-OrderedHashtable($InputObject) {
    if ($null -eq $InputObject) { return $null }

    if ($InputObject -is [PSCustomObject]) {
        $hash = [ordered]@{}
        foreach ($p in $InputObject.PSObject.Properties) {
            $hash[$p.Name] = ConvertTo-OrderedHashtable $p.Value
        }
        return $hash
    }

    if ($InputObject -is [System.Collections.IDictionary]) {
        $hash = [ordered]@{}
        foreach ($k in $InputObject.Keys) {
            $hash[$k] = ConvertTo-OrderedHashtable $InputObject[$k]
        }
        return $hash
    }

    if ($InputObject -is [System.Array] -or ($InputObject -is [System.Collections.IEnumerable] -and $InputObject -isnot [string])) {
        $arr = @()
        foreach ($item in $InputObject) { $arr += , (ConvertTo-OrderedHashtable $item) }
        return , $arr
    }

    return $InputObject
}

# Mezcla profunda: $overlay tiene prioridad, pero no borra claves de $base
# que $overlay no toca. Así cada script 0X solo escribe su sección sin
# pisar lo que escribieron los scripts anteriores.
function Merge-Deep($base, $overlay) {
    if ($null -eq $base) { return $overlay }
    if ($null -eq $overlay) { return $base }

    if ($overlay -is [System.Collections.IDictionary] -and $base -is [System.Collections.IDictionary]) {
        $result = [ordered]@{}
        foreach ($k in $base.Keys) { $result[$k] = $base[$k] }
        foreach ($k in $overlay.Keys) {
            if ($result.Contains($k) -and $result[$k] -is [System.Collections.IDictionary] -and $overlay[$k] -is [System.Collections.IDictionary]) {
                $result[$k] = Merge-Deep $result[$k] $overlay[$k]
            } else {
                $result[$k] = $overlay[$k]
            }
        }
        return $result
    }

    return $overlay
}

function Read-Metadata([string]$ProjectRoot) {
    $path = Join-Path $ProjectRoot "metadata.json"
    $skeleton = [ordered]@{
        title       = ""
        description = ""
        price       = 0
        keywords    = @()
    }

    if (Test-Path $path) {
        $raw = Get-Content -Path $path -Raw -Encoding UTF8
        if ($raw.Trim().Length -gt 0) {
            $parsed = $raw | ConvertFrom-Json
            $hash = ConvertTo-OrderedHashtable $parsed
            return Merge-Deep $skeleton $hash
        }
    }

    return $skeleton
}

function Save-Metadata([string]$ProjectRoot, $Data) {
    $path = Join-Path $ProjectRoot "metadata.json"
    $json = $Data | ConvertTo-Json -Depth 25
    Set-Content -Path $path -Value $json -Encoding UTF8
}

# Lista los archivos del proyecto, excluyendo el propio toolkit y carpetas técnicas.
function Get-ProjectFiles([string]$ProjectRoot) {
    $exclude = @('DPKE', '.git', 'node_modules', 'release-tmp', '.vs', 'bin', 'obj')
    Get-ChildItem -Path $ProjectRoot -Recurse -File -ErrorAction SilentlyContinue | Where-Object {
        $rel = $_.FullName.Substring($ProjectRoot.Length).TrimStart('\', '/')
        $parts = $rel -split '[\\/]'
        -not ($parts | Where-Object { $exclude -contains $_ })
    }
}

# Extrae texto plano de los tipos de archivo más comunes en productos digitales,
# incluyendo .docx y .xlsx (leídos como ZIP+XML, sin dependencias externas).
function Get-TextFromFile([string]$Path) {
    $ext = [System.IO.Path]::GetExtension($Path).ToLower()
    try {
        switch ($ext) {
            { $_ -in '.md', '.txt', '.gs', '.py', '.ps1', '.js', '.json', '.csv' } {
                return Get-Content -Path $Path -Raw -Encoding UTF8 -ErrorAction Stop
            }
            '.docx' {
                Add-Type -AssemblyName System.IO.Compression.FileSystem
                $zip = [System.IO.Compression.ZipFile]::OpenRead($Path)
                $entry = $zip.Entries | Where-Object { $_.FullName -eq 'word/document.xml' }
                if (-not $entry) { $zip.Dispose(); return "" }
                $reader = New-Object System.IO.StreamReader($entry.Open())
                $xml = $reader.ReadToEnd()
                $reader.Dispose(); $zip.Dispose()
                $text = [regex]::Replace($xml, '<[^>]+>', ' ')
                return [regex]::Replace($text, '\s+', ' ').Trim()
            }
            '.xlsx' {
                Add-Type -AssemblyName System.IO.Compression.FileSystem
                $zip = [System.IO.Compression.ZipFile]::OpenRead($Path)
                $entry = $zip.Entries | Where-Object { $_.FullName -eq 'xl/sharedStrings.xml' }
                if (-not $entry) { $zip.Dispose(); return "" }
                $reader = New-Object System.IO.StreamReader($entry.Open())
                $xml = $reader.ReadToEnd()
                $reader.Dispose(); $zip.Dispose()
                $matches = [regex]::Matches($xml, '<t[^>]*>(.*?)</t>')
                return ($matches | ForEach-Object { $_.Groups[1].Value }) -join ' '
            }
            default { return "" }
        }
    } catch {
        return ""
    }
}
