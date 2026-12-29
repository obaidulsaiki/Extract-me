# AI Document Intelligence System - Local Development Runner (Windows PowerShell)
# Launches both FastAPI (port 8000) and Next.js (port 3000) with zero external dependencies.

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  AI-Powered Document Intelligence System - Local Runner" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

$RootPath = Split-Path -Parent $PSScriptRoot
Set-Location $RootPath

# 1. Check Python
$PythonExe = (Get-Command python -ErrorAction SilentlyContinue).Source
if (-not $PythonExe) {
    Write-Error "Python 3 is required but not found in PATH."
    exit 1
}
Write-Host "[OK] Python detected: $PythonExe" -ForegroundColor Green

# 2. Check Node
$NodeExe = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $NodeExe) {
    Write-Error "Node.js is required but not found in PATH."
    exit 1
}
Write-Host "[OK] Node.js detected: $NodeExe" -ForegroundColor Green

if (-not (Test-Path "node_modules")) {
    Write-Host "[*] Installing web packages (first run only)..." -ForegroundColor Yellow
    npm install
}

# 3. Launch Python FastAPI backend in background job
Write-Host "[*] Starting Python FastAPI backend on http://127.0.0.1:8000..." -ForegroundColor Yellow
$BackendProcess = Start-Process -FilePath "python" -ArgumentList "-m", "uvicorn", "python_service.main:app", "--host", "127.0.0.1", "--port", "8000" -PassThru

# 4. Wait for backend healthcheck
$MaxWait = 15
$Elapsed = 0
$BackendReady = $false
while ($Elapsed -lt $MaxWait) {
    Start-Sleep -Seconds 1
    $Elapsed++
    try {
        $Response = Invoke-WebRequest -Uri "http://127.0.0.1:8000/api/v1/health" -UseBasicParsing -TimeoutSec 2
        if ($Response.StatusCode -eq 200) {
            $BackendReady = $true
            break
        }
    } catch {
        # Retry until ready
    }
}

if ($BackendReady) {
    Write-Host "[OK] FastAPI backend is LIVE at http://127.0.0.1:8000" -ForegroundColor Green
} else {
    Write-Warning "[!] FastAPI backend taking longer to start or logged an error. Proceeding with frontend..."
}

# 5. Start Next.js development server
Write-Host "[*] Starting Next.js Web Application on http://127.0.0.1:3000..." -ForegroundColor Yellow
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  Interactive UI:  http://localhost:3000" -ForegroundColor Green
Write-Host "  API Backend:     http://localhost:8000" -ForegroundColor Green
Write-Host "  API Docs:        http://localhost:8000/docs" -ForegroundColor Green
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "Press Ctrl+C to terminate both servers." -ForegroundColor Gray

try {
    npm run dev
} finally {
    Write-Host "`nStopping FastAPI background process..." -ForegroundColor Yellow
    if ($BackendProcess -and -not $BackendProcess.HasExited) {
        Stop-Process -Id $BackendProcess.Id -Force
    }
    Write-Host "All processes stopped cleanly." -ForegroundColor Green
}
