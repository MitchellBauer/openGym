# Updates this fork from upstream: backs up data, merges upstream/main without opening an editor,
# pushes to your fork, then rebuilds. Stop openGym (start.cmd window) before running this.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Check($what) { if ($LASTEXITCODE -ne 0) { throw "$what failed (exit $LASTEXITCODE). Nothing further was run." } }

Write-Host '== Backing up data ==' -ForegroundColor Cyan
$stamp = Get-Date -Format 'yyyy-MM-dd_HHmmss'
$backup = Join-Path (Split-Path -Parent $root) "openGym-backups\data-$stamp"
if (Test-Path (Join-Path $root 'data')) {
  New-Item -ItemType Directory -Force -Path $backup | Out-Null
  Copy-Item -Recurse -Force (Join-Path $root 'data\*') $backup
  Write-Host "Backed up to $backup"
}

Write-Host '== Fetching upstream ==' -ForegroundColor Cyan
git fetch upstream; Check 'git fetch upstream'

Write-Host '== Merging upstream/main ==' -ForegroundColor Cyan
git merge --no-edit upstream/main
if ($LASTEXITCODE -ne 0) {
  Write-Host 'Merge stopped (likely a conflict). Fix it, or run: git merge --abort' -ForegroundColor Yellow
  throw 'git merge failed'
}

Write-Host '== Pushing to your fork ==' -ForegroundColor Cyan
git push origin main; Check 'git push origin main'

Write-Host '== Rebuilding ==' -ForegroundColor Cyan
& (Join-Path $PSScriptRoot 'build.ps1')

Write-Host 'Updated. Check CHANGELOG.md and compare .env with .env.example, then run windows\start.cmd.' -ForegroundColor Green
