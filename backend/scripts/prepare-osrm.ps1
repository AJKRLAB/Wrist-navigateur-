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

$profiles = @(
    @{ Name = "foot"; Lua = "foot.lua" },
    @{ Name = "bike"; Lua = "bicycle.lua" },
    @{ Name = "car"; Lua = "car.lua" }
)
foreach ($profile in $profiles) {
    $name = $profile.Name
    $profilePbf = Join-Path $osrmDir "$name.osm.pbf"
    Copy-Item $pbf $profilePbf -Force

    Write-Host "=== OSRM ${name}: extract ($($profile.Lua)) ==="
    docker run --rm -v "${osrmDir}:/data" $OsrmImage `
        osrm-extract -p "/opt/$($profile.Lua)" "/data/$name.osm.pbf"
    if ($LASTEXITCODE -ne 0) { throw "osrm-extract failed for $name" }

    Write-Host "=== OSRM ${name}: partition ==="
    docker run --rm -v "${osrmDir}:/data" $OsrmImage `
        osrm-partition "/data/$name.osrm"
    if ($LASTEXITCODE -ne 0) { throw "osrm-partition failed for $name" }

    Write-Host "=== OSRM ${name}: customize ==="
    docker run --rm -v "${osrmDir}:/data" $OsrmImage `
        osrm-customize "/data/$name.osrm"
    if ($LASTEXITCODE -ne 0) { throw "osrm-customize failed for $name" }
}

Write-Host "OSRM datasets ready in $osrmDir"
