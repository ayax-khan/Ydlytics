@echo off
cd /d "D:\Youtube website"
.venv\Scripts\python.exe -m uvicorn app.main:app --reload
