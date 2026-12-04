# Fixed source release preparation

See [CurseForge integration](CURSEFORGE-ACCESS.md). Use .github/workflows/release-verify.yml with the reviewed exact source SHA. The manual workflow must be present on the default branch before it can be dispatched. The default workflow, main-branch CI and pull requests build verification artifacts without a bundled CurseForge key. GitHub stores them as Actions artifacts. Packaging does not publish a Release.

The manual public_channel=true build runs only in the amber-release-build environment for the original main branch. Require reviewers, restrict it to main, and disable bypass. Only after CurseForge has granted written authorization for the maintainer-owned backend, set the environment's non-secret AMBER_CURSEFORGE_APPROVED_API_BASE and AMBER_CURSEFORGE_PROVIDER_APPROVAL_ID. The build accepts only the reviewed backend route and writes its non-secret descriptor. This draft uses a reserved fixture pin and rejects public packaging until a deployable pin is reviewed. The backend build does not bundle a CurseForge API key.

The ordinary direct API mode accepts an authorized private process key at runtime. Use the relay contract fixtures for backend offline review.

The stable channel requires CurseForge to work in both editions. Before approving an actual release, test the exact public configuration on a clean Windows profile with no local AMBER_CURSEFORGE_API_KEY override, prior settings, or content cache. Search CurseForge for a current project and open its detail and version list. Select a third-party-downloadable file for the target game version and confirm the client downloads and validates the expected upstream file hash. Repeat in both editions. Record build SHA and channel, project and file IDs, resulting hash and pass/fail. Keep credentials, headers, temporary URLs and personal paths out of the evidence. A mocked result or keyless CI artifact cannot satisfy this gate. If no authorized credential path exists or the real test fails, hold the release.

Local entry: pnpm release:verify-build --source-sha SHA. Direct node invocation also needs --pnpm PATH_TO_PNPM_CJS. Use --windows-only for local checks. The three-repository stable verifier requires all platforms. The entry verifies a clean checkout, installs locked dependencies, runs regressions and smoke tests, builds both editions, exports fixed-commit source and records hashes in build-inventory.json.

The operational SOP lives in ayr1k/ayr1k.github.io:ops/RELEASE-SOP.md. Verify the Link release on its public download path before enabling its installation entry in the launcher Release.

## Windows public direct build

The backend workflow remains available separately. The Windows direct workflow is manual, uses the original repository's current main commit, and starts with a secret-free preflight. It checks the exact dispatch SHA, source checkout, issuer record, and environment rules. The build job rechecks protection after approval. Previews and normal CI use their existing configuration.

1. Confirm the issuer permits the dedicated AMBER application credential to be distributed in both Windows installers and used on the official CurseForge API and Edge CDN. Add a reviewed entry to `prototype/desktop/curseforge-public-client-approvals180.mjs` on main. The dictionary key is the approval ID. The record needs `scope: 'amber-and-ambere-windows-public-api-and-edge'`, a non-sensitive `issuerReference`, and the exact credential's lower-case `credentialSha256`. Keep the underlying correspondence privately accessible to reviewers. A missing or incomplete record stops the workflow before any credential mapping.
2. In `amber-release-build`, select the authorized Required reviewers, disallow administrative bypass, and select one deployment rule of type Branch named `main`. Put `AMBER_CURSEFORGE_PUBLIC_CLIENT_CREDENTIAL` only in Environment secrets. Verify that the same name is absent from organization and repository Secrets, where a GitHub fallback could otherwise occur. Use a separately authorized application credential. Preview, staging, backend and ordinary development credentials are separate inputs.
3. After the workflow and register entry are reviewed on main, dispatch **Reviewed Windows CurseForge direct build** on main with the exact reviewed SHA and the record's ID. A release reviewer checks the run SHA and approval record before permitting the job. The credential is mapped only to its Windows build step. Dependency installation, regression tests, source export, and smoke checks receive no dedicated credential. A separate step in that same approved job installs both original Setup files in clean Windows profiles. It verifies search, the AppleSkin NeoForge 1.21.1 file, the installed byte count and both hashes, and the enabled state after restart. The launcher uses its bundled configuration with credential overrides absent and AMBER's service domains blocked. The test sends normal HTTPS requests through the launcher and captures no traffic or request headers. The workflow records installer names, SHA-256 and the acceptance summary. The installers stay on the ephemeral runner with no download artifact or publication step.

Authorized maintainers can calculate the fingerprint on a controlled machine from a hidden prompt. The protected build recomputes that digest and checks it against the reviewed record without reporting the credential or its digest. Avoid a fingerprint bootstrap job in public Actions because the log can be visible to readers of the repository. The owner's confirmation of the scope and Secret setup is a setup record. Enter an issuer authorization reference separately. Use the exact credential bytes without trimming or adding a newline. This PowerShell 7 procedure outputs only the fingerprint.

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

If the exact installers selected for release are built on a maintainer-controlled Windows host, repeat live acceptance there. Use restricted storage accessible only to authorized testers, and the same reviewed main SHA and approval record. Scope the authorized credential to the build process. The local entry is:

~~~powershell
pnpm release:verify-build --source-sha <reviewed-sha> --windows-only --public --curseforge-public-direct
~~~

Anyone with a built installer can retrieve the embedded application credential. Keep both pre-release installers in restricted storage until authorized for release. Compare and retain hashes for the exact two installers used in acceptance. Install both into clean profiles without either credential environment variable, block AMBER's domains, and check actual CurseForge search, compatible version, authorized download, upstream hash, install and persistence. Record only the reviewed SHA, file IDs, hashes and result. The protected hosted evidence applies to the two binaries installed during that run. A separately built release needs its own exact-asset acceptance evidence.
