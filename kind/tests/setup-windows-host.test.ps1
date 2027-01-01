$ErrorActionPreference = 'Stop'
$script = (Resolve-Path (Join-Path $PSScriptRoot '..\setup-windows-host.ps1')).Path
$powershell = (Get-Command powershell.exe).Source
$testRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("bettervoting-host-test-" + [guid]::NewGuid())
$hostsDir = Join-Path $testRoot 'System32\drivers\etc'

try {
    New-Item -ItemType Directory -Path $hostsDir -Force | Out-Null
    $hostsPath = Join-Path $hostsDir 'hosts'
    Set-Content -LiteralPath $hostsPath -Encoding ASCII -Value '127.0.0.1 localhost'
    & $powershell -NoProfile -ExecutionPolicy Bypass -File $script -Elevated -HostsPath $hostsPath
    if ($LASTEXITCODE -ne 0) { throw 'Hosts setup failed' }
    $first = Get-Content -LiteralPath $hostsPath -Raw
    foreach ($name in @('bettervoting.local', 'auth.bettervoting.local', 'prod.bettervoting.local', 'mail.bettervoting.local')) {
        if ($first -notmatch [regex]::Escape($name)) { throw "Missing $name" }
    }
    & $powershell -NoProfile -ExecutionPolicy Bypass -File $script -Elevated -HostsPath $hostsPath
    if ($LASTEXITCODE -ne 0 -or (Get-Content -LiteralPath $hostsPath -Raw) -ne $first) {
        throw 'Hosts setup was not idempotent'
    }

    Set-Content -LiteralPath $hostsPath -Encoding ASCII -Value '127.0.0.1 bettervoting.local auth.bettervoting.local prod.bettervoting.local'
    & $powershell -NoProfile -ExecutionPolicy Bypass -File $script -Elevated -HostsPath $hostsPath
    if ($LASTEXITCODE -ne 0 -or (Get-Content -LiteralPath $hostsPath -Raw) -notmatch '127\.0\.0\.1 mail\.bettervoting\.local') {
        throw 'Mail hostname was not added to an existing setup'
    }

    Set-Content -LiteralPath $hostsPath -Encoding ASCII -Value '192.0.2.1 mail.bettervoting.local'
    $conflict = Get-Content -LiteralPath $hostsPath -Raw
    $ErrorActionPreference = 'Continue'
    & $powershell -NoProfile -ExecutionPolicy Bypass -File $script -Elevated -HostsPath $hostsPath 2>$null
    $result = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($result -eq 0 -or (Get-Content -LiteralPath $hostsPath -Raw) -ne $conflict) {
        throw 'Conflicting hosts entry was not rejected'
    }
    Write-Output 'Windows host setup tests passed.'
}
finally {
    if (Test-Path -LiteralPath $testRoot) { Remove-Item -LiteralPath $testRoot -Recurse -Force }
}
