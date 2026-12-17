# Guia — inicializador PowerShell (Windows)
# Uso: clique com o botão direito > "Executar com o PowerShell",
# ou simplesmente use o iniciar-guia.bat (duplo clique).
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
Write-Host 'Guia — iniciando...' -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host 'Node.js não encontrado. Abrindo a página oficial (versão LTS, grátis)...' -ForegroundColor Yellow
  Start-Process 'https://nodejs.org/pt-br/download'
  Read-Host 'Instale o Node e rode este script de novo. Enter para sair'
  exit 1
}

if (-not (Test-Path node_modules)) {
  Write-Host 'Primeira vez: instalando dependências (alguns minutos)...'
  npm install
  npx playwright install chromium
  # Voz neural pt-BR opcional (grátis): descomente se tiver Python
  # py -m pip install edge-tts
}

$motor = Start-Process cmd -ArgumentList '/c', 'npm run server' -WindowStyle Minimized -PassThru
Start-Sleep 3
$portal = Start-Process cmd -ArgumentList '/c', 'npm run dev -- --port 5174 --strictPort' -WindowStyle Minimized -PassThru
Start-Sleep 4
Start-Process 'http://localhost:5174'
Write-Host 'Guia aberto: http://localhost:5174  (login admin/admin, troque a senha)' -ForegroundColor Green
Write-Host 'Feche as janelas minimizadas do motor/portal para encerrar.'
