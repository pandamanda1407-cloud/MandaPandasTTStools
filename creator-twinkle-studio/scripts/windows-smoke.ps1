# Launch and inspect the packaged Windows application. This script never opens
# a real TikTok LIVE connection and never contacts the hosted capture service.
[CmdletBinding()]
param(
    [string]$AppPath = (Join-Path $PSScriptRoot '..\dist\win-unpacked\Twinkle Creator Studio.exe'),
    [ValidateRange(15, 240)]
    [int]$StartupTimeoutSeconds = 120
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if (-not $IsWindows) {
    throw 'This gate must run on Windows and launch the packaged Windows executable.'
}

$executable = (Resolve-Path -LiteralPath $AppPath).Path
$appDirectory = Split-Path -Parent $executable
$runtimeConfigPath = Join-Path $appDirectory 'resources\runtime-config.json'
$runtimeConfig = Get-Content -LiteralPath $runtimeConfigPath -Raw | ConvertFrom-Json
if ($runtimeConfig.baseUrl -ne 'https://example.com' -or
    $runtimeConfig.writeKey -ne 'twinkle-windows-smoke-only-not-a-production-key') {
    throw 'Refusing to smoke-test a package containing anything other than the explicit fake CI capture configuration.'
}

# Refuse to mistake an already running app or another service for this process.
foreach ($port in @(41742, 41743, 41744)) {
    $probe = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)
    try { $probe.Start() }
    catch { throw "Required smoke-test loopback port $port is already occupied." }
    finally { $probe.Stop() }
}

function Get-LocalJson {
    param([Parameter(Mandatory)][string]$Uri)
    return Invoke-RestMethod -Uri $Uri -Method Get -TimeoutSec 3 -MaximumRedirection 0
}

function Assert-AppProcess {
    param([Parameter(Mandatory)][System.Diagnostics.Process]$Process)
    $Process.Refresh()
    if ($Process.HasExited) {
        throw "The packaged application exited early with code $($Process.ExitCode)."
    }
}

function Invoke-CdpEvaluation {
    param(
        [Parameter(Mandatory)][string]$DebuggerUrl,
        [Parameter(Mandatory)][string]$Expression
    )
    $socket = [System.Net.WebSockets.ClientWebSocket]::new()
    $timeout = [System.Threading.CancellationTokenSource]::new(10000)
    try {
        # PowerShell exposes the runtime Task<VoidTaskResult> return values even
        # though these operations are declared Task. Suppress them explicitly:
        # this function must return exactly one object, the evaluated DOM value.
        $null = $socket.ConnectAsync([Uri]$DebuggerUrl, $timeout.Token).GetAwaiter().GetResult()
        $command = @{
            id = 1
            method = 'Runtime.evaluate'
            params = @{ expression = $Expression; returnByValue = $true; awaitPromise = $true }
        } | ConvertTo-Json -Depth 8 -Compress
        $encoded = [System.Text.Encoding]::UTF8.GetBytes($command)
        $segment = [System.ArraySegment[byte]]::new($encoded)
        $null = $socket.SendAsync($segment, [System.Net.WebSockets.WebSocketMessageType]::Text, $true, $timeout.Token).GetAwaiter().GetResult()

        while (-not $timeout.IsCancellationRequested) {
            $responseStream = [System.IO.MemoryStream]::new()
            try {
                do {
                    $buffer = [byte[]]::new(16384)
                    $received = $socket.ReceiveAsync([System.ArraySegment[byte]]::new($buffer), $timeout.Token).GetAwaiter().GetResult()
                    if ($received.MessageType -eq [System.Net.WebSockets.WebSocketMessageType]::Close) {
                        throw 'The packaged renderer closed its debugging connection.'
                    }
                    $responseStream.Write($buffer, 0, $received.Count)
                } until ($received.EndOfMessage)
                $message = [System.Text.Encoding]::UTF8.GetString($responseStream.ToArray()) | ConvertFrom-Json
            }
            finally { $responseStream.Dispose() }

            if ($message.PSObject.Properties.Name -contains 'id' -and $message.id -eq 1) {
                if ($message.PSObject.Properties.Name -contains 'error') {
                    throw 'The packaged renderer rejected the local DOM inspection.'
                }
                if ($message.result.PSObject.Properties.Name -contains 'exceptionDetails') {
                    throw 'The packaged renderer raised an exception during the local DOM inspection.'
                }
                return $message.result.result.value
            }
        }
        throw 'The packaged renderer did not answer its local DOM inspection.'
    }
    finally {
        $socket.Abort()
        $socket.Dispose()
        $timeout.Dispose()
    }
}

