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
$env:AMBER_RELEASE_WORKFLOW_SHA = $env:GITHUB_SHA
$env:AMBER_RECOVER_DRAFT = 'false'
$env:AMBERE_RELEASE_SOURCE_SHA = 'b' * 40
$env:AMBER_CURSEFORGE_PUBLIC_CLIENT_APPROVAL_ID = 'offline-fixture-only'
$env:RUNNER_TEMP = $scratch
$global:amberDraftQaState = @{}


function ConvertTo-FixtureResponse {
    param($Value)
    ConvertTo-Json -InputObject $Value -Depth 8 | ConvertFrom-Json -NoEnumerate
}

function Throw-FixtureHttpStatus {
    param([Net.HttpStatusCode]$Code)
    $response = [Net.Http.HttpResponseMessage]::new($Code)
    throw [Microsoft.PowerShell.Commands.HttpResponseException]::new('Fixture HTTP status', $response)
}

function Invoke-RestMethod {
    param([uri]$Uri, [hashtable]$Headers, [int]$MaximumRedirection, [int]$TimeoutSec, [string]$ErrorAction,
          [string]$Method, [string]$InFile, [string]$ContentType, [string]$Body)
    if ($Headers.Authorization -cne 'Bearer fixture-token-never-transmitted' -or $MaximumRedirection -ne 0 -or
        $Uri.Scheme -cne 'https' -or $Uri.UserInfo -or !$Uri.IsDefaultPort) { throw 'Wrong transport boundary' }
    if ($Uri.AbsolutePath -cnotmatch '^/repos/(ayr1k/(?:amber-launcher|AmberE))(/.+)$') { throw 'Unexpected repository' }
    $repo = $Matches[1]
    $path = $Matches[2]
    $state = $global:amberDraftQaState
    $target = $state.targets[$repo]
    $draft = $state.drafts[$repo] | Select-Object -First 1
    $releasePath = "/releases/$($target.id)"
    if ($Uri.Host -ceq 'uploads.github.com' -and $path -ceq "$releasePath/assets" -and $Method -ceq 'Post') {
        if (!$draft -or !$draft.draft -or $Body) { throw 'Upload reached an invalid draft' }
        $state.uploads++
        $asset = [pscustomobject]@{ name = (Get-Item -LiteralPath $InFile).Name; size = (Get-Item -LiteralPath $InFile).Length
            state = 'uploaded'; digest = 'sha256:' + (Get-FileHash -LiteralPath $InFile -Algorithm SHA256).Hash.ToLowerInvariant() }
        if ($Uri.Query -cne "?name=$($asset.name)" -or $ContentType -cne 'application/octet-stream') { throw 'Wrong upload' }
        if ($state.corruptUpload) { $asset.digest = 'sha256:' + ('0' * 64) }
        $state.inventory[$repo] += $asset
        return $asset
    }
    if ($Uri.Host -cne 'api.github.com' -or $InFile) { throw 'Unexpected network request' }
    if ($Method -ceq 'Post' -and $path -ceq '/releases') {
        $state.creates++
        $data = $Body | ConvertFrom-Json
        if ($ContentType -cne 'application/json; charset=utf-8' -or $data.draft -ne $true -or
            $data.prerelease -ne $false -or $data.generate_release_notes -ne $false -or
            $data.tag_name -cne 'v1.8.0-windows' -or $data.target_commitish -cne $target.sha -or
            $data.make_latest -cne 'false' -or $draft) { throw 'Unsafe create request' }
        $new = @{
            id = $target.id; url = "$($Uri.AbsoluteUri)/$($target.id)"; draft = $true; prerelease = $false
            tag_name = $data.tag_name; target_commitish = $data.target_commitish
        }
        if ($state.wrongResponseRepo -ceq $repo) { $new.url = "https://api.github.com/repos/wrong/repo/releases/$($target.id)" }
        $state.drafts[$repo] = @($new)
        if ($state.createsTag -ceq $repo) {
            $state.refs[$repo] = @{ ref = 'refs/tags/v1.8.0-windows'; object = @{ type = 'commit'; sha = $target.sha } }
        }
        if ($state.suppressCreateResponse -ceq $repo) { Throw-FixtureHttpStatus Conflict }
        return ConvertTo-FixtureResponse $new
    }
    if ($Method) { throw 'Unexpected mutation' }
    switch ($path) {
        "/git/commits/$($target.sha)" {
            return @{ sha = $target.sha; url = $Uri.AbsoluteUri; tree = @{ sha = 'e' * 40 } }
        }
        '/contents/RELEASE-SOURCE.json' {
            if ($repo -cne 'ayr1k/AmberE' -or $Uri.Query -cne "?ref=$($target.sha)") { throw 'Unexpected projection lookup' }
            $tree = if ($state.wrongSourceTree) { 'f' * 40 } else { 'e' * 40 }
            $record = @{ schema = 1; product = 'AmberE'; version = '1.8.0'
                upstreamRepository = 'ayr1k/amber-launcher'; upstreamTree = $tree } | ConvertTo-Json
            $bytes = [Text.Encoding]::UTF8.GetBytes($record)
            return @{ type = 'file'; path = 'RELEASE-SOURCE.json'; encoding = 'base64'
                size = $bytes.Length; content = [Convert]::ToBase64String($bytes) }
        }
        '/releases' {
            if ($state.paginate -ceq $repo -and $Uri.Query -ceq '?per_page=100&page=1') {
                return ,@(1..100 | ForEach-Object { @{ tag_name = "v0.0.$_" } })
            }
            if ($Uri.Query -cnotmatch '^\?per_page=100&page=[12]$') { throw 'Invalid pagination' }
            if ($state.hideFromList -ceq $repo) { return ConvertTo-FixtureResponse @() }
            return ConvertTo-FixtureResponse @($state.drafts[$repo])
        }
        $releasePath {
            if ($state.delayNewRead -ceq $repo -and $draft -and !$state.sawAbsentRead) {
                $state.sawAbsentRead = $true
                Throw-FixtureHttpStatus NotFound
            }
            if (!$draft) { Throw-FixtureHttpStatus NotFound }
            return ConvertTo-FixtureResponse $draft
        }
        "$releasePath/assets" { return ConvertTo-FixtureResponse @($state.inventory[$repo]) }
        '/git/ref/tags/v1.8.0-windows' { return $state.refs[$repo] }
        '/git/ref/tags/v1.8.0' { return $state.numericRefs[$repo] }
        default { throw 'Unexpected API request' }
    }
}

