# Builds openGym on Windows without Docker: installs dependencies and builds the frontend.
# Run from anywhere:  powershell -ExecutionPolicy Bypass -File windows\build.ps1
# Re-run it after pulling new changes. Needs Node 22+ (https://nodejs.org).
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js is not installed or not on PATH. Install Node 22 or newer.' }
$major = [int]((node -v).TrimStart('v').Split('.')[0])
if ($major -lt 22) { throw "Node $major found, need 22 or newer." }

function Step($dir, [scriptblock]$cmd) {
  Push-Location (Join-Path $root $dir)
  try { & $cmd; if ($LASTEXITCODE -ne 0) { throw "failed in $dir (exit $LASTEXITCODE)" } } finally { Pop-Location }
}

Write-Host '== API dependencies (no AI Coach) ==' -ForegroundColor Cyan
Step 'api' { npm ci --omit=dev --omit=optional }

Write-Host '== Frontend dependencies ==' -ForegroundColor Cyan
Step 'frontend' { npm ci --ignore-scripts }

Write-Host '== Frontend build ==' -ForegroundColor Cyan
Step 'frontend' { npm run build }

if (-not (Test-Path (Join-Path $root '.env'))) {
  Copy-Item (Join-Path $root '.env.example') (Join-Path $root '.env')
  Write-Host 'Created .env from .env.example. Review RP_ID / ORIGIN / WEB_PORT before first start.' -ForegroundColor Yellow
}
Write-Host 'Build done. Start it with windows\start.ps1 (or start.cmd).' -ForegroundColor Green
