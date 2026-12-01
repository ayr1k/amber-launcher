$ErrorActionPreference='Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {throw 'Requires disposable hosted Windows'}
$version=(Get-Content package.json -Raw | ConvertFrom-Json).version
$previous=if($version -like '1.8.*'){'1.7.12'}else{'1.7.11'}
$out=Join-Path $env:RUNNER_TEMP ('sdk11-'+[guid]::NewGuid())
New-Item -ItemType Directory $out | Out-Null
foreach ($name in @('AMBER','AmberE')){
 $repo=if($name -ceq 'AMBER'){'amber-launcher'}else{'AmberE'}
 $release=Invoke-RestMethod "https://api.github.com/repos/ayr1k/$repo/releases/tags/v$previous"
 $asset=$release.assets | Where-Object name -CEQ "$name-$previous-Setup-x64.exe"
 if($asset.digest -notmatch '^sha256:[a-f0-9]{64}$'){throw 'No prior checksum'}
 $prior=Join-Path $out "$name-prior.exe";Invoke-WebRequest $asset.browser_download_url -OutFile $prior
 if((Get-FileHash $prior).Hash -ne $asset.digest.Substring(7)){throw 'Prior checksum mismatch'}
 $dest=Join-Path $out $name
 foreach($phase in @('before','after')){
  $installer=if($phase -eq 'before'){$prior}else{(Resolve-Path "releases/$version/$name-$version-Setup-x64.exe").Path}
  $p=Start-Process $installer -ArgumentList "/S /currentuser /D=$dest" -WindowStyle Hidden -Wait -PassThru
  if($p.ExitCode -ne 0){throw 'Installer failed'}
  node scripts/qa-plugin-upgrade1712.mjs $phase (Join-Path $dest "$name.exe") (Join-Path $env:APPDATA $name) (Join-Path $dest 'resources/app/desktop/plugin-kit')
  if($LASTEXITCODE -ne 0){throw "Plugin upgrade failed $phase"}
 }
}
