# Shared entry point for start.bat and stop.bat. Compatible with Windows PowerShell 5.1.
param(
    [Parameter(Mandatory = $true)][ValidateSet('start', 'stop')][string]$Action,
    [ValidateSet('full', 'dev', 'lite', 'status', 'logs', 'help')][string]$Mode = 'full',
    [switch]$NoBrowser
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

function Invoke-Stack {
    & docker @stack @args
    if ($LASTEXITCODE -ne 0) {
        throw "Docker Compose failed ($LASTEXITCODE). Check Docker Desktop and run start.bat logs."
    }
}

function Get-Engine {
    # Windows PowerShell converts redirected native stderr into error records.
    $ErrorActionPreference = 'Continue'
    $kind = & docker info --format '{{.OSType}}' 2>$null
    if ($LASTEXITCODE -eq 0) { return $kind }
}

function Connect-Engine {
    $desktop = "$env:ProgramFiles\Docker\Docker"
    if (Test-Path "$desktop\resources\bin\docker.exe") {
        $env:Path = "$desktop\resources\bin;$env:Path"
    }
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        throw 'Install Docker Desktop with Linux containers and Compose v2, then reopen the terminal.'
    }
    # Never start or stop the similarly named stack on a remote Docker host.
    $endpoint = $env:DOCKER_HOST
    if (!$endpoint -or $env:DOCKER_CONTEXT) {
        $endpoint = & docker context inspect --format '{{.Endpoints.docker.Host}}'
        if ($LASTEXITCODE -ne 0) { throw 'Cannot read the Docker context.' }
    }
    if ($endpoint -notmatch '^(npipe|unix)://') { throw 'Select a local Docker Desktop context first.' }
    $engine = Get-Engine
    if (!$engine -and $Action -eq 'start' -and $Mode -in 'full','lite','dev' -and
        (Test-Path "$desktop\Docker Desktop.exe")) {
        Write-Host 'Waiting for Docker Desktop...'
        Start-Process -FilePath "$desktop\Docker Desktop.exe"
        for ($i = 0; $i -lt 60 -and !$engine; $i++) {
            Start-Sleep -Seconds 2
            $engine = Get-Engine
        }
    }
    if (!$engine) { throw 'Start Docker Desktop and wait for the engine to be ready.' }
    if ($engine -ne 'linux') { throw 'Switch Docker Desktop to Linux containers.' }
    $version = & docker compose version --short
    if ($LASTEXITCODE -ne 0 -or $version -notmatch '^v?(\d+)\.(\d+)' -or
        [int]$Matches[1] -lt 2 -or ([int]$Matches[1] -eq 2 -and [int]$Matches[2] -lt 20)) {
        throw 'Update Docker Desktop to use Docker Compose 2.20 or later.'
    }
}

function Wait-App([string]$Origin, [bool]$WithApi) {
    $deadline = (Get-Date).AddSeconds(60)
    do {
        try {
            $page = Invoke-WebRequest "$Origin/architect" -UseBasicParsing -TimeoutSec 5
            if ($page.Content -notmatch 'id="root"') { throw 'Unexpected web page.' }
            if ($WithApi) {
                $api = Invoke-RestMethod "$Origin/api/health" -TimeoutSec 5
                if ($api.status -ne 'healthy') { throw 'API health check failed.' }
            }
            return
        } catch {
            $reason = $_.Exception.Message
            Start-Sleep -Seconds 2
        }
    } while ((Get-Date) -lt $deadline)
    throw "Readiness check failed for $Origin. $reason Run start.bat logs."
}

function Invoke-Local {
    if ($Mode -eq 'help') {
        Write-Host 'start.bat [full|dev|lite|status|logs|help] [-NoBrowser]'
        Write-Host 'stop.bat  (stop this Compose project and keep data)'
        return
    }
    if ($Action -eq 'stop' -and $Mode -ne 'full') { throw 'Usage: stop.bat' }
    Connect-Engine
    $stack = @('compose', '-p', 'socraticdev-local', '-f', 'compose.yaml')
    if ($Action -eq 'stop') {
        Invoke-Stack stop
        Write-Host 'SocraticDev stopped. All containers and volumes retained.'
        return
    }
    if ($Mode -eq 'logs') { Invoke-Stack logs --tail 60; return }
    if ($Mode -eq 'status') { Invoke-Stack ps --all; return }
    if ($Mode -eq 'dev') { $stack += @('-f', 'compose.dev.yaml') }
    if ($env:SOCRATIC_CA_BUNDLE) { $stack += @('-f', 'compose.ca.yaml') }

    $config = (Invoke-Stack config --format json) | Out-String | ConvertFrom-Json
    $port = [string]$config.services.web.ports[0].published
    if ($port -notmatch '^[1-9][0-9]{0,4}$' -or [int]$port -gt 65535) {
        throw 'SOCRATIC_PORT must be between 1 and 65535.'
    }
    $origin = "http://localhost:$port"
    Write-Host "Starting SocraticDev ($Mode) at $origin. First builds can take several minutes."
    $options = @('up', '-d', '--build', '--wait', '--wait-timeout', '240')
    if ($Mode -eq 'lite') { $options += '--no-deps' }
    Invoke-Stack @options web
    Wait-App $origin ($Mode -ne 'lite')

    if ($Mode -ne 'lite') {
        # model-init exits after installing or finding the model. Do not wait for it
        # as a long-running service or make an optional download block the UI.
        try {
            Invoke-Stack up -d model-init
            Write-Host 'Local search model setup runs separately. Check start.bat logs for progress.'
        } catch {
            Write-Warning "Semantic search setup failed. Other features are ready. $_"
        }
    } else {
        Write-Host 'Lite starts only the UI. Server features require the full stack.'
    }
    Write-Host "Learning Hub  $origin/learn"
    Write-Host "Architect     $origin/architect"
    Write-Host "Dojo          $origin/dojo"
    Write-Host "Visualizer    $origin/visualizer"
    Write-Host "Workspace     $origin/app"
    Write-Host 'Use stop.bat to shut down.'
    if (!$NoBrowser) {
        try { Start-Process "$origin/learn" }
        catch { Write-Warning "Open $origin/learn in your browser." }
    }
}

Push-Location -LiteralPath $root
try { Invoke-Local }
catch { [Console]::Error.WriteLine("SocraticDev: $_"); exit 1 }
finally { Pop-Location }
exit 0
