@echo off
cd /d "D:\Youtube website"
echo Starting Vidlytics...
echo Opening browser at http://127.0.0.1:8000
start http://127.0.0.1:8000
timeout /t 2 /nobreak >nul
.venv\Scripts\python.exe -m uvicorn app.main:app --reload
