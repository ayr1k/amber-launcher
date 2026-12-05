# SPDX-License-Identifier: MPL-2.0
$ErrorActionPreference = 'Stop'

if ($env:GITHUB_ACTIONS -cne 'true' -or $env:GITHUB_EVENT_NAME -cne 'workflow_dispatch' -or
    $env:GITHUB_REPOSITORY -cne 'ayr1k/amber-launcher' -or $env:GITHUB_REF -cne 'refs/heads/main' -or
    $env:GITHUB_SHA -cnotmatch '^[a-f0-9]{40}$' -or $env:GITHUB_SHA -cne $env:AMBER_RELEASE_WORKFLOW_SHA -or
    $env:GITHUB_RUN_ID -cnotmatch '^[1-9][0-9]*$') {
    throw 'Draft staging requires the reviewed main workflow run'
}
if ($env:AMBER_CURSEFORGE_PUBLIC_CLIENT_CREDENTIAL -or $env:AMBER_CURSEFORGE_PUBLIC_CLIENT_BINDING -or
    $env:AMBER_CURSEFORGE_API_KEY) { throw 'Unexpected CurseForge credential in draft staging' }
if ([string]::IsNullOrWhiteSpace($env:AMBER_RELEASE_DRAFT_TOKEN) -or
    $env:AMBER_CURSEFORGE_PUBLIC_CLIENT_APPROVAL_ID -cnotmatch '^[a-z0-9-]{1,120}$') {
    throw 'Protected draft writer and reviewed acceptance record are required'
}

$releaseSource = $env:AMBER_RELEASE_SOURCE_SHA
$resume = $env:AMBER_RECOVER_DRAFT -ceq 'true'
if ($resume) {
    if ($releaseSource -cne '77aaea1eb5d1ccb9f5d44f12c5931c5b18a70fc6' -or
        $env:AMBERE_RELEASE_SOURCE_SHA -cne '633253399b55f8a6e596711f3f27d2a6898c3400') {
        throw 'The recovery must use the original two draft sources'
    }
} elseif ($releaseSource -cne $env:GITHUB_SHA) {
    throw 'The build source does not match the reviewed workflow'
}

$version = (Get-Content -Raw -LiteralPath package.json | ConvertFrom-Json).version
if ($version -cne '1.8.0') { throw 'This draft inventory requires version 1.8.0' }
$tag = "v$version-windows"
$runUrl = "https://github.com/ayr1k/amber-launcher/actions/runs/$env:GITHUB_RUN_ID"
$targets = @(
    @{ product = 'AMBER'; repo = 'ayr1k/amber-launcher'; target = $releaseSource },
    @{ product = 'AmberE'; repo = 'ayr1k/AmberE'; target = $env:AMBERE_RELEASE_SOURCE_SHA }
)
foreach ($target in $targets) {
    if ($target.target -cnotmatch '^[a-f0-9]{40}$') {
        throw "An immutable source commit is required for $($target.product)"
    }
}
$headers = @{
    Authorization = "Bearer $env:AMBER_RELEASE_DRAFT_TOKEN"
    Accept = 'application/vnd.github+json'
    'X-GitHub-Api-Version' = '2022-11-28'
}
Remove-Item Env:AMBER_RELEASE_DRAFT_TOKEN

function Invoke-DraftRequest {
    param([string]$Url, [string]$UploadFile, [string]$JsonBody, [switch]$AllowMissing, [switch]$AllowConflict)
    $request = @{ Uri = $Url; Headers = $headers; MaximumRedirection = 0; TimeoutSec = 120; ErrorAction = 'Stop' }
    if ($UploadFile) {
        $request.Method = 'Post'
        $request.InFile = $UploadFile
        $request.ContentType = 'application/octet-stream'
    }
    if ($JsonBody) {
        $request.Method = 'Post'
        $request.Body = $JsonBody
        $request.ContentType = 'application/json; charset=utf-8'
    }
    try {
        $response = Invoke-RestMethod @request
        return $response
    }
    catch {
        $status = [int]$_.Exception.Response.StatusCode
        if (($AllowMissing -and $status -eq 404) -or ($AllowConflict -and $status -in 409,422)) { return }
        throw "GitHub draft request failed (HTTP $status)"
    }
}

