# SPDX-License-Identifier: MPL-2.0
$ErrorActionPreference = 'Stop'

if ($env:GITHUB_ACTIONS -cne 'true' -or $env:GITHUB_EVENT_NAME -cne 'workflow_dispatch' -or
    $env:GITHUB_REPOSITORY -cne 'ayr1k/amber-launcher' -or $env:GITHUB_REF -cne 'refs/heads/main' -or
    $env:GITHUB_SHA -cnotmatch '^[a-f0-9]{40}$' -or $env:GITHUB_SHA -cne $env:AMBER_RELEASE_SOURCE_SHA -or
    $env:GITHUB_RUN_ID -cnotmatch '^[1-9][0-9]*$') {
    throw 'Draft staging requires the reviewed main workflow run'
}
if ($env:AMBER_CURSEFORGE_PUBLIC_CLIENT_CREDENTIAL -or $env:AMBER_CURSEFORGE_PUBLIC_CLIENT_BINDING -or
    $env:AMBER_CURSEFORGE_API_KEY) { throw 'Unexpected CurseForge credential in draft staging' }
if ([string]::IsNullOrWhiteSpace($env:AMBER_RELEASE_DRAFT_TOKEN) -or
    $env:AMBER_CURSEFORGE_PUBLIC_CLIENT_APPROVAL_ID -cnotmatch '^[a-z0-9-]{1,120}$') {
    throw 'Protected draft writer and reviewed acceptance record are required'
}

$version = (Get-Content -Raw -LiteralPath package.json | ConvertFrom-Json).version
if ($version -cne '1.8.0') { throw 'This draft inventory requires version 1.8.0' }
$tag = "v$version"
$runUrl = "https://github.com/ayr1k/amber-launcher/actions/runs/$env:GITHUB_RUN_ID"
$targets = @(
    @{ product = 'AMBER'; repo = 'ayr1k/amber-launcher'; id = $env:AMBER_DRAFT_ID; target = $env:GITHUB_SHA },
    @{ product = 'AmberE'; repo = 'ayr1k/AmberE'; id = $env:AMBERE_DRAFT_ID; target = $env:AMBERE_RELEASE_SOURCE_SHA }
)
foreach ($target in $targets) {
    if ($target.id -cnotmatch '^[1-9][0-9]{0,18}$' -or $target.target -cnotmatch '^[a-f0-9]{40}$') {
        throw "Draft ID and immutable source commit are required for $($target.product)"
    }
}
$headers = @{
    Authorization = "Bearer $env:AMBER_RELEASE_DRAFT_TOKEN"
    Accept = 'application/vnd.github+json'
    'X-GitHub-Api-Version' = '2022-11-28'
}
Remove-Item Env:AMBER_RELEASE_DRAFT_TOKEN

function Invoke-DraftRequest {
    param([string]$Url, [string]$UploadFile, [switch]$AllowMissing)
    $request = @{ Uri = $Url; Headers = $headers; MaximumRedirection = 0; TimeoutSec = 120; ErrorAction = 'Stop' }
    if ($UploadFile) {
        $request.Method = 'Post'
        $request.InFile = $UploadFile
        $request.ContentType = 'application/octet-stream'
    }
    try { Invoke-RestMethod @request }
    catch {
        $status = [int]$_.Exception.Response.StatusCode
        if ($AllowMissing -and $status -eq 404) { return }
        throw "GitHub draft request failed (HTTP $status)"
    }
}

function Assert-Draft {
    param($Target)
    $path = "https://api.github.com/repos/$($Target.repo)"
    $commit = Invoke-DraftRequest "$path/git/commits/$($Target.target)"
    if ($commit.sha -cne $Target.target) { throw "Source commit is absent for $($Target.repo)" }
    $draft = Invoke-DraftRequest "$path/releases/$($Target.id)"
    if ([string]$draft.id -cne $Target.id -or $draft.tag_name -cne $tag -or
        $draft.draft -ne $true -or $draft.prerelease -ne $false -or
        $draft.target_commitish -cne $Target.target) { throw "Wrong draft or source target for $($Target.repo)" }
    $release = Invoke-DraftRequest "$path/releases/tags/$tag" -AllowMissing
    if ($release -and ([string]$release.id -cne $Target.id -or $release.draft -ne $true)) {
        throw "Conflicting release for $($Target.repo) $tag"
    }
    $ref = Invoke-DraftRequest "$path/git/ref/tags/$tag" -AllowMissing
    if ($ref -and ($ref.object.type -cne 'commit' -or $ref.object.sha -cne $Target.target)) {
        throw "Conflicting tag for $($Target.repo) $tag"
    }
    $assets = @(Invoke-DraftRequest "$path/releases/$($Target.id)/assets?per_page=100")
    if ($assets.Count -ge 100) { throw "Unreviewed asset listing for $($Target.repo)" }
    return $assets
}

