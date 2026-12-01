# Fixed source release preparation

The local preparation branch changes package version to 1.8.0; this does not authorize publication. Use .github/workflows/release-verify.yml with the reviewed exact source SHA. Default mode builds local-channel verification artifacts. public_channel=true selects the protected amber-release-build environment and its existing CurseForge configuration. Both modes publish nothing.

Local entry: pnpm release:verify-build --source-sha SHA. Direct node invocation also needs --pnpm PATH_TO_PNPM_CJS. Use --windows-only only for developer verification; the three-repository stable verifier rejects incomplete platform output. Use --public only with protected public-build configuration already present; never pass private build values in command arguments or logs.

The entry requires a clean checkout and stable version, installs locked dependencies, runs bounded regressions/build/site/release/smoke checks, builds both editions, exports fixed-commit source and records hashes in build-inventory.json. Artifact channel, source and signatures remain explicit. Existing packaging scripts already force publish:never.

The operational SOP lives in ayr1k/ayr1k.github.io:ops/RELEASE-SOP.md. Link must be verified and publicly downloadable before a launcher Release enables its installation route. Do not infer visibility, publication or website deployment permission from this build.
