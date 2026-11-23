# Development startup script for AI Document Intelligence System
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  Starting AI Document Intelligence System Services       " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. Start Python Document Processor Microservice (Port 8000)
Write-Host "[1/2] Starting Python Document Processor on port 8000..." -ForegroundColor Yellow
$pythonProcess = Start-Process -FilePath "python" -ArgumentList "-m uvicorn python_service.main:app --host 127.0.0.1 --port 8000 --reload" -PassThru

# 2. Start Next.js App (Port 3000)
Write-Host "[2/2] Starting Next.js App Router on port 3000..." -ForegroundColor Green
Write-Host "Open http://localhost:3000 in your browser." -ForegroundColor Cyan

npm run dev
