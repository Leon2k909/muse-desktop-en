param([string]$DataDirectory = (Join-Path $PSScriptRoot '..\.runtime\development'))
# Measure the private memory used by Muse's browser profiles (msedgewebview2.exe),
# split into "fixed overhead" (browser main process, GPU, network, etc.) and "pages".
$ErrorActionPreference = 'Stop'
$names = @{}
$workspace = Join-Path $DataDirectory 'workspace.json'
if (Test-Path -LiteralPath $workspace) {
    try {
        (Get-Content -LiteralPath $workspace -Raw -Encoding UTF8 | ConvertFrom-Json).accounts |
            ForEach-Object { $names[[string]$_.id] = [string]$_.name }
    } catch {}
}
$all = @(Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'")
if ($all.Count -eq 0) { Write-Output 'No WebView2 processes are running. Open Muse and its account page first.'; return }
$private = @{}
Get-Process -Name msedgewebview2 -ErrorAction SilentlyContinue |
    ForEach-Object { $private[[int]$_.Id] = $_.PrivateMemorySize64 }
$byId = @{}; foreach ($p in $all) { $byId[[int]$p.ProcessId] = $p }
function Get-Kind($p) {
    $cmd = [string]$p.CommandLine
    if ($cmd -notmatch '--type=([\w-]+)') { return 'browser' }
    $type = $Matches[1]
    if ($type -eq 'utility' -and $cmd -match '--utility-sub-type=([\w.]+)') { return 'utility:' + ($Matches[1] -replace '^.*\.', '') }
    return $type
}
function Get-Root($p) {
    $current = $p
    for ($i = 0; $i -lt 6; $i++) {
        if ((Get-Kind $current) -eq 'browser') { return $current }
        $parent = $byId[[int]$current.ParentProcessId]
        if (-not $parent) { return $null }
        $current = $parent
    }
    return $null
}
$groups = @{}
foreach ($p in $all) {
    $root = Get-Root $p
    $key = if ($root) { [int]$root.ProcessId } else { 0 }
    if (-not $groups.ContainsKey($key)) { $groups[$key] = [ordered]@{ Root = $root; Fixed = 0L; Pages = 0L; PageCount = 0; Processes = 0 } }
    $g = $groups[$key]
    $bytes = [long]$private[[int]$p.ProcessId]
    $g.Processes++
    if ((Get-Kind $p) -eq 'renderer') { $g.Pages += $bytes; $g.PageCount++ } else { $g.Fixed += $bytes }
}
$rows = foreach ($key in $groups.Keys) {
    $g = $groups[$key]
    $label = '(unidentified)'
    if ($g.Root -and ([string]$g.Root.CommandLine -match '--user-data-dir="?([^"]+)')) {
        $dir = $Matches[1]
        if ($dir -match '([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})') {
            $id = $Matches[1].ToLower()
            $label = if ($names[$id]) { $names[$id] } else { $id }
        } else { $label = Split-Path $dir -Leaf }
    }
    [pscustomobject]@{
        Account = $label
        Processes = $g.Processes
        'Fixed overhead (MB)' = [math]::Round($g.Fixed / 1MB)
        Pages = $g.PageCount
        'Pages (MB)' = [math]::Round($g.Pages / 1MB)
        'Total (MB)' = [math]::Round(($g.Fixed + $g.Pages) / 1MB)
    }
}
$rows = @($rows | Sort-Object 'Total (MB)' -Descending)
$rows | Format-Table -AutoSize
$fixed = ($rows | Measure-Object 'Fixed overhead (MB)' -Sum).Sum
$total = ($rows | Measure-Object 'Total (MB)' -Sum).Sum
$count = $rows.Count
Write-Output ("{0} browser profile(s), about {1} MB in total, of which about {2} MB is fixed overhead." -f $count, $total, $fixed)
