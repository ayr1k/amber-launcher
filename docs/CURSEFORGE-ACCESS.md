# CurseForge release access

AMBER and AmberE use the existing CurseForge browse, details, versions and install views. Private builds can use a directly authorized runtime credential. Public builds refuse packaging without a protected build environment and a configured provider approval record. The build embeds only the pinned AMBER route and its non-secret approval reference. The old client credential is unavailable to public packaging.

The review build pins `https://amber-relay.invalid/api/curseforge/v1/`. Public packaging rejects that pin. `prototype/worker/curseforge-staging-relay180.mjs` binds the existing Node handler and the real CDN adapter to an ephemeral Windows preview session on `127.0.0.1`. It accepts only the session proof and the reviewed AppleSkin project and file. The service validates official metadata and uses the same download transport as the upstream staging smoke. Production needs its own reviewed mount, provider approval, trusted audience and region policy, and egress. Application code must never derive location from a fabricated or client-supplied header.

- The read-only API allows Minecraft categories, search, project detail, version list and exact file detail. The binary route accepts only positive numeric project and file IDs. It has no user-provided upstream URL, upstream auth header or upstream host selection.
- Each file request reads current author permissions and current official file metadata before opening the stream. It requires file availability, exact identity, an official CDN address, size and a SHA-1. The server accepts a bounded open-ended Range and streams bytes without storing them. The shared transport follows only the exact first-response HTTPS CDN handoff for the same file, with credentials omitted on the new origin. The service strips provider tokens from metadata and returns no-store responses. The client retains the existing hash and size verification before installation.
- The upstream metadata uses the fixed public AMBER service user agent and hosting's actual egress. The host must prevent edge or application caches, log only counts and status, omit query credentials and tokens, and coordinate the per-minute quota if serving multiple instances. The runtime enable check is the immediate stop. A denied author, audience, region, or upstream credential stops the request.
- Verify locally with `node --test tests/curseforge-backend180.test.mjs` from `prototype`. The focused socket test runs through the staging entry point with offline provider responses.
- Build both local Windows previews from the reviewed commit with `node scripts/package-editions.mjs --stage-only amber ambere`. Then run `node scripts/qa-curseforge-relay180.mjs`. This drives the content UI and real install workflow in hidden, disposable profiles, checking the installed file size and SHA-1. The default run uses file fixtures through the same loopback adapter.
- To use actual AppleSkin bytes, dispatch `CurseForge Windows staging acceptance` once from the reviewed `main` commit. Confirm that the staging approval covers the Windows egress and this preview, then use the existing `amber-curseforge-staging` reviewer gate. The build runs without the key. Only the QA relay process receives `STAGING_KEY` in the verification step. The clients receive an ephemeral loopback proof. The runner emits per-edition status with no upstream credentials or payloads. This preview verifies the user flow. Final acceptance also requires the approved HTTPS service and both clean installed release candidates.
- For release acceptance, record the maintainer-confirmed AMBER service scope and a public-safe approval reference for the named backend, audience, region, egress and CDN delivery. Mount the handler using a verified identity policy, a managed service credential and vendor quotas. Pin that exact HTTPS service in the client, repeat the install acceptance in both clean releases, and check a denied file and the kill switch. Keep public packaging disabled until these checks are complete.

