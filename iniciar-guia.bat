@echo off
chcp 65001 >nul
title Guia - Crie e leia tutoriais passo a passo
cd /d "%~dp0"
echo ============================================
echo   Guia - iniciando...
echo ============================================

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo O Node.js nao esta instalado neste computador.
  echo Vou abrir a pagina oficial para baixar a versao LTS ^(gratis^).
  echo Instale com "Next, Next, Finish" e clique neste arquivo de novo.
  start https://nodejs.org/pt-br/download
  pause
  exit /b 1
)

if not exist node_modules (
  echo Primeira vez: instalando as dependencias ^(pode demorar alguns minutos^)...
  call npm install
  if errorlevel 1 ( echo Falha no npm install. & pause & exit /b 1 )
  echo Instalando o navegador do robo de tutoriais...
  call npx playwright install chromium
)

echo Subindo o motor de tutoriais e o portal...
start "Guia - motor" /min cmd /c "npm run server"
timeout /t 3 >nul
start "Guia - portal" /min cmd /c "npm run dev -- --port 5174 --strictPort"
timeout /t 4 >nul
start http://localhost:5174
echo.
echo Guia aberto no navegador: http://localhost:5174
echo Login padrao: admin / admin ^(troque a senha no primeiro acesso^)
echo Para fechar o Guia, feche as duas janelas minimizadas "Guia - motor" e "Guia - portal".
pause
