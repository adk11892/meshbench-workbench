@echo off
title MeshBench nRF52840 Workbench
echo Installing dependencies (first run only)...
call npm install
echo Starting MeshBench on http://localhost:8080 ...
call npm run dev
pause
