param(
  [int]$Port = 3002,
  [int]$MaxPortTries = 20,
  [int]$DbWaitSeconds = 60,
  [int]$DockerWaitSeconds = 120,
  [bool]$AutoStartDocker = $true,
  [switch]$ForceUnlock,
  [switch]$KillBlockingProcesses,
  [switch]$SkipDocker,
  [switch]$SkipDbSync,
  [switch]$SkipSeed,
  [switch]$SkipInstall
)

$ErrorActionPreference = 'Stop'

function Write-Step($msg) {
  Write-Host "==> $msg" -ForegroundColor Cyan
}

function Invoke-Checked([string]$label, [scriptblock]$cmd) {
  Write-Step $label
  & $cmd
  if ($LASTEXITCODE -ne 0) {
    throw "$label failed with exit code $LASTEXITCODE"
  }
}

function Start-DockerDesktopIfPossible() {
  $candidates = @(
    (Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'Docker\Docker\Docker Desktop.exe'),
    (Join-Path $env:LocalAppData 'Programs\Docker\Docker\Docker Desktop.exe')
  ) | Where-Object { $_ -and (Test-Path $_) }

  if ($candidates.Count -gt 0) {
    $exe = ([string]$candidates[0]).Trim()
    Write-Host ("Starting Docker Desktop: '{0}'" -f $exe) -ForegroundColor Yellow
    try {
      if (Test-Path $exe) {
        Start-Process -FilePath $exe | Out-Null
        return
      }
    } catch {
      Write-Host "Failed to start Docker Desktop via exe: $($_.Exception.Message)" -ForegroundColor Yellow
      # fall through to service attempt
    }
  }

  try {
    $svc = Get-Service -Name 'com.docker.service' -ErrorAction Stop
    if ($svc.Status -ne 'Running') {
      Write-Host 'Starting Windows service: com.docker.service' -ForegroundColor Yellow
      Start-Service -Name 'com.docker.service' -ErrorAction Stop
    }
  } catch {
    # Best-effort only
  }
}

function Wait-For-Docker([int]$seconds) {
  $deadline = (Get-Date).AddSeconds($seconds)
  while ($true) {
    try {
      docker info | Out-Null
      return
    } catch {
      if ((Get-Date) -ge $deadline) {
        throw "Docker is still not reachable after ${seconds}s. Ensure Docker Desktop is running, then re-run."
      }
      Start-Sleep -Seconds 2
    }
  }
}

function Test-PortInUse([int]$p) {
  try {
    $conn = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction Stop
    return $true
  } catch {
    return $false
  }
}

function Find-FreePort([int]$start, [int]$maxTries) {
  $p = $start
  for ($i = 0; $i -le $maxTries; $i++) {
    if (-not (Test-PortInUse $p)) { return $p }
    $p++
  }
  throw "No free port found starting at $start (tried $maxTries increments)."
}

function Stop-ListenerOnPort([int]$p) {
  try {
    $listeners = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction Stop
  } catch {
    return
  }

  foreach ($l in $listeners) {
    if ($null -ne $l.OwningProcess -and $l.OwningProcess -gt 0) {
      try {
        $proc = Get-Process -Id $l.OwningProcess -ErrorAction Stop
        Write-Host "Stopping process $($proc.ProcessName) (PID $($proc.Id)) listening on port $p" -ForegroundColor Yellow
        Stop-Process -Id $proc.Id -Force -ErrorAction Stop
      } catch {
        Write-Host "Failed to stop PID $($l.OwningProcess) on port ${p}: $($_.Exception.Message)" -ForegroundColor Yellow
      }
    }
  }
}

$root = Split-Path -Parent $PSScriptRoot
$webDir = Join-Path $root 'apps\web'

if (-not (Test-Path $webDir)) {
  throw "Web directory not found: $webDir"
}

$chosenPort = Find-FreePort -start $Port -maxTries $MaxPortTries
if ($chosenPort -ne $Port) {
  Write-Host "Port $Port is in use; using $chosenPort instead." -ForegroundColor Yellow
}

$nextLockPath = Join-Path $webDir '.next\dev\lock'
if (Test-Path $nextLockPath) {
  if ($KillBlockingProcesses) {
    Write-Host "Attempting to stop existing dev servers on ports $Port..$($Port + $MaxPortTries)" -ForegroundColor Yellow
    for ($p = $Port; $p -le ($Port + $MaxPortTries); $p++) {
      Stop-ListenerOnPort $p
    }
  }

  if ($ForceUnlock) {
    Write-Host "Removing Next.js dev lock: $nextLockPath" -ForegroundColor Yellow
    Remove-Item $nextLockPath -Force -ErrorAction SilentlyContinue
  } else {
    throw "Another Next.js dev instance is likely running (lock file exists at $nextLockPath). Stop the other dev server (Ctrl+C in its terminal, or stop the VS Code task), then re-run. If needed: re-run with -KillBlockingProcesses to stop listeners, and/or -ForceUnlock to remove a stale lock."
  }
}

if (-not $SkipInstall) {
  $nodeModules = Join-Path $webDir 'node_modules'
  if (-not (Test-Path $nodeModules)) {
    Invoke-Checked "Installing web dependencies (first run)" { Push-Location $webDir; try { npm install } finally { Pop-Location } }
  }
}

if (-not $SkipDocker) {
  try {
    Invoke-Checked "Checking Docker availability" { docker info | Out-Null }
  } catch {
    if ($AutoStartDocker) {
      Write-Host "Docker not reachable; attempting to start Docker Desktop..." -ForegroundColor Yellow
      Start-DockerDesktopIfPossible
      Wait-For-Docker -seconds $DockerWaitSeconds
    } else {
      throw "Docker is not reachable (Docker Desktop likely not running). Start Docker Desktop, then re-run: npm run dev:all"
    }
  }

  Invoke-Checked "Starting Postgres via docker compose" {
    Push-Location $root
    try {
      docker compose up -d db
    } finally {
      Pop-Location
    }
  }

  Write-Step "Waiting for DB to be ready (container: bemore-db)"
  $deadline = (Get-Date).AddSeconds($DbWaitSeconds)
  while ($true) {
    try {
      docker exec bemore-db pg_isready -U bemore -d bemore | Out-Null
      break
    } catch {
      if ((Get-Date) -ge $deadline) {
        throw "DB did not become ready within $DbWaitSeconds seconds. Is Docker running?"
      }
      Start-Sleep -Seconds 2
    }
  }
}

if (-not $SkipDbSync) {
  Invoke-Checked "Prisma db:sync" { Push-Location $webDir; try { npm run db:sync } finally { Pop-Location } }
}

if (-not $SkipSeed) {
  Invoke-Checked "Prisma db:seed" { Push-Location $webDir; try { npm run db:seed } finally { Pop-Location } }
}

Write-Step "Starting Next dev server on port $chosenPort"
Write-Host "Open: http://localhost:$chosenPort" -ForegroundColor Green
Push-Location $webDir
try {
  npm run dev -- -p $chosenPort
} finally {
  Pop-Location
}