function Test-ExistingAsset {
    param($Candidate, [array]$Assets)
    $match = @($Assets | Where-Object { $_.name -ieq $Candidate.name })
    if ($match.Count -eq 0) { return $false }
    if ($match.Count -ne 1 -or $match[0].name -cne $Candidate.name -or $match[0].state -cne 'uploaded' -or
        $match[0].size -ne $Candidate.bytes -or $match[0].digest -cne "sha256:$($Candidate.sha256)") {
        throw "Conflicting draft asset $($Candidate.name)"
    }
    return $true
}

function Get-LocalAsset {
    param([string]$Name)
    $file = Get-Item -LiteralPath "releases/$version/$Name"
    if ($file.PSIsContainer -or ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $file.Length -le 0) {
        throw "Invalid release file $Name"
    }
    return @{
        name = $Name; path = $file.FullName; bytes = $file.Length
        sha256 = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    }
}

$receipt = @(Get-Content -Raw -LiteralPath (Join-Path $env:RUNNER_TEMP 'windows-verification-installers.json') | ConvertFrom-Json)
if ($receipt.Count -ne 2) { throw 'Expected both tested Setup identities' }
$plans = foreach ($target in $targets) {
    $setup = Get-LocalAsset "$($target.product)-$version-Setup-x64.exe"
    $record = @($receipt | Where-Object { $_.name -ceq $setup.name })
    if ($record.Count -ne 1 -or $record[0].bytes -ne $setup.bytes -or $record[0].sha256 -cne $setup.sha256) {
        throw "Setup differs from the tested batch for $($target.product)"
    }
    $provenance = Get-LocalAsset "$($setup.name).provenance.json"
    $source = Get-Content -Raw -LiteralPath $provenance.path | ConvertFrom-Json
    if ($source.product -cne $target.product -or $source.version -cne $version -or $source.dirty -ne $false -or
        $source.commit -cne $env:GITHUB_SHA -or $source.channel -cne 'public' -or $source.workflow -cne $runUrl -or
        $source.curseForgePublicClientApproval -cne $env:AMBER_CURSEFORGE_PUBLIC_CLIENT_APPROVAL_ID) {
        throw "Unexpected Setup provenance for $($target.product)"
    }
    @{ target = $target; files = @($setup, $provenance) }
}
# Plan both repositories before changing either of them.
foreach ($plan in $plans) {
    $assets = @(Assert-Draft $plan.target)
    foreach ($file in $plan.files) { [void](Test-ExistingAsset $file $assets) }
}
foreach ($plan in $plans) {
    foreach ($file in $plan.files) {
        $assets = @(Assert-Draft $plan.target)
        if (Test-ExistingAsset $file $assets) { continue }
        $name = [uri]::EscapeDataString($file.name)
        $target = $plan.target
        $uploaded = Invoke-DraftRequest "https://uploads.github.com/repos/$($target.repo)/releases/$($target.id)/assets?name=$name" -UploadFile $file.path
        if (!(Test-ExistingAsset $file @($uploaded))) { throw "GitHub did not return the uploaded asset $($file.name)" }
    }
}
foreach ($plan in $plans) {
    $assets = @(Assert-Draft $plan.target)
    foreach ($file in $plan.files) {
        if (!(Test-ExistingAsset $file $assets)) { throw "Missing draft asset $($file.name)" }
        "DRAFT_ASSET_VERIFIED $($plan.target.repo) $($plan.target.id) $($file.name) $($file.bytes) sha256:$($file.sha256)"
    }
}
