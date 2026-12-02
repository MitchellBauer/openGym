# Starts openGym on Windows without Docker: the Node API plus windows\serve.mjs (the nginx stand-in).
# Ctrl+C stops both. Data lives in <repo>\data, same as the Docker setup, so it is portable.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root '.env'

if (-not (Test-Path $envFile)) { throw '.env is missing. Run windows\build.ps1 first (it creates one from .env.example).' }
if (-not (Test-Path (Join-Path $root 'frontend\dist\index.html'))) { throw 'frontend\dist is missing. Run windows\build.ps1 first.' }
if (-not (Test-Path (Join-Path $root 'api\node_modules'))) { throw 'api\node_modules is missing. Run windows\build.ps1 first.' }

# Same values docker-compose.yml sets for the api container. Real environment wins over .env.
if (-not $env:DATA_DIR)    { $env:DATA_DIR = Join-Path $root 'data' }
if (-not $env:TRUST_PROXY) { $env:TRUST_PROXY = '1' }   # serve.mjs overwrites X-Forwarded-For with the real peer
New-Item -ItemType Directory -Force -Path $env:DATA_DIR | Out-Null

$api = Start-Process -FilePath node -ArgumentList @("--env-file=$envFile", 'server.js') `
  -WorkingDirectory (Join-Path $root 'api') -NoNewWindow -PassThru
try {
  Start-Sleep -Seconds 2
  if ($api.HasExited) { throw "API exited immediately (code $($api.ExitCode)). Check the output above." }
  node "--env-file=$envFile" (Join-Path $PSScriptRoot 'serve.mjs')
} finally {
  if ($api -and -not $api.HasExited) { Stop-Process -Id $api.Id -Force }
}
