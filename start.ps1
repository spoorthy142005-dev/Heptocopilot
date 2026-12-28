# Start HepatoCopilot backend (demo mode + SQLite persistence) and frontend dev servers in separate terminals
$cors = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173"
$dbPath = "data_cache/hepatocopilot_dev.db"
if (-not (Test-Path "data_cache")) {
    New-Item -ItemType Directory -Path "data_cache" | Out-Null
}
Write-Host "Starting HepatoCopilot backend on http://127.0.0.1:8000 (demo mode, sqlite: $dbPath) ..."
Start-Process powershell -ArgumentList "-NoExit", "-Command", "`$env:HEPATOCOPILOT_AUTH_MODE='demo'; `$env:SQLITE_DB_PATH='$dbPath'; `$env:HEPATOCOPILOT_DB_PATH='$dbPath'; `$env:CORS_ORIGINS='$cors'; python -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000"

Write-Host "Starting HepatoCopilot frontend on http://localhost:5173 ..."
Start-Process powershell -ArgumentList "-NoExit", "-Command", "`$env:VITE_API_BASE='http://127.0.0.1:8000'; cd frontend; npm.cmd run dev -- --host localhost --port 5173"
