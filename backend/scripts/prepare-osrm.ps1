# Downloads a small Geofabrik extract and prepares OSRM datasets for the
# foot, bike and car profiles. Requires Docker Desktop. Development only.
param(
    [string]$Region = "andorra",
    [string]$OsrmImage = "osrm/osrm-backend:v5.25.0"
)

$ErrorActionPreference = "Stop"

$backendRoot = Split-Path -Parent $PSScriptRoot
$dataDir = Join-Path $backendRoot "data"
$osrmDir = Join-Path $dataDir "osrm"
New-Item -ItemType Directory -Force $dataDir, $osrmDir | Out-Null

$pbf = Join-Path $dataDir "$Region-latest.osm.pbf"
if (-not (Test-Path $pbf)) {
    $url = "https://download.geofabrik.de/europe/$Region-latest.osm.pbf"
    Write-Host "Downloading $url"
    Invoke-WebRequest -Uri $url -OutFile $pbf
}
Write-Host "Using $pbf ($((Get-Item $pbf).Length) bytes)"

foreach ($profile in @("foot", "bike", "car")) {
    $profilePbf = Join-Path $osrmDir "$profile.osm.pbf"
    Copy-Item $pbf $profilePbf -Force

    Write-Host "=== OSRM $profile: extract ==="
    docker run --rm -v "${osrmDir}:/data" $OsrmImage `
        osrm-extract -p "/opt/$profile.lua" "/data/$profile.osm.pbf"
    if ($LASTEXITCODE -ne 0) { throw "osrm-extract failed for $profile" }

    Write-Host "=== OSRM $profile: partition ==="
    docker run --rm -v "${osrmDir}:/data" $OsrmImage `
        osrm-partition "/data/$profile.osrm"
    if ($LASTEXITCODE -ne 0) { throw "osrm-partition failed for $profile" }

    Write-Host "=== OSRM $profile: customize ==="
    docker run --rm -v "${osrmDir}:/data" $OsrmImage `
        osrm-customize "/data/$profile.osrm"
    if ($LASTEXITCODE -ne 0) { throw "osrm-customize failed for $profile" }
}

Write-Host "OSRM datasets ready in $osrmDir"
