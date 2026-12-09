# Autopush: snapshots the working tree and pushes to origin.
# Registered as a Windows Scheduled Task that runs every 10 minutes.
# Log: .tools/autopush.log (gitignored)

$ErrorActionPreference = 'Continue'
$Repo = Split-Path -Parent $PSScriptRoot
$Branch = 'master'
$LogDir = Join-Path $Repo '.tools'
$Log = Join-Path $LogDir 'autopush.log'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

function Write-Log([string]$Message) {
    $line = '{0} {1}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Message
    Add-Content -Path $Log -Value $line
}

Set-Location $Repo

# 1. Commit any changes so progress is visible on GitHub.
if (git status --porcelain) {
    git add -A
    $stamp = Get-Date -Format 'yyyy-MM-dd HH:mm'
    git commit -m "auto: snapshot $stamp" | Out-Null
    if ($LASTEXITCODE -eq 0) { Write-Log "committed snapshot $stamp" }
    else { Write-Log 'commit failed' }
}

# 2. Push if local is ahead of the remote branch.
$null = git rev-list --count "origin/$Branch..$Branch" 2>$null
if ($LASTEXITCODE -ne 0) {
    $ahead = 1  # remote branch unknown; try to push
} else {
    $ahead = [int](git rev-list --count "origin/$Branch..$Branch")
}

if ($ahead -gt 0) {
    $out = git push origin $Branch 2>&1
    if ($LASTEXITCODE -eq 0) { Write-Log "pushed to origin/$Branch" }
    else { Write-Log ('push failed: ' + (($out | Out-String).Trim())) }
}
