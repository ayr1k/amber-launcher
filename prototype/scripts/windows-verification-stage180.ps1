param(
    [Parameter(Mandatory)]
    [ValidateSet('dependencies', 'electron', 'regression', 'checks', 'package', 'snapshot', 'install-ui', 'verify-assets')]
    [string]$Stage,
    [switch]$Protected
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false

function Invoke-Checked {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Program failed in $Stage (exit $LASTEXITCODE)"
    }
}

function Get-InstallerIdentity {
    $version = (Get-Content -Raw -LiteralPath package.json | ConvertFrom-Json).version
    if ($version -cnotmatch '^[0-9]+\.[0-9]+\.[0-9]+$') { throw 'Expected a stable release version' }
    foreach ($product in @('AMBER', 'AmberE')) {
        $name = "$product-$version-Setup-x64.exe"
        $path = "releases/$version/$name"
        $file = Get-Item -LiteralPath $path
        $sha256 = (Get-FileHash -Algorithm SHA256 -LiteralPath $path).Hash.ToLowerInvariant()
        [pscustomobject]@{ name = $name; bytes = $file.Length; sha256 = $sha256 }
    }
}

$timer = [Diagnostics.Stopwatch]::StartNew()
try {
    if (!$Protected -or $Stage -ne 'package') {
        foreach ($name in @(
            'AMBER_CURSEFORGE_API_KEY',
            'AMBER_CURSEFORGE_PUBLIC_CLIENT_CREDENTIAL',
            'AMBER_CURSEFORGE_PUBLIC_CLIENT_BINDING'
        )) {
            if (Test-Path -LiteralPath "Env:$name") { throw 'Unexpected credential input in this verification stage' }
        }
    }

    switch ($Stage) {
        'dependencies' {
            Invoke-Checked pnpm @('install', '--frozen-lockfile')
        }
        'electron' {
            Invoke-Checked pnpm @('exec', 'install-electron')
        }
        'regression' {
            $tempPath = node -p "require('node:fs').realpathSync.native(require('node:os').tmpdir())"
            if ($LASTEXITCODE -ne 0) { throw 'Could not resolve the temporary directory' }
            $env:TEMP = $tempPath
            $env:TMP = $tempPath
            "TEMP=$tempPath", "TMP=$tempPath" | Out-File -LiteralPath $env:GITHUB_ENV -Append -Encoding utf8
            $windowsPowerShell = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
            Invoke-Checked $windowsPowerShell @('-NoProfile', '-NonInteractive', '-Command', "Get-Process -Id $PID | Out-Null")
            $testFiles = ((Get-Content -Raw -LiteralPath package.json | ConvertFrom-Json).scripts.test -replace '^node --test ', '') -split ' '
            Invoke-Checked node (@('--test', '--test-concurrency=2') + $testFiles)
        }
        'checks' {
            foreach ($command in @('build', 'test:sites', 'release:check', 'desktop:smoke')) {
                Invoke-Checked pnpm @($command)
            }
        }
        'package' {
            $packageArgs = @('scripts/package-editions.mjs')
            if ($Protected) { $packageArgs += @('--public', '--curseforge-public-direct') }
            Invoke-Checked node $packageArgs
        }
        'install-ui' {
            $mode = if ($Protected) { '--protected-direct' } else { '--direct-fixture' }
            Invoke-Checked node @('scripts/qa-curseforge-mcim180.mjs', $mode)
        }
        { $_ -in @('snapshot', 'verify-assets') } {
            $receipt = Join-Path $env:RUNNER_TEMP 'windows-verification-installers.json'
            $installers = @(Get-InstallerIdentity)
            $identity = ConvertTo-Json -InputObject $installers -Compress
            if ($Stage -eq 'snapshot') {
                Set-Content -LiteralPath $receipt -Value $identity -NoNewline
            } else {
                if ($identity -cne (Get-Content -Raw -LiteralPath $receipt)) {
                    throw 'Setup assets changed after the pre-acceptance snapshot'
                }
                foreach ($installer in $installers) {
                    "$($installer.name) $($installer.bytes) bytes SHA-256 $($installer.sha256)" |
                        Out-File -LiteralPath $env:GITHUB_STEP_SUMMARY -Append -Encoding utf8
                }
            }
        }
    }
} finally {
    $elapsed = $timer.Elapsed.TotalSeconds.ToString('F2', [Globalization.CultureInfo]::InvariantCulture)
    "WINDOWS_STAGE_SECONDS $Stage $elapsed" | Write-Host
}
