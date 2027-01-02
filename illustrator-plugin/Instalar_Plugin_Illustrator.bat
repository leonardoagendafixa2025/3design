@echo off
title Instalador VEXOR 3D - Adobe Illustrator
echo ===================================================
echo   Instalando Plugin VEXOR 3D no Adobe Illustrator
echo ===================================================
echo.

if not exist "%~dp0CSXS\manifest.xml" (
  echo [ERRO] Extraia TODOS os arquivos do ZIP antes de executar este instalador!
  echo.
  pause
  exit /b 1
)

set "OLD=%APPDATA%\Adobe\CEP\extensions\Plugin_Primacor3D_Illustrator"
set "DEST=%APPDATA%\Adobe\CEP\extensions\Plugin_VEXOR3D_Illustrator"
if not exist "%APPDATA%\Adobe\CEP\extensions" mkdir "%APPDATA%\Adobe\CEP\extensions"
if exist "%OLD%" rmdir /s /q "%OLD%"
if exist "%DEST%" rmdir /s /q "%DEST%"
mkdir "%DEST%"

xcopy "%~dp0CSXS" "%DEST%\CSXS\" /E /I /Y >nul || goto :erro
xcopy "%~dp0jsx" "%DEST%\jsx\" /E /I /Y >nul || goto :erro
copy "%~dp0index.html" "%DEST%\index.html" /Y >nul || goto :erro

reg add HKCU\Software\Adobe\CSXS.9 /v PlayerDebugMode /t REG_SZ /d 1 /f >nul 2>&1
reg add HKCU\Software\Adobe\CSXS.10 /v PlayerDebugMode /t REG_SZ /d 1 /f >nul 2>&1
reg add HKCU\Software\Adobe\CSXS.11 /v PlayerDebugMode /t REG_SZ /d 1 /f >nul 2>&1
reg add HKCU\Software\Adobe\CSXS.12 /v PlayerDebugMode /t REG_SZ /d 1 /f >nul 2>&1
reg add HKCU\Software\Adobe\CSXS.13 /v PlayerDebugMode /t REG_SZ /d 1 /f >nul 2>&1

echo.
echo [OK] Plugin VEXOR 3D instalado com sucesso!
echo.
echo Agora abra (ou reinicie) o Adobe Illustrator e acesse:
echo   Janela ^> Extensoes ^> VEXOR 3D
echo.
pause
exit /b 0

:erro
echo.
echo [ERRO] Falha ao copiar arquivos do plugin. Feche o Illustrator e tente novamente.
echo.
pause
exit /b 1
