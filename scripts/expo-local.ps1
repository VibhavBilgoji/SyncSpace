# Runs the whole of SyncSpace on this laptop, for when the venue Wi-Fi fails. See docs/EXPO.md.
#
#   .\scripts\expo-local.ps1 -Prepare        once, while online: build the server and the web app
#   .\scripts\expo-local.ps1                 run it offline: http://localhost:3000, Ctrl+C stops
#   .\scripts\expo-local.ps1 -Check          start on a throwaway database, run the smoke test, stop
#   .\scripts\expo-local.ps1 -KeepLiveAwake  no local stack: ping the LIVE API every 10 minutes
#
# It needs MongoDB 8 running natively on localhost:27017. The demo password is read from
# .env.production.local (DEMO_PASSWORD) and is never printed. The local signing keys are made on
# first use in .expo\secrets.env, which is ignored by git.
param(
    [switch]$Prepare,
    [switch]$Check,
    [switch]$KeepLiveAwake,
    # Only if port 3000 cannot be freed: the web app on another port (use that port in the browser).
    [int]$WebPort = 3000
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$state = Join-Path $root ".expo"
New-Item -ItemType Directory -Force $state | Out-Null
$liveApi = "https://syncspace-api-latest.onrender.com"

function Test-Url([string]$url, [int]$seconds = 3) {
    try {
        $answer = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec $seconds
        return $answer.StatusCode -eq 200
    } catch {
        return $false
    }
}

function Wait-Url([string]$url, [string]$what, [int]$tries = 60) {
    for ($i = 0; $i -lt $tries; $i++) {
        if (Test-Url $url) { return }
        Start-Sleep -Seconds 1
    }
    throw "$what did not answer at $url. See the logs in $state."
}

function Read-Setting([string]$file, [string]$name) {
    if (-not (Test-Path $file)) { return $null }
    foreach ($line in Get-Content $file) {
        if ($line -match "^\s*$name=(.*)$") { return $Matches[1].Trim().Trim('"').Trim("'") }
    }
    return $null
}

function New-Key {
    $bytes = New-Object byte[] 32
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    return [Convert]::ToBase64String($bytes)
}

function Assert-Free([int]$port) {
    $held = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    if ($held) {
        throw "Port $port is already in use by process $($held[0].OwningProcess). Close that window first."
    }
}

function Set-WebEnvironment {
    # These win over apps\web\.env.local, which points at the live API.
    $env:API_ORIGIN = "http://localhost:8080"
    $env:NEXT_PUBLIC_WS_URL = "ws://localhost:8080"
}

if ($KeepLiveAwake) {
    Write-Host "Pinging $liveApi every 10 minutes. Leave this window open. Ctrl+C stops."
    while ($true) {
        $ok = Test-Url "$liveApi/healthz" 90
        Write-Host ("{0}  {1}" -f (Get-Date -Format "HH:mm:ss"), $(if ($ok) { "awake" } else { "NOT ANSWERING" }))
        Start-Sleep -Seconds 600
    }
}

$server = Join-Path $root "target\release\server.exe"
$seed = Join-Path $root "target\release\seed.exe"
$next = Join-Path $root "apps\web\node_modules\next\dist\bin\next"
$marker = Join-Path $root "apps\web\.next\expo-local.txt"

if ($Prepare) {
    Write-Host "1/3 Building the browser CRDT package"
    pnpm --dir apps/web wasm
    if ($LASTEXITCODE -ne 0) { throw "the Wasm build failed" }
    Write-Host "2/3 Building the server and the seed program (release)"
    cargo build --release -p server --bin server --bin seed
    if ($LASTEXITCODE -ne 0) { throw "the server build failed" }
    Write-Host "3/3 Building the web app for localhost"
    Set-WebEnvironment
    pnpm --dir apps/web build
    if ($LASTEXITCODE -ne 0) { throw "the web build failed" }
    Set-Content -Path $marker -Value "built for http://localhost:8080" -Encoding ascii
    Write-Host "Ready. Run .\scripts\expo-local.ps1 to start (no internet needed)."
    exit 0
}

if (-not ((Test-Path $server) -and (Test-Path $seed) -and (Test-Path $marker))) {
    throw "Not prepared (or the web app was rebuilt for something else). Run .\scripts\expo-local.ps1 -Prepare while online."
}

$mongo = Get-NetTCPConnection -LocalPort 27017 -State Listen -ErrorAction SilentlyContinue
if (-not $mongo) {
    throw "MongoDB is not listening on localhost:27017. Start it (an administrator PowerShell: Start-Service MongoDB)."
}

$password = Read-Setting (Join-Path $root ".env.production.local") "DEMO_PASSWORD"
if (-not $password) { throw "DEMO_PASSWORD is not set in .env.production.local" }

$secrets = Join-Path $state "secrets.env"
if (-not (Test-Path $secrets)) {
    Set-Content -Path $secrets -Encoding ascii -Value @("JWT_SECRET=$(New-Key)", "TICKET_SECRET=$(New-Key)")
}

Assert-Free 8080
Assert-Free $WebPort

$database = if ($Check) { "syncspace_expo_check" } else { "syncspace_expo_local" }
$env:PORT = "8080"
$env:MONGODB_URI = "mongodb://localhost:27017"
$env:MONGODB_DB = $database
$env:JWT_SECRET = Read-Setting $secrets "JWT_SECRET"
$env:TICKET_SECRET = Read-Setting $secrets "TICKET_SECRET"
$web = "http://localhost:$WebPort"
$env:ALLOWED_ORIGINS = $web
$env:COOKIE_SECURE = "false"
$env:SNAPSHOT_INTERVAL_SECS = "2"
$env:RUST_LOG = "warn"

$started = @()
$result = 0
try {
    Write-Host "Starting the API on http://localhost:8080 (database $database)"
    $started += Start-Process -FilePath $server -PassThru -WindowStyle Hidden `
        -RedirectStandardOutput "$state\server.log" -RedirectStandardError "$state\server.err.log"
    Wait-Url "http://localhost:8080/healthz" "The API"

    Write-Host "Preparing the demo data (nothing changes if it is already there)"
    $env:SEED_PASSWORD = $password
    $workspaces = if ($Check) { @("SyncSpace Expo", "Engineering Team") } else { @("SyncSpace Expo") }
    foreach ($name in $workspaces) {
        & $seed --workspace $name | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "seeding $name failed" }
    }
    Remove-Item Env:SEED_PASSWORD

    Write-Host "Starting the web app on $web"
    Set-WebEnvironment
    $started += Start-Process -FilePath "node" -PassThru -WindowStyle Hidden `
        -ArgumentList "`"$next`"", "start", "-p", "$WebPort" -WorkingDirectory (Join-Path $root "apps\web") `
        -RedirectStandardOutput "$state\web.log" -RedirectStandardError "$state\web.err.log"
    Wait-Url "$web/login" "The web app"

    if ($Check) {
        Write-Host "Running the smoke test against the local stack"
        $env:LIVE_URL = $web
        $env:DEMO_PASSWORD = $password
        pnpm --dir e2e exec playwright test -c live.config.ts
        $result = $LASTEXITCODE
        Remove-Item Env:DEMO_PASSWORD, Env:LIVE_URL
    } else {
        Write-Host ""
        Write-Host "SyncSpace is running: $web"
        Write-Host "Accounts: vibhav@syncspace.demo (Admin), sparsh@syncspace.demo (Editor),"
        Write-Host "suyash@syncspace.demo (Viewer). Password: DEMO_PASSWORD in .env.production.local."
        Write-Host "Keep this window open. Ctrl+C stops everything."
        while ($true) {
            Start-Sleep -Seconds 5
            foreach ($process in $started) {
                if ($process.HasExited) { throw "a part of the stack stopped. See the logs in $state." }
            }
        }
    }
} finally {
    # Only what this script started.
    foreach ($process in $started) {
        if ($process -and -not $process.HasExited) { Stop-Process -Id $process.Id -Force }
    }
}
exit $result