function Assert-DraftIdentity {
    param($Target, $Draft)
    if ([string]$Draft.id -cnotmatch '^[1-9][0-9]{0,18}$' -or
        $Draft.url -cne "https://api.github.com/repos/$($Target.repo)/releases/$($Draft.id)" -or
        $Draft.tag_name -cne $tag -or $Draft.draft -isnot [bool] -or !$Draft.draft -or
        $Draft.prerelease -isnot [bool] -or $Draft.prerelease -or
        $null -ne $Draft.published_at -or $Draft.target_commitish -cne $Target.target) {
        throw "Wrong draft or source target for $($Target.repo)"
    }
}

function Assert-TagState {
    param($Target)
    $path = "https://api.github.com/repos/$($Target.repo)"
    $ref = Invoke-DraftRequest "$path/git/ref/tags/$tag" -AllowMissing
    if ($ref -and ($ref.ref -cne "refs/tags/$tag" -or $ref.object.type -cne 'commit' -or $ref.object.sha -cne $Target.target)) {
        throw "Conflicting tag for $($Target.repo) $tag"
    }
    if (Invoke-DraftRequest "$path/git/ref/tags/v$version" -AllowMissing) {
        throw "Conflicting numeric tag for $($Target.repo) v$version"
    }
    return [bool]$ref
}

function Find-Draft {
    param($Target)
    $path = "https://api.github.com/repos/$($Target.repo)"
    $matches = @()
    for ($page = 1; $page -le 20; $page++) {
        $releases = @(Invoke-DraftRequest "$path/releases?per_page=100&page=$page")
        if ($releases.Count -gt 100) { throw "Invalid release listing for $($Target.repo)" }
        foreach ($release in $releases) {
            if ($release.tag_name -ieq "v$version") { throw "Conflicting numeric release for $($Target.repo) v$version" }
            if ($release.tag_name -ieq $tag) { $matches += $release }
        }
        if ($releases.Count -lt 100) { break }
        if ($page -eq 20) { throw "Incomplete release listing for $($Target.repo)" }
    }
    if ($matches.Count -gt 1) { throw "Multiple releases claim $tag for $($Target.repo)" }
    if ($matches.Count -eq 0) { return }
    Assert-DraftIdentity $Target $matches[0]
    return $matches[0]
}

function Read-PinnedDraft {
    param($Target, $Id, [switch]$AllowNotVisibleImmediately)
    if ([string]$Id -cnotmatch '^[1-9][0-9]{0,18}$') {
        throw "Invalid draft ID for $($Target.repo)"
    }
    $path = "https://api.github.com/repos/$($Target.repo)/releases/$Id"
    $attempts = if ($AllowNotVisibleImmediately) { 4 } else { 1 }
    for ($attempt = 1; $attempt -le $attempts; $attempt++) {
        $draft = Invoke-DraftRequest $path -AllowMissing:$AllowNotVisibleImmediately
        if ($draft) {
            Assert-DraftIdentity $Target $draft
            if ($draft.id -ne $Id) { throw "Draft ID changed for $($Target.repo)" }
            return $draft
        }
        if ($attempt -lt $attempts) { Start-Sleep -Seconds $attempt }
    }
    throw "Pinned draft is not readable by ID for $($Target.repo)"
}

