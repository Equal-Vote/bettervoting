param(
    [switch]$Elevated,
    [string]$HostsPath = (Join-Path $env:SystemRoot 'System32\drivers\etc\hosts')
)

$ErrorActionPreference = 'Stop'
$names = @('bettervoting.local', 'auth.bettervoting.local', 'prod.bettervoting.local', 'mail.bettervoting.local')
$missing = @()
$lines = Get-Content -LiteralPath $hostsPath
foreach ($name in $names) {
    $found = $false
    foreach ($line in $lines) {
        $fields = (($line -split '#', 2)[0].Trim() -split '\s+')
        if ($fields.Count -gt 1 -and $fields[1..($fields.Count - 1)] -contains $name) {
            if ($fields[0] -ne '127.0.0.1') {
                throw "Conflicting Windows hosts entry for $name; resolve it before continuing."
            }
            $found = $true
        }
    }
    if (-not $found) { $missing += $name }
}

if ($missing.Count -eq 0) { exit 0 }
if (-not $Elevated) {
    Write-Host 'Windows administrator approval is needed to add local hostnames.'
    $arguments = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$PSCommandPath`"", '-Elevated')
    $process = Start-Process -FilePath powershell.exe -Verb RunAs -ArgumentList $arguments -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw 'Windows hosts setup failed or was declined.' }
    exit 0
}

Add-Content -LiteralPath $hostsPath -Value ("`r`n127.0.0.1 " + ($missing -join ' ')) -Encoding ASCII
