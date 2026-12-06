# Release preparation

## Windows and Linux releases from 1.8.1

Use the [Windows and Linux release workflow](https://github.com/ayr1k/amber-launcher/actions/workflows/release-windows-linux181.yml) from the reviewed `main` commit with the exact AMBER and AmberE source SHAs. The AmberE source projection must bind to that AMBER commit and tree. Keep the existing `amber-release-build` review and require the documented authorization to cover both platforms and editions. Use a temporary directory outside the checkout for the Linux Electron runtime cache.

Verify the exact installers for both editions on Windows and Linux. Exercise a real CurseForge download and installation with AMBER services unavailable and no user-supplied key. Verify the same installed file is enabled after restart. On Linux, also verify a fresh install and an upgrade that preserves existing data. Seal the two drafts only after both platforms pass in the same run. Compare the published installer digests with the approved batch before updating the website and Hong Kong mirror. The [1.8.1 protected run](https://github.com/ayr1k/amber-launcher/actions/runs/47609065261) records this validation.

For a Windows/Linux-only release, use a platform-specific stable tag such as `v1.8.1-windows-linux`. Older clients look for a numeric stable tag and could offer a release with no compatible installer on macOS. Keep the download catalogue on the latest compatible version for each platform. Version 1.8.1 is the first client in this release line that recognizes the Windows/Linux tag.

For each subsequent release, test the previous public launcher on both supported platforms and editions. Start from **About → Check for updates**, select the matching installer, download and verify it, confirm installation, then reopen the launcher to verify the version and retained data. Check both GitHub and the Hong Kong update source, and confirm the older macOS client receives no Windows/Linux update.

## Earlier release workflows

See [CurseForge integration](CURSEFORGE-ACCESS.md). Use .github/workflows/release-verify.yml with the reviewed exact source SHA. The manual workflow must be present on the default branch before it can be dispatched. The default workflow, main-branch CI and pull requests build verification artifacts without a bundled CurseForge key. GitHub stores them as Actions artifacts. Packaging does not publish a Release.

The manual public_channel=true build runs only in the amber-release-build environment for the original main branch. Require reviewers, restrict it to main, and disable bypass. Only after CurseForge has granted written authorization for the maintainer-owned backend, set the environment's non-secret AMBER_CURSEFORGE_APPROVED_API_BASE and AMBER_CURSEFORGE_PROVIDER_APPROVAL_ID. The build accepts only the reviewed backend route and writes its non-secret descriptor. This draft uses a reserved fixture pin and rejects public packaging until a deployable pin is reviewed. The backend build does not bundle a CurseForge API key.

The ordinary direct API mode accepts an authorized private process key at runtime. Use the relay contract fixtures for backend offline review.

The stable channel requires CurseForge to work in both editions. Before approving an actual release, test the exact public configuration on a clean Windows profile with no local AMBER_CURSEFORGE_API_KEY override, prior settings, or content cache. Search CurseForge for a current project and open its detail and version list. Select a third-party-downloadable file for the target game version and confirm the client downloads and validates the expected upstream file hash. Repeat in both editions. Record build SHA and channel, project and file IDs, resulting hash and pass/fail. Keep credentials, headers, temporary URLs and personal paths out of the evidence. A mocked result or keyless CI artifact cannot satisfy this gate. If no authorized credential path exists or the real test fails, hold the release.

Local entry: pnpm release:verify-build --source-sha SHA. Direct node invocation also needs --pnpm PATH_TO_PNPM_CJS. Use --windows-only for local checks. The three-repository stable verifier requires all platforms. The entry verifies a clean checkout, installs locked dependencies, runs regressions and smoke tests, builds both editions, exports fixed-commit source and records hashes in build-inventory.json.

The operational SOP lives in ayr1k/ayr1k.github.io:ops/RELEASE-SOP.md. Verify the Link release on its public download path before enabling its installation entry in the launcher Release.

## Windows public direct build

The backend workflow remains available separately. The Windows direct workflow is manual, uses the original repository's current main commit, and starts with a secret-free preflight. It checks the exact dispatch SHA, source checkout, authorization record, and environment rules. The build job rechecks protection after approval. Previews and normal CI use their existing configuration.

1. Confirm the issuer permits distribution of the dedicated application credential in both Windows installers and its use on the official CurseForge API and Edge CDN. Keep a reviewed record on main in the Windows client approval register. Use an issuer record only when a reviewer verified the evidence. The internal record for this controlled acceptance is amber-cf-windows-owner-2026-12-04. Its source is the repository maintainer's statement about issuer authorization. The maintainer supplied no issuer reference. This record carries no independent verification of the issuer's grant. A release reviewer must confirm the recorded scope is sufficient for the intended run.
2. Use amber-release-build with authorized Required reviewers, administrative bypass disabled and exactly the Branch rule main. Keep AMBER_CURSEFORGE_PUBLIC_CLIENT_CREDENTIAL in Environment secrets. For this maintainer record, add the separate Environment secret AMBER_CURSEFORGE_PUBLIC_CLIENT_BINDING with value <approval-id>:<64 lowercase SHA-256 digits>. Supply the fingerprint already derived by the credential custodian. The build computes its own digest from the credential and requires an exact match bound to the chosen record. An absent, malformed or mismatched binding stops packaging. Keep both names absent from repository and organization Secrets. Keep both values out of workflow inputs, logs, committed source and artifacts.
3. After the workflow and record have been reviewed on main, dispatch **Reviewed Windows CurseForge direct build** from main with the exact reviewed SHA and the record's ID. The separate environment approval still applies. Dependencies, Electron setup, regressions and build checks run without credential inputs. The packager receives the credential and binding after a fresh source and protection check and removes them from its process environment before launching tools. The installed-app check uses both original Setup files and clean Windows profiles. It verifies AppleSkin for NeoForge 1.21.1, the official byte count and hashes, and the enabled state after restart with AMBER service domains blocked. The final step compares both Setup files' sizes and SHA-256 fingerprints against a pre-test snapshot. The binaries stay on the ephemeral runner. Publication is separate.

The **Windows release acceptance rehearsal** uses the same Windows commands and step timeouts in a same-repository pull request. It uses local-channel packages and the installed-app offline fixture. It has read-only permissions, runs outside the protected environment and uploads no artifacts. Completed stages report `WINDOWS_STAGE_SECONDS` without environment data. For a timed-out stage, use the GitHub step start and stop timestamps.

Authorized maintainers can calculate the fingerprint on a controlled machine using the hidden prompt below. An approved build computes the digest in memory and reports the match only. Use the exact credential bytes without trimming or adding a newline. Share or store the resulting binding only through the protected configuration.

~~~powershell
$secret = Read-Host 'Dedicated public client credential' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
try {
    if ($secret.Length -lt 1 -or $secret.Length -gt 512) { throw 'Invalid credential length' }
    $bytes = [byte[]]::new($secret.Length)
    for ($i = 0; $i -lt $bytes.Length; $i++) {
        $char = [Runtime.InteropServices.Marshal]::ReadInt16($ptr,2 * $i)
        if ($char -lt 33 -or $char -gt 126) { throw 'Invalid credential character' }
        $bytes[$i] = $char
    }
    [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($bytes)).ToLowerInvariant()
} finally {
    if ($null -ne $bytes) { [Array]::Clear($bytes,0,$bytes.Length) }
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    $secret.Dispose()
}
~~~

If the exact installers selected for release are built on a maintainer-controlled Windows host, repeat live acceptance there. Use restricted storage accessible only to authorized testers, and the same reviewed main SHA and approval record. Scope the authorized credential and binding to the build process. The local entry is:

~~~powershell
pnpm release:verify-build --source-sha <reviewed-sha> --windows-only --public --curseforge-public-direct
~~~

Anyone with a built installer can retrieve the embedded application credential. Keep both pre-release installers in restricted storage until authorized for release. Compare and retain hashes for the exact two installers used in acceptance. Install both into clean profiles without credential and binding environment overrides, block AMBER's domains, and check actual CurseForge search, compatible version, authorized download, upstream hash, install and persistence. Record only the reviewed SHA, file IDs, hashes and result. The protected hosted evidence applies to the two binaries installed during that run. A separately built release needs its own exact-asset acceptance evidence.

## Stage the exact tested Windows Setup pair

The protected Windows workflow defaults to verification. For staging, set `stage_windows_drafts` and provide the exact reviewed launcher main SHA and AmberE source-projection SHA. Wait for the existing `amber-release-build` reviewer in GitHub. After both real installs pass and the job confirms the frozen Setup identities, its last step creates or reuses unpublished `v1.8.0-windows` drafts through the GitHub REST API for `ayr1k/amber-launcher` and `ayr1k/AmberE`. It binds each draft to its full commit and validates both repositories before uploading to either. The approved AmberE commit must contain a root `RELEASE-SOURCE.json` with schema 1, product `AmberE`, version `1.8.0`, upstreamRepository `ayr1k/amber-launcher` and upstreamTree equal to the reviewed launcher source tree SHA. Keep both releases in draft during the job.

In the same protected environment, bind `AMBER_RELEASE_DRAFT_TOKEN` to a short-lived fine-grained token or installation token with only **Contents: read and write** on those two repositories. Keep this name out of repository and organization secrets. The default job token keeps read-only permissions. The draft writer receives its token only after both installs pass and the two original files compare byte-for-byte by size and SHA-256. It checks the public-channel provenance for this workflow run. It stages only the two Setup files and the matching provenance sidecars, each in its own pinned draft. It checks both destinations before writing, accepts matching uploads on retry, and stops on conflicts without replacing files. GitHub's stored byte sizes and SHA-256 are reported in the acceptance log.

Complete the platform inventory and source verification before publishing the drafts. The Windows direct-client grant covers the official API and Edge CDN on Windows. The 1.8.0 direct build is Windows x64. Keep the stable 1.7.12 release for macOS and Linux, and the 1.7.12 experimental FreeBSD asset. The dedicated workflow initially published the Windows release with the Latest label disabled. The platform inventory is determined by the exact release tag and its assets. Windows users already on 1.7.12 download the new Setup for their edition from the website once. Do not publish a numeric `v1.8.0` tag for the Windows-only inventory: shipped non-Windows updaters would treat that as a compatible update. Retain the current download pointers until both release manifests and the public downloads match the accepted assets. The same-batch acceptance applies only to the exact files in its own run. If a later run produces different bytes, retain the earlier draft unchanged and reconcile its partial state before retrying.

### Recover the empty AMBER draft from run 47468130843

The first protected run passed both live Windows installs, restart persistence and the Setup identity check. Its draft writer created AMBER draft 469961866, then stopped before uploading either Setup when GitHub did not return the new draft in the Release listing. Preserve that draft and its source target. The runner did not retain the tested Setup files.

Use the repaired workflow on its exact reviewed main commit with `stage_windows_drafts` and `recover_amber_draft` selected. The recovery fixes the product checkout at the original AMBER commit 77aaea1eb5d1ccb9f5d44f12c5931c5b18a70fc6 and requires AmberE source commit 633253399b55f8a6e596711f3f27d2a6898c3400. It verifies the new workflow SHA and the retained product source separately. Wait for an independent environment review and rerun both real installations before staging the new batch. The draft writer verifies the known AMBER draft by its ID and checks new drafts by the ID returned on creation. An incomplete or mismatched draft still stops the job.

### Publish the frozen 1.8.0 Windows drafts

The manually dispatched **Publish frozen Windows 1.8.0 releases** workflow runs only on the reviewed launcher main SHA. Its publish job requires approval in `amber-release-build` and uses only the existing Release writer credential. The independently verified [acceptance run](https://github.com/ayr1k/amber-launcher/actions/runs/47470979336) and the two frozen draft inventories are pinned in `prototype/scripts/windows-frozen-release180.json`. The job published the existing drafts by Release ID with Latest explicitly disabled and checked both public tag commits and the two original 1.7.12 Latest pointers. The AMBER maintainer later marked the Windows-only release Latest. Current public download documentation uses exact tags for each platform. If the run stops after one draft becomes public, check both exact Release IDs and the job result before resuming with the same gate. The publisher skips a matching public Release. Download and verify both public installers before cutting over the website.
