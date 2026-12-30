@echo off
setlocal
cd /d "%~dp0"
set "DCK_NODE="
for /f "delims=" %%N in ('where node 2^>nul') do if not defined DCK_NODE call :checkNode "%%N"
if defined DCK_NODE goto start
set "DCK_PORTABLE=%LOCALAPPDATA%\DCKBase\node-portatil-v22"
if exist "%DCK_PORTABLE%\node.exe" call :checkNode "%DCK_PORTABLE%\node.exe"
if defined DCK_NODE goto start
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0Preparar-Node-Portatil.ps1" -Destination "%DCK_PORTABLE%"
if errorlevel 1 goto downloadFailed
call :checkNode "%DCK_PORTABLE%\node.exe"
if not defined DCK_NODE goto downloadFailed
:start
"%DCK_NODE%" "%~dp0piloto.mjs" --abrir
pause
exit /b
:checkNode
"%~1" -e "process.exit(Number(process.versions.node.split('.')[0]) >= 20 ? 0 : 1)" >nul 2>nul
if not errorlevel 1 set "DCK_NODE=%~1"
exit /b 0
:downloadFailed
echo Nao foi possivel preparar o Node.js portatil.
echo Confira acima se a rede ou o Windows bloqueou o download.
pause
exit /b 1
