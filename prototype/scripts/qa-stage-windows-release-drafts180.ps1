# SPDX-License-Identifier: MPL-2.0
$ErrorActionPreference = 'Stop'

$stager = Join-Path $PSScriptRoot 'stage-windows-release-drafts180.ps1'
$scratch = Join-Path $env:RUNNER_TEMP ('amber-release-draft-test-' + [Guid]::NewGuid())
New-Item -ItemType Directory -Path $scratch | Out-Null
$env:GITHUB_ACTIONS = 'true'
$env:GITHUB_EVENT_NAME = 'workflow_dispatch'
$env:GITHUB_REPOSITORY = 'ayr1k/amber-launcher'
$env:GITHUB_REF = 'refs/heads/main'
$env:GITHUB_SHA = 'a' * 40
$env:GITHUB_RUN_ID = '12345'
$env:AMBER_RELEASE_SOURCE_SHA = $env:GITHUB_SHA
$env:AMBER_DRAFT_ID = '12'
$env:AMBERE_DRAFT_ID = '34'
$env:AMBERE_RELEASE_SOURCE_SHA = 'b' * 40
$env:AMBER_CURSEFORGE_PUBLIC_CLIENT_APPROVAL_ID = 'offline-fixture-only'
$env:RUNNER_TEMP = $scratch
$global:amberDraftQaState = @{}


function Invoke-RestMethod {
    param([uri]$Uri, [hashtable]$Headers, [int]$MaximumRedirection, [int]$TimeoutSec, [string]$ErrorAction,
          [string]$Method, [string]$InFile, [string]$ContentType)
    if ($Headers.Authorization -cne 'Bearer fixture-token-never-transmitted' -or $MaximumRedirection -ne 0) {
        throw 'Wrong transport boundary'
    }
    if ($Uri.AbsolutePath -notmatch '^/repos/(ayr1k/(?:amber-launcher|AmberE))(/.+)$') { throw 'Unexpected repository' }
    $repo = $Matches[1]
    $path = $Matches[2]
    $draft = $global:amberDraftQaState.drafts[$repo]
    $release = "/releases/$($draft.id)"
    if ($Uri.Host -eq 'uploads.github.com' -and $path -ceq "$release/assets" -and $Method -eq 'Post') {
        $global:amberDraftQaState.uploads++
        $asset = [pscustomobject]@{ name = (Get-Item -LiteralPath $InFile).Name; size = (Get-Item -LiteralPath $InFile).Length
            state = 'uploaded'; digest = 'sha256:' + (Get-FileHash -LiteralPath $InFile -Algorithm SHA256).Hash.ToLowerInvariant() }
        if ($Uri.Query -cne "?name=$($asset.name)" -or $ContentType -cne 'application/octet-stream') { throw 'Wrong upload' }
        if ($global:amberDraftQaState.corruptUpload) { $asset.digest = 'sha256:' + ('0' * 64) }
        $global:amberDraftQaState.inventory[$repo] += $asset
        return $asset
    }
    if ($Uri.Host -cne 'api.github.com' -or $Method) { throw 'Unexpected network request' }
    switch ($path) {
        "/git/commits/$($draft.target_commitish)" { return @{ sha = $draft.target_commitish } }
        $release { return $draft }
        "$release/assets" { return $global:amberDraftQaState.inventory[$repo] }
        '/releases/tags/v1.8.0' { return }
        '/git/ref/tags/v1.8.0' { return }
        default { throw 'Unexpected API request' }
    }
}

function Assert-Stage {
    param([int]$Writes, [string]$ExpectedFailure)
    $global:amberDraftQaState.uploads = 0
    $env:AMBER_RELEASE_DRAFT_TOKEN = 'fixture-token-never-transmitted'
    $failure = ''
    try { & $stager | Out-Null }
    catch { $failure = $_.Exception.Message }
    if ($failure -ne $ExpectedFailure -or $global:amberDraftQaState.uploads -ne $Writes) {
        throw "Unexpected result, uploads=$($global:amberDraftQaState.uploads), failure=$failure"
    }
}

Push-Location $scratch
try {
    $global:amberDraftQaState.drafts = @{
        'ayr1k/amber-launcher' = @{ id = 12; tag_name = 'v1.8.0'; draft = $true; prerelease = $false; target_commitish = $env:GITHUB_SHA }
        'ayr1k/AmberE' = @{ id = 34; tag_name = 'v1.8.0'; draft = $true; prerelease = $false; target_commitish = $env:AMBERE_RELEASE_SOURCE_SHA }
    }
    $global:amberDraftQaState.inventory = @{ 'ayr1k/amber-launcher' = @(); 'ayr1k/AmberE' = @() }
    $global:amberDraftQaState.corruptUpload = $false
    '{"version":"1.8.0"}' | Set-Content -LiteralPath package.json
    New-Item -ItemType Directory -Path 'releases/1.8.0' -Force | Out-Null
    $receipt = foreach ($product in @('AMBER','AmberE')) {
        $name = "$product-1.8.0-Setup-x64.exe"
        $file = "releases/1.8.0/$name"
        "$product synthetic fixture file" | Set-Content -LiteralPath $file
        @{ product = $product; version = '1.8.0'; dirty = $false; commit = $env:GITHUB_SHA; channel = 'public'
            workflow = "https://github.com/ayr1k/amber-launcher/actions/runs/$env:GITHUB_RUN_ID"
            curseForgePublicClientApproval = $env:AMBER_CURSEFORGE_PUBLIC_CLIENT_APPROVAL_ID } |
            ConvertTo-Json | Set-Content -LiteralPath "$file.provenance.json"
        @{ name = $name; bytes = (Get-Item -LiteralPath $file).Length
            sha256 = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() }
    }
    $receipt | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $scratch 'windows-verification-installers.json')

    $global:amberDraftQaState.drafts['ayr1k/AmberE'].draft = $false
    Assert-Stage -Writes 0 -ExpectedFailure 'Wrong draft or source target for ayr1k/AmberE'
    $global:amberDraftQaState.drafts['ayr1k/AmberE'].draft = $true
    Assert-Stage -Writes 4
    Assert-Stage -Writes 0
    $global:amberDraftQaState.inventory['ayr1k/AmberE'][0].digest = 'sha256:' + ('0' * 64)
    Assert-Stage -Writes 0 -ExpectedFailure 'Conflicting draft asset AmberE-1.8.0-Setup-x64.exe'
    $global:amberDraftQaState.inventory['ayr1k/AmberE'] = @()
    $global:amberDraftQaState.corruptUpload = $true
    Assert-Stage -Writes 1 -ExpectedFailure 'Conflicting draft asset AmberE-1.8.0-Setup-x64.exe'
    Add-Content -LiteralPath 'releases/1.8.0/AMBER-1.8.0-Setup-x64.exe' -Value 'changed'
    Assert-Stage -Writes 0 -ExpectedFailure 'Setup differs from the tested batch for AMBER'
    'DRAFT_HANDOFF_FIXTURE_OK'
} finally {
    Pop-Location
    Remove-Variable -Name amberDraftQaState -Scope Global
}
