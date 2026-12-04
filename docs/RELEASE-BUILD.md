# Fixed source release preparation

See [CurseForge integration](CURSEFORGE-ACCESS.md). Use .github/workflows/release-verify.yml with the reviewed exact source SHA. The manual workflow must be present on the default branch before it can be dispatched. The default workflow, main-branch CI and pull requests build verification artifacts without a bundled CurseForge key. GitHub stores them as Actions artifacts. Packaging does not publish a Release.

The manual public_channel=true build runs only in the amber-release-build environment for the original main branch. Require reviewers, restrict it to main, and disable bypass. Only after CurseForge has granted written authorization for the maintainer-owned backend, set the environment's non-secret AMBER_CURSEFORGE_APPROVED_API_BASE and AMBER_CURSEFORGE_PROVIDER_APPROVAL_ID. The build accepts only the reviewed backend route and writes its non-secret descriptor. This draft uses a reserved fixture pin and rejects public packaging until a deployable pin is reviewed. The launcher never bundles a CurseForge API key.

The direct API remains available only with an authorized private process key supplied at runtime. Use the relay contract fixtures for offline review.

The stable channel requires CurseForge to work in both editions. Before approving an actual release, test the exact public configuration on a clean Windows profile with no local AMBER_CURSEFORGE_API_KEY override, prior settings, or content cache. Search CurseForge for a current project and open its detail and version list. Select a third-party-downloadable file for the target game version and confirm the client downloads and validates the expected upstream file hash. Repeat in both editions. Record build SHA and channel, project and file IDs, resulting hash and pass/fail. Keep credentials, headers, temporary URLs and personal paths out of the evidence. A mocked result or keyless CI artifact cannot satisfy this gate. If no authorized credential path exists or the real test fails, hold the release.

Local entry: pnpm release:verify-build --source-sha SHA. Direct node invocation also needs --pnpm PATH_TO_PNPM_CJS. Use --windows-only for local checks. The three-repository stable verifier requires all platforms. The entry verifies a clean checkout, installs locked dependencies, runs regressions and smoke tests, builds both editions, exports fixed-commit source and records hashes in build-inventory.json.

The operational SOP lives in ayr1k/ayr1k.github.io:ops/RELEASE-SOP.md. Verify the Link release on its public download path before enabling its installation entry in the launcher Release.

## Windows public direct build candidate

The existing hosted workflow still uses its reviewed backend configuration. The separate Windows direct mode is off by default. Its committed approval register starts empty, and ordinary private runtime credentials cannot activate it. The register must identify the issuer's approval for distributing the dedicated application credential in both Windows installers and using it on the official API and Edge CDN. Record a non-sensitive evidence reference, the `amber-and-ambere-windows-public-api-and-edge` scope, and the SHA-256 of that specific credential. A CI variable by itself is insufficient.

After that approval is verified, a reviewed main-only release job with required reviewers can supply `AMBER_CURSEFORGE_PUBLIC_CLIENT_APPROVAL_ID` and the dedicated environment secret `AMBER_CURSEFORGE_PUBLIC_CLIENT_CREDENTIAL`. Do not share this binding with developer, preview, or backend environments. The workflow has no binding for these inputs yet. The fixed-source Windows entry for that future job is:

```powershell
pnpm release:verify-build --source-sha <reviewed-sha> --windows-only --public --curseforge-public-direct
```

The verifier removes the dedicated value before dependency installation, regression tests, source export, and app smoke checks. Only the Windows packaging step receives it, and the packager removes it from its environment before loading build tools. The verified value is included in the two installations for normal startup without a private environment key. Anyone receiving those installers can retrieve the application credential. Never include a credential whose issuer requires it to remain confidential. Keep build output and source records separate, and publish only the approved release inventory.

Use a disposable Windows runner to install both Setup files into clean profiles, clear both credential environment variables, block AMBER's domains, and verify direct search, exact-file download, byte verification, and installation. Test credentials belong only in an isolated fixture. The default workflow and release branch have no path that packages one.
