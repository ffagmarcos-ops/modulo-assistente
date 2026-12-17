# Guia — como testar no Windows

Crie e leia tutoriais passo a passo.

## Pré-requisito
- Node.js 18 ou superior instalado (https://nodejs.org — versão LTS).

## Instalação (primeira vez)
Abra o terminal (PowerShell ou CMD) dentro desta pasta e rode:

```
npm install
npx playwright install chromium
```

> Se você já tem o Google Chrome instalado, o segundo comando pode ser pulado — o motor detecta o Chrome automaticamente. Rodar mesmo assim não faz mal.

## Rodar (toda vez que for testar)
Abra **dois terminais** nesta pasta:

Terminal 1 — motor automático (varredura, vídeos, PDF):
```
npm run server
```

Terminal 2 — portal:
```
npm run dev
```

Depois abra no navegador o endereço que o Terminal 2 mostrar (geralmente http://localhost:5174).

## Roteiro rápido de teste
1. Na tela inicial, clique em **Escanear Sistema** (ou abra um assistente salvo) para entrar no painel.
2. Aba **Tutoriais em Vídeo → Automático**: escolha a plataforma **Web**, informe a URL de um sistema seu e clique em varrer. Para testar sem sistema próprio, use a demonstração incluída: `http://localhost:4317/demo`.
3. Revise os planos, depois gere o manual PDF e os vídeos em partes. Baixe o pacote .zip no final.
4. Aba **Tutoriais em Vídeo → Manual**: grave um tutorial escolhendo a janela do seu software, com legenda passo a passo.
5. Aba **Editor e Backup**: edite módulos/FAQs e exporte/importe o backup do assistente.

## Observações
- Ações perigosas (excluir, pagar, enviar) ficam bloqueadas sem sua confirmação.
- Se o sistema pedir login, você loga manualmente na janela que abre — nenhuma senha é guardada.
- Vídeos saem em WebM (e MP4 se tiver ffmpeg instalado), com legenda queimada + arquivos .srt/.vtt.
