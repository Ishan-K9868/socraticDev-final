# Smoke tests for the Windows launcher's command selection and failure paths.
# Intercept all Docker, browser and HTTP calls. No containers or ports needed.
$ErrorActionPreference = 'Stop'
$launcher = Join-Path $PSScriptRoot 'local.ps1'
function docker {
    $global:LASTEXITCODE = 0
    $line = $args -join ' '
    $calls.Add($line)
    if ($line -like 'context inspect*') { return $fakeEndpoint }
    if ($line -like 'info*') { return $fakeEngine }
    if ($line -eq 'compose version --short') { return $fakeVersion }
    if ($line -like '*config --format json') {
        return '{"services":{"web":{"ports":[{"published":"5412"}]}}}'
    }
    if ($fail -and $line.Contains($fail)) { $global:LASTEXITCODE = 1 }
}
function Invoke-WebRequest {
    $calls.Add("web $($args[0])")
    return @{ Content = '<div id="root"></div>' }
}
# Advance the test clock instead of sleeping through the readiness timeout.
function Get-Date { return [datetime]::UtcNow.AddMinutes($clock.Elapsed) }
function Start-Sleep { $clock.Elapsed++ }
function Invoke-RestMethod {
    $calls.Add("api $($args[0])")
    if ($fail -eq 'health') { return @{ status = 'unhealthy' } }
    return @{ status = 'healthy' }
}
function Start-Process { $calls.Add("open $($args[0])") }

function Test-Launch {
    param([string]$Name, [string[]]$Arguments, [string[]]$Required,
          [string]$Forbidden = 'NEVER', [switch]$Headless, [string]$Fail = '', [int]$Expected = 0,
          [string]$fakeEngine = 'linux', [string]$fakeVersion = '2.40.3',
          [string]$fakeEndpoint = 'npipe:////./pipe/docker_engine')
    $clock = @{Elapsed = 0}
    $calls = New-Object 'System.Collections.Generic.List[string]'
    & $launcher @Arguments -NoBrowser:$headless *> $null
    if ($LASTEXITCODE -ne $Expected) { throw "$Name returned $LASTEXITCODE. $calls" }
    foreach ($item in $Required) {
        if (!($calls -join '|').Contains($item)) { throw "$Name missing $item. $calls" }
    }
    if ($calls -match $Forbidden -or $calls -match ' down| prune|--volumes') {
        throw "$Name unexpected operation. $calls"
    }
    Write-Host "Passed $Name"
}

$oldHostValue = $env:DOCKER_HOST
$oldBundle = $env:SOCRATIC_CA_BUNDLE
try {
    $env:DOCKER_HOST = $null
    $env:SOCRATIC_CA_BUNDLE = $null
    Test-Launch full @('start') @('compose -p socraticdev-local -f compose.yaml','--wait-timeout 240 web',
        'web http://localhost:5412/architect','api http://localhost:5412/api/health','up -d model-init',
        'open http://localhost:5412/learn') 'compose.dev|--no-deps'
    Test-Launch silent @('start') @('api http') 'open ' -Headless
    Test-Launch lite @('start','lite') @('--no-deps web') 'model-init|api http'
    Test-Launch dev @('start','dev') @('-f compose.dev.yaml','api http') '--no-deps'
    Test-Launch stop @('stop') @('compose -p socraticdev-local -f compose.yaml stop') ' up |open '
    Test-Launch logs @('start','logs') @('logs --tail 60') ' up | stop'
    Test-Launch status @('start','status') @('ps --all') ' up | stop'
    Test-Launch old @('start') @('compose version') ' up ' -FakeVersion '2.17.0' -Expected 1
    Test-Launch remote @('stop') @('context inspect') ' stop' -FakeEndpoint 'ssh://remote' -Expected 1
    Test-Launch windows @('start') @('info') ' up ' -FakeEngine windows -Expected 1
    Test-Launch unhealthy @('start') @('api http') 'open |model-init' -Fail 'health' -Expected 1
    Test-Launch failedBuild @('start') @('--build') 'api http|open |model-init' -Fail '--build' -Expected 1
    Test-Launch failedStop @('stop') @(' stop') -Fail ' stop' -Expected 1
    Test-Launch failedModel @('start') @('open http') -Fail 'model-init'
    $env:SOCRATIC_CA_BUNDLE = 'C:\Example Path\ca.pem'
    Test-Launch ca @('start','dev') @('-f compose.dev.yaml -f compose.ca.yaml')
} finally {
    $env:DOCKER_HOST = $oldHostValue
    $env:SOCRATIC_CA_BUNDLE = $oldBundle
}