function Assert-Stage {
    param([int]$Writes, [int]$Creates, [string]$ExpectedFailure)
    $global:amberDraftQaState.uploads = 0
    $global:amberDraftQaState.creates = 0
    $env:AMBER_RELEASE_DRAFT_TOKEN = 'fixture-token-never-transmitted'
    $failure = ''
    if (!$ExpectedFailure) { $ExpectedFailure = '' }
    try { & $stager | Out-Null }
    catch { $failure = $_.Exception.Message }
    if ($failure -ne $ExpectedFailure -or $global:amberDraftQaState.uploads -ne $Writes -or
        $global:amberDraftQaState.creates -ne $Creates) {
        throw "Unexpected result, creates=$($global:amberDraftQaState.creates), uploads=$($global:amberDraftQaState.uploads), failure=$failure"
    }
}

Push-Location $scratch
try {
    $state = $global:amberDraftQaState
    $state.targets = @{
        'ayr1k/amber-launcher' = @{ id = 12; sha = $env:GITHUB_SHA }
        'ayr1k/AmberE' = @{ id = 34; sha = $env:AMBERE_RELEASE_SOURCE_SHA }
    }
    $state.drafts = @{}
    $state.inventory = @{ 'ayr1k/amber-launcher' = @(); 'ayr1k/AmberE' = @() }
    $state.refs = @{}
    $state.numericRefs = @{}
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

    $ambe = 'ayr1k/AmberE'
    $amber = 'ayr1k/amber-launcher'
    $state.wrongSourceTree = $true
    Assert-Stage -ExpectedFailure "Source projection does not match the launcher tree for $ambe"
    $state.wrongSourceTree = $false
    $wrongDraft = @{ id = 34; url = "https://api.github.com/repos/$ambe/releases/34"; tag_name = 'v1.8.0-windows'
        draft = $false; prerelease = $false; target_commitish = $env:AMBERE_RELEASE_SOURCE_SHA }
    $state.drafts[$ambe] = @($wrongDraft)
    Assert-Stage -ExpectedFailure "Wrong draft or source target for $ambe"
    $wrongDraft.draft = $true
    $wrongDraft.tag_name = 'v1.8.0'
    Assert-Stage -ExpectedFailure "Conflicting numeric release for $ambe v1.8.0"
    $wrongDraft.tag_name = 'v1.8.0-windows'
    $wrongDraft.url = "https://api.github.com/repos/$amber/releases/34"
    Assert-Stage -ExpectedFailure "Wrong draft or source target for $ambe"
    $wrongDraft.url = "https://api.github.com/repos/$ambe/releases/34"
    $wrongDraft.target_commitish = 'c' * 40
    Assert-Stage -ExpectedFailure "Wrong draft or source target for $ambe"
    $wrongDraft.target_commitish = $env:AMBERE_RELEASE_SOURCE_SHA
    $state.drafts[$ambe] = @($wrongDraft, $wrongDraft)
    Assert-Stage -ExpectedFailure "Multiple releases claim v1.8.0-windows for $ambe"
    $state.drafts.Clear()
    $state.refs[$ambe] = @{ ref = 'refs/tags/v1.8.0-windows'; object = @{ type = 'tag'; sha = $env:AMBERE_RELEASE_SOURCE_SHA } }
    Assert-Stage -ExpectedFailure "Conflicting tag for $ambe v1.8.0-windows"
    $state.refs[$ambe].object.type = 'commit'
    $state.refs[$ambe].object.sha = 'c' * 40
    Assert-Stage -ExpectedFailure "Conflicting tag for $ambe v1.8.0-windows"
    $state.refs.Clear()
    $state.numericRefs[$ambe] = @{ ref = 'refs/tags/v1.8.0' }
    Assert-Stage -ExpectedFailure "Conflicting numeric tag for $ambe v1.8.0"
    $state.numericRefs.Clear()

    # A failed creation leaves only an unpublished draft. A subsequent run finds it.
    $state.createsTag = $amber
    Assert-Stage -Creates 1 -ExpectedFailure "Unexpected tag change while staging $amber"
    $state.drafts.Clear()
    $state.refs.Clear()
    $state.createsTag = $null
    $state.wrongResponseRepo = $amber
    Assert-Stage -Creates 1 -ExpectedFailure "Wrong draft or source target for $amber"
    $state.drafts.Clear()
    $state.wrongResponseRepo = $null

    $state.paginate = $ambe
    $state.hideFromList = $ambe
    $state.delayNewRead = $ambe
    Assert-Stage -Creates 2 -Writes 4
    if (!$state.sawAbsentRead) { throw 'Expected a delayed per-ID draft read' }
    $state.hideFromList = $null
    Assert-Stage
    $state.inventory[$ambe] = @($state.inventory[$ambe][0])
    Assert-Stage -Writes 1
    Assert-Stage
    $state.inventory[$ambe][0].digest = 'sha256:' + ('0' * 64)
    Assert-Stage -ExpectedFailure 'Conflicting draft asset AmberE-1.8.0-Setup-x64.exe'
    $state.inventory[$ambe] = @()
    $state.corruptUpload = $true
    Assert-Stage -Writes 1 -ExpectedFailure 'Conflicting draft asset AmberE-1.8.0-Setup-x64.exe'
    $state.inventory[$amber] = @()
    $state.inventory[$ambe] = @()
    $state.corruptUpload = $false
    $state.targets[$amber].id = 469961866
    $state.targets[$amber].sha = '77aaea1eb5d1ccb9f5d44f12c5931c5b18a70fc6'
    $state.targets[$ambe].sha = '633253399b55f8a6e596711f3f27d2a6898c3400'
    $state.hideFromList = $amber
    $state.drafts[$amber][0].id = 469961866
    $state.drafts[$amber][0].url = "https://api.github.com/repos/$amber/releases/469961866"
    $state.drafts[$amber][0].target_commitish = $state.targets[$amber].sha
    $state.drafts.Remove($ambe)
    $env:AMBER_RECOVER_DRAFT = 'true'
    Assert-Stage -ExpectedFailure 'The recovery must use the original two draft sources'
    $env:AMBER_RELEASE_SOURCE_SHA = $state.targets[$amber].sha
    $env:AMBERE_RELEASE_SOURCE_SHA = $state.targets[$ambe].sha
    foreach ($product in @('AMBER','AmberE')) {
        $path = "releases/1.8.0/$product-1.8.0-Setup-x64.exe.provenance.json"
        $provenance = Get-Content -Raw -LiteralPath $path | ConvertFrom-Json
        $provenance.commit = $env:AMBER_RELEASE_SOURCE_SHA
        $provenance | ConvertTo-Json | Set-Content -LiteralPath $path
    }
    $state.suppressCreateResponse = $ambe
    Assert-Stage -Creates 1 -Writes 4
    Assert-Stage
    Add-Content -LiteralPath 'releases/1.8.0/AMBER-1.8.0-Setup-x64.exe' -Value 'changed'
    Assert-Stage -ExpectedFailure 'Setup differs from the tested batch for AMBER'
    'DRAFT_HANDOFF_FIXTURE_OK'
} finally {
    Pop-Location
    Remove-Variable -Name amberDraftQaState -Scope Global
}
