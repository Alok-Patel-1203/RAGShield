@echo off
cd /d "D:\Alok\GEN AI\PROJECTS\RAGShield\ai-service"
echo Starting RAGShield AI Service...
echo Working directory: %CD%
echo Python version:
".venv\Scripts\python.exe" --version
echo Checking uvicorn:
".venv\Scripts\python.exe" -c "import uvicorn; print('uvicorn', uvicorn.__version__)"
echo Starting uvicorn...
".venv\Scripts\python.exe" -m uvicorn main:app --reload --port 8000