The current [CurseForge API terms](https://support.curseforge.com/support/solutions/articles/9000207405-curse-forge-3rd-party-api-terms-and-conditions) cover credentials, identity/location and API data storage. The [API reference](https://docs.curseforge.com/rest-api/#get-mod-file-download-url) documents the authenticated download-address lookup and the file API. Neither is a project-specific grant for this deployment.

## Production preflight

The Linux, Nginx and systemd candidate is documented in [Production relay deployment](../ops/curseforge/README.md).

Record the exact approved AMBER HTTPS base with the /api/curseforge/v1/ suffix and trailing slash. Record a public-safe reference for the maintainer-confirmed approval. Check the actual service, audience, region, egress and authenticated file delivery against that scope. Update the exact source pin in curseforge-approved180.mjs through a reviewed commit once that endpoint is established.

The hosting adapter must mount createCurseForgeBackend with createCurseForgeCdnAdapter. It needs a server-only service key, an enable switch, trusted audience and region policy, and the approved global and per-identity limits. Use a trusted ingress or hosting context for the policy. The current desktop sends no application credential or user token to this service. Confirm that the approved policy can accept that request shape before deployment. Coordinate quotas across replicas when applicable. The production runtime owns the key and access to it.

Use the amber-release-build GitHub environment with required reviewers and an exact main-only deployment-branch policy. Set these two non-secret environment variables:

- AMBER_CURSEFORGE_APPROVED_API_BASE is the exact reviewed HTTPS pin.
- AMBER_CURSEFORGE_PROVIDER_APPROVAL_ID is the public-safe reference carried in both installer configurations.

After the production service is ready and the pin is on main, run the existing verify-only build. Use the full reviewed main SHA.

```powershell
gh workflow run release-verify.yml --repo ayr1k/amber-launcher --ref main -f "source_sha=$sha" -f public_channel=true
```

Compare the downloaded artifact digests with build-inventory.json. Verify the AMBER and AmberE Windows x64 installers in clean disposable Windows profiles. After installing each, check that the bundled desktop/curseforge-approved-backend.json matches the reviewed base and public-safe reference. Use Content Download, choose CurseForge, search AppleSkin, open the project, choose the approved file and install it in a matching disposable game instance. Wait for the task and managed install transaction to finish. Check that the installed list shows the exact enabled project and file version. Compare the local JAR length and SHA-1 against the verified metadata for that version. Repeat for the other edition.

The following relay probe takes no credential. Run it only from an accepted client network against the approved AMBER service, once that service is ready. It uses the same known project and file used in staging and checks search, project distribution permission, the file list, exact metadata, and downloaded bytes. Keep the separate clean-installer UI check above.

```powershell
$ErrorActionPreference = 'Stop'
$base = [uri]$env:AMBER_CURSEFORGE_APPROVED_API_BASE
if (!$base.IsAbsoluteUri -or $base.Scheme -cne 'https' -or !$base.IsDefaultPort -or
    $base.UserInfo -or $base.Query -or $base.Fragment -or $base.Host.EndsWith('.invalid') -or
    $base.AbsolutePath -cne '/api/curseforge/v1/') { throw 'Expected the approved AMBER HTTPS base.' }
function Get-ReleaseProbeJson([string]$route) {
    (Invoke-RestMethod -Uri ([uri]::new($base, $route)) -MaximumRedirection 0).data
}
$projectId = 248787
$fileId = 7854442
$projectPath = "mods/$projectId"
$filePath = "$projectPath/files/$fileId"
$hits = @(Get-ReleaseProbeJson 'mods/search?gameId=432&classId=6&searchFilter=AppleSkin&pageSize=20')
$project = Get-ReleaseProbeJson $projectPath
$file = Get-ReleaseProbeJson $filePath
if ($hits.id -notcontains $projectId -or $project.id -ne $projectId -or
    $project.allowModDistribution -isnot [bool] -or !$project.allowModDistribution -or
    $file.modId -ne $projectId -or $file.id -ne $fileId -or
    $file.isAvailable -eq $false -or $file.fileLength -le 0) { throw 'Release probe metadata did not match.' }
$game = $file.gameVersions | Where-Object { $_ -match '^\d+(?:\.\d+){1,2}$' } | Select-Object -First 1
if (!$game) { throw 'Release probe has no game version.' }
$versions = @(Get-ReleaseProbeJson "$projectPath/files?gameVersion=$game&pageSize=50")
if ($versions.id -notcontains $fileId) { throw 'Release probe file is missing from the version list.' }
$expected = ($file.hashes | Where-Object { $_.algo -eq 1 } | Select-Object -First 1).value
if ($expected -notmatch '^[a-fA-F0-9]{40}$') { throw 'Release probe SHA-1 is missing.' }
$temporary = New-TemporaryFile
try {
    Invoke-WebRequest -Uri ([uri]::new($base, "$filePath/content")) -MaximumRedirection 0 -OutFile $temporary.FullName
    $actual = (Get-FileHash -LiteralPath $temporary.FullName -Algorithm SHA1).Hash
    if ((Get-Item -LiteralPath $temporary.FullName).Length -ne $file.fileLength -or $actual -ine $expected) {
        throw 'Release probe file failed the size or SHA-1 check.'
    }
    "CURSEFORGE_PRODUCTION_PROBE_OK $projectId/$fileId $($file.fileLength) $actual"
} finally {
    Remove-Item -LiteralPath $temporary.FullName
}
```