$smokeDirectory = Join-Path ([System.IO.Path]::GetTempPath()) ('twinkle-windows-smoke-' + [Guid]::NewGuid().ToString('N'))
$profileDirectory = Join-Path $smokeDirectory 'profile'
$null = New-Item -ItemType Directory -Path $profileDirectory -Force
$previousSmokeMode = [Environment]::GetEnvironmentVariable('TWINKLE_SMOKE_TEST', 'Process')
$previousSmokeData = [Environment]::GetEnvironmentVariable('TWINKLE_SMOKE_DATA_DIR', 'Process')
$appProcess = $null
$passed = $false
$closedGracefully = $false

try {
    $env:TWINKLE_SMOKE_TEST = '1'
    $env:TWINKLE_SMOKE_DATA_DIR = $profileDirectory
    $appProcess = Start-Process -FilePath $executable -WorkingDirectory $appDirectory -PassThru -ArgumentList @(
        '--remote-debugging-port=41744',
        '--remote-debugging-address=127.0.0.1'
    )
    Write-Host 'Launched the packaged Windows app in isolated smoke mode; waiting for its native window and local servers.'

    $startupDeadline = [DateTime]::UtcNow.AddSeconds($StartupTimeoutSeconds)
    $nativeReady = $false
    do {
        Assert-AppProcess -Process $appProcess
        try {
            $studioHealth = Get-LocalJson 'http://127.0.0.1:41742/health'
            $overlayHealth = Get-LocalJson 'http://127.0.0.1:41743/health'
            $appProcess.Refresh()
            $nativeReady = $studioHealth.ok -eq $true -and $studioHealth.app -eq 'twinkle-creator-studio' -and
                $studioHealth.role -eq 'studio' -and $overlayHealth.ok -eq $true -and
                $overlayHealth.role -eq 'overlay' -and $appProcess.MainWindowHandle -ne [IntPtr]::Zero -and
                $appProcess.MainWindowTitle -match 'Twinkle' -and $appProcess.Responding
        }
        catch { $nativeReady = $false }
        if (-not $nativeReady) { Start-Sleep -Milliseconds 500 }
    } until ($nativeReady -or [DateTime]::UtcNow -ge $startupDeadline)
    if (-not $nativeReady) {
        throw 'The packaged Windows app did not produce a responsive native window and both healthy loopback servers before the startup deadline.'
    }

    $overlayPage = Invoke-WebRequest -Uri 'http://127.0.0.1:41743/overlay' -TimeoutSec 5 -MaximumRedirection 0
    if ($overlayPage.StatusCode -ne 200 -or $overlayPage.Content -notmatch 'name="twinkle-overlay"\s+content="creator-v1"' -or
        $overlayPage.Content -notmatch 'id="overlay-tree"') {
        throw 'The packaged capture endpoint did not serve the expected tree overlay HTML.'
    }
    $overlayState = Get-LocalJson 'http://127.0.0.1:41743/api/overlay'
    if ($overlayState.goal.count -ne 0 -or $overlayState.goal.progress -ne 0 -or $overlayState.goal.complete -ne $false -or
        $overlayState.settings.gift.id -ne '5655') {
        throw 'The isolated packaged application did not start with a clean, unlit gift goal.'
    }

    $treeFile = Join-Path $smokeDirectory 'tree.png'
    $treeResponse = Invoke-WebRequest -Uri 'http://127.0.0.1:41743/assets/tree.png' -OutFile $treeFile -PassThru -TimeoutSec 10 -MaximumRedirection 0
    $treeBytes = [System.IO.File]::ReadAllBytes($treeFile)
    $pngSignature = [byte[]]@(137, 80, 78, 71, 13, 10, 26, 10)
    if ($treeResponse.StatusCode -ne 200 -or $treeBytes.Length -lt 1024) { throw 'Packaged tree artwork is missing or empty.' }
    for ($index = 0; $index -lt $pngSignature.Length; $index++) {
        if ($treeBytes[$index] -ne $pngSignature[$index]) { throw 'The packaged tree artwork is not a valid PNG response.' }
    }
    $lights = Get-LocalJson 'http://127.0.0.1:41743/assets/lights.json'
    if ($lights.bulbs.Count -lt 1 -or $null -eq $lights.star) { throw 'The packaged tree light/star mapping is missing.' }

    # Inspect the real Electron renderer, not a separate browser or server-only
    # page. This confirms that renderer JavaScript and the tree image loaded.
    $expression = @'
(() => {
  const tree = document.querySelector('#studio-tree');
  const image = tree?.shadowRoot?.querySelector('img');
  const canvas = tree?.shadowRoot?.querySelector('canvas');
  return {
    ready: document.readyState === 'complete',
    title: document.title,
    treeDefined: Boolean(customElements.get('twinkle-tree')),
    imageLoaded: Boolean(image?.complete && image.naturalWidth > 0 && image.naturalHeight > 0),
    canvasReady: Boolean(canvas && canvas.width > 0 && canvas.height > 0),
    controlsReady: ['connect-form', 'gift-picker-button', 'goal-quantity', 'auto-reset', 'reset-goal'].every(id => document.getElementById(id)),
    giftSelected: document.querySelector('#gift-selected-name')?.textContent?.trim()
  };
})()
'@
    $rendererReady = $false
    $rendererDeadline = [DateTime]::UtcNow.AddSeconds(30)
    $rendererDiagnostic = 'The renderer has not been inspected yet.'
    $previousRendererDiagnostic = ''
    do {
        Assert-AppProcess -Process $appProcess
        try {
            $targets = @(Get-LocalJson 'http://127.0.0.1:41744/json/list')
            $target = $targets | Where-Object { $_.type -eq 'page' -and $_.url -like 'http://127.0.0.1:41742/*' } | Select-Object -First 1
            if ($null -ne $target) {
                $domValues = @(Invoke-CdpEvaluation -DebuggerUrl $target.webSocketDebuggerUrl -Expression $expression)
                if ($domValues.Count -ne 1 -or $domValues[0].PSObject.Properties.Name -notcontains 'ready') {
                    throw 'CDP inspection returned an unexpected value instead of one DOM result object.'
                }
                $dom = $domValues[0]
                $rendererReady = $dom.ready -and $dom.title -match 'Twinkle' -and $dom.treeDefined -and
                    $dom.imageLoaded -and $dom.canvasReady -and $dom.controlsReady -and $dom.giftSelected -eq 'Rose'
                $rendererDiagnostic = $dom | Select-Object ready, title, treeDefined, imageLoaded, canvasReady, controlsReady, giftSelected | ConvertTo-Json -Compress
            }
            else {
                $rendererDiagnostic = "No studio page target was found among $($targets.Count) local debugging targets."
            }
        }
        catch {
            $rendererReady = $false
            # Never print a page URL containing the local admin token.
            $safeMessage = $_.Exception.Message -replace '(?i)\b(?:https?|wss?)://[^\s"''<>]+', '[local debugging URL]'
            $rendererDiagnostic = "Renderer inspection error: $safeMessage"
        }
        if ($rendererDiagnostic -ne $previousRendererDiagnostic) {
            Write-Host "Renderer check: $rendererDiagnostic"
            $previousRendererDiagnostic = $rendererDiagnostic
        }
        if (-not $rendererReady) { Start-Sleep -Milliseconds 500 }
    } until ($rendererReady -or [DateTime]::UtcNow -ge $rendererDeadline)
    if (-not $rendererReady) { throw "The native Electron renderer did not load its controls, tree image, and drawing canvas. Last check: $rendererDiagnostic" }

    # Detect an application that starts and immediately crashes after serving a
    # successful first request. All verification traffic remains on loopback.
    foreach ($sample in 1..5) {
        Start-Sleep -Seconds 1
        Assert-AppProcess -Process $appProcess
        $studioHealth = Get-LocalJson 'http://127.0.0.1:41742/health'
        $overlayHealth = Get-LocalJson 'http://127.0.0.1:41743/health'
        if (-not $studioHealth.ok -or -not $overlayHealth.ok -or
            $appProcess.MainWindowHandle -eq [IntPtr]::Zero -or -not $appProcess.Responding) {
            throw 'The packaged Windows application did not remain healthy and responsive during its stability check.'
        }
    }
    $passed = $true
}
finally {
    if ($null -ne $appProcess) {
        try {
            $appProcess.Refresh()
            if (-not $appProcess.HasExited) {
                $closeSent = $appProcess.CloseMainWindow()
                if ($closeSent) { $closedGracefully = $appProcess.WaitForExit(15000) }
                if (-not $appProcess.HasExited) {
                    Write-Warning 'Graceful application close did not finish; cleaning up this test process tree.'
                    $appProcess.Kill($true)
                    $null = $appProcess.WaitForExit(5000)
                }
            }
            if ($passed -and $closedGracefully -and $appProcess.ExitCode -ne 0) {
                throw "The packaged app closed with nonzero exit code $($appProcess.ExitCode)."
            }
        }
        finally { $appProcess.Dispose() }
    }
    [Environment]::SetEnvironmentVariable('TWINKLE_SMOKE_TEST', $previousSmokeMode, 'Process')
    [Environment]::SetEnvironmentVariable('TWINKLE_SMOKE_DATA_DIR', $previousSmokeData, 'Process')
    Remove-Item -LiteralPath $smokeDirectory -Recurse -Force -ErrorAction SilentlyContinue
}

if (-not $closedGracefully) { throw 'Windows startup checks passed, but the native app did not close gracefully.' }
Write-Host 'WINDOWS_SMOKE_PASS: packaged native window, renderer, gift controls, tree PNG, overlay state, local servers, stability, and graceful shutdown verified.'