function New-PinnedDraft {
    param($Target)
    $path = "https://api.github.com/repos/$($Target.repo)"
    $notes = @"
Windows x64 stable release. For a one-time Windows upgrade from 1.7.12, download and run the Setup for your edition from [the official website](https://amber.ayuki-ayr1k.com/#/download). macOS and Linux stable downloads and the experimental FreeBSD package remain on 1.7.12.

Windows x64 正式版。Windows 1.7.12 用户请从[官网下载页](https://amber.ayuki-ayr1k.com/#/download)下载并运行同版别安装包一次。macOS、Linux 稳定版和 FreeBSD 实验包继续使用 1.7.12。
"@
    $body = @{
        tag_name = $tag; target_commitish = $Target.target; name = "$($Target.product) $version (Windows x64)"
        body = $notes; draft = $true; prerelease = $false; make_latest = 'false'; generate_release_notes = $false
    } | ConvertTo-Json -Compress
    $created = Invoke-DraftRequest "$path/releases" -JsonBody $body -AllowConflict
    if ($created) {
        Assert-DraftIdentity $Target $created
        # GitHub can return the created object before it appears in the Release listing.
        return Read-PinnedDraft $Target $created.id -AllowNotVisibleImmediately
    }
    # Resolve a conflict by rereading the exact tag. A second POST is never sent here.
    $draft = Find-Draft $Target
    if (!$draft) {
        throw "Pinned draft creation could not be confirmed for $($Target.repo)"
    }
    return $draft
}

function Assert-Draft {
    param($Target)
    $path = "https://api.github.com/repos/$($Target.repo)"
    if ((Assert-TagState $Target) -ne $Target.tagWasPresent) {
        throw "Unexpected tag change while staging $($Target.repo)"
    }
    $null = Read-PinnedDraft $Target $Target.id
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
        $source.commit -cne $releaseSource -or $source.channel -cne 'public' -or $source.workflow -cne $runUrl -or
        $source.curseForgePublicClientApproval -cne $env:AMBER_CURSEFORGE_PUBLIC_CLIENT_APPROVAL_ID) {
        throw "Unexpected Setup provenance for $($target.product)"
    }
    @{ target = $target; files = @($setup, $provenance) }
}
function Assert-EditionSource {
    param($Target, [string]$UpstreamTree)
    $path = "https://api.github.com/repos/$($Target.repo)/contents/RELEASE-SOURCE.json?ref=$($Target.target)"
    $file = Invoke-DraftRequest $path
    try {
        if ($file.type -cne 'file' -or $file.path -cne 'RELEASE-SOURCE.json' -or $file.encoding -cne 'base64' -or
            $file.size -lt 1 -or $file.size -gt 4096 -or $file.content.Length -gt 8192) { throw 'Invalid source record' }
        $source = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($file.content)) | ConvertFrom-Json
        if ($source.schema -ne 1 -or $source.product -cne $Target.product -or $source.version -cne $version -or
            $source.upstreamRepository -cne 'ayr1k/amber-launcher' -or $source.upstreamTree -cne $UpstreamTree) {
            throw 'Wrong source record'
        }
    } catch { throw "Source projection does not match the launcher tree for $($Target.repo)" }
}

# Inspect both repositories and all existing assets before making any changes.
foreach ($plan in $plans) {
    $target = $plan.target
    $path = "https://api.github.com/repos/$($target.repo)"
    $commit = Invoke-DraftRequest "$path/git/commits/$($target.target)"
    if ($commit.sha -cne $target.target -or $commit.url -cne "$path/git/commits/$($target.target)") {
        throw "Source commit is absent for $($target.repo)"
    }
    if ($target.product -ceq 'AMBER') {
        $upstreamTree = $commit.tree.sha
        if ($upstreamTree -cnotmatch '^[a-f0-9]{40}$') { throw 'Reviewed launcher tree is absent' }
    } else {
        Assert-EditionSource $target $upstreamTree
    }
    $target.tagWasPresent = Assert-TagState $target
    $draft = Find-Draft $target
    if ($resume -and $target.product -ceq 'AMBER') {
        $knownId = 469961866
        if ($draft -and $draft.id -ne $knownId) { throw 'The existing AMBER release is a different draft' }
        $draft = Read-PinnedDraft $target $knownId
    }
    if ($draft) {
        $target.id = $draft.id
        $assets = @(Assert-Draft $target)
        foreach ($file in $plan.files) { [void](Test-ExistingAsset $file $assets) }
    }
}
foreach ($plan in $plans) {
    $target = $plan.target
    if (!$target.id) {
        $target.id = (New-PinnedDraft $target).id
    }
    $assets = @(Assert-Draft $target)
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
