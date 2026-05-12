@echo off
REM Atalho de teste pro Vectoria. Da' dois cliques e o app abre.
REM Se quiser instalar de verdade (com atalho no Iniciar etc.),
REM rode o instalador em:
REM   src-tauri\target\release\bundle\nsis\Vectoria_0.1.0_x64-setup.exe
cd /d "%~dp0"
start "" "src-tauri\target\release\vectoria.exe"
