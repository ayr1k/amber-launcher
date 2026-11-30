# SPDX-License-Identifier: MPL-2.0
# Exercise real current-user installer upgrades only on disposable hosted Windows.
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_OS -ne 'Windows' -or $env:AMBER_TEST_RUNNER -ne 'github-hosted' -or $env:GITHUB_ACTIONS -ne 'true') {
  throw 'A disposable GitHub-hosted Windows runner is required'
}
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$out = Join-Path $env:RUNNER_TEMP ('plugins-upgrade-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $out | Out-Null
$results = @()
function Install-TestPackage($installer, $directory) {
  $setup = Start-Process -FilePath $installer -ArgumentList "/S /currentuser /D=$directory" -Wait -PassThru -WindowStyle Hidden
  if ($setup.ExitCode -ne 0) { throw "Installer exited $($setup.ExitCode)" }
}
function Test-Startup($program, $profile, $name) {
  $env:AMBER_SMOKE_ROOT = $profile
  $log = Join-Path $out ($name + '.log')
  $p = Start-Process -FilePath $program -ArgumentList '--smoke-test' -PassThru -WindowStyle Hidden -RedirectStandardOutput $log -RedirectStandardError ($log+'.stderr')
  if (!$p.WaitForExit(60000)) { $p.Kill(); throw "Startup timeout $name" }
  $p.WaitForExit()
  if ($p.ExitCode -ne 0 -or !(Select-String -LiteralPath $log -Pattern 'AMBER_DESKTOP_AND_IPC_OK' -Quiet)) { throw "Installed startup failed $name" }
}
foreach ($name in @('AMBER','AmberE')) {
  $repo = if ($name -ceq 'AMBER') {'amber-launcher'} else {'AmberE'}
  $digest = if ($name -ceq 'AMBER') {'d2b96eb8c191ef01475395524401c376a5439f6b6a8d5e0f34e5aa073dd4d9be'} else {'012ef5206940e3a78f4b3199f5f75ff9431485bd68eff146f78538cac1069c63'}
  $prior = Join-Path $out "$name-prior.exe"
  Invoke-WebRequest "https://github.com/ayr1k/$repo/releases/download/v1.7.10/$name-1.7.10-Setup-x64.exe" -OutFile $prior
  if ((Get-FileHash -LiteralPath $prior).Hash -ne $digest) { throw 'Prior installer digest mismatch' }
  $dir = Join-Path $out "$name-program"
  $profile = Join-Path $env:APPDATA $name
  $library = Join-Path $profile 'library'
  New-Item -ItemType Directory -Force -Path $library | Out-Null
  @{schema=1;path=$library;onboarded=$false} | ConvertTo-Json | Set-Content (Join-Path $profile 'storage.json') -Encoding utf8NoBOM
  $marker = Join-Path $library 'qa-world.txt'
  [IO.File]::WriteAllText($marker,'existing library')
  Install-TestPackage $prior $dir
  $exe = Join-Path $dir "$name.exe"
  $meta = Join-Path $dir 'resources/app/package.json'
  if ((Get-Content $meta -Raw | ConvertFrom-Json).version -ne '1.7.10') { throw 'Previous edition missing' }
  Test-Startup $exe $profile "$name-previous"
  $current = Join-Path $root "releases/1.7.11/$name-1.7.11-Setup-x64.exe"
  Install-TestPackage $current $dir
  if ((Get-Content $meta -Raw | ConvertFrom-Json).version -ne '1.7.11') { throw 'Preview upgrade missing' }
  Test-Startup $exe $profile "$name-preview"
  if ((Test-Path (Join-Path $profile 'community-plugins')) -or (Test-Path (Join-Path $profile 'developer-mode.json'))) {throw 'Upgrade activated plugins'}
  if ([IO.File]::ReadAllText($marker) -ne 'existing library') {throw 'Existing library changed'}
  $backup = (Get-Content "$env:LOCALAPPDATA/$name/previous-program.txt" -Raw).Trim()
  if ((Get-Content "$backup/resources/app/package.json" -Raw | ConvertFrom-Json).version -ne '1.7.10') {throw 'Previous program backup missing'}
  $results += @{product=$name;from='1.7.10';to='1.7.11';previousAndCurrentInstalledStartup='passed';libraryPreserved=$true;defaultOff=$true}
}
$results | ConvertTo-Json | Set-Content (Join-Path $root 'review174/plugins/upgrade.json') -Encoding utf8NoBOM

