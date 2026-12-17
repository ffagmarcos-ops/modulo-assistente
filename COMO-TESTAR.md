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

## Login
A tela de login abre primeiro. Usuário padrão: **admin** · senha **admin** (senha padrão — troque após entrar, no botão com seu login no canto inferior esquerdo, onde o admin também cria outros usuários).
- Com o Terminal 1 no ar, o login vai pelo backend. Sem backend, funciona um login local de demonstração no navegador (admin/admin) só para testar.

## MariaDB (opcional)
Sem banco, o Guia roda em modo local/demo e nada quebra. Para usar MariaDB:
1. Crie o banco: `CREATE DATABASE guia CHARACTER SET utf8mb4;`
2. Copie `.env.example` para `.env` e ajuste `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`.
3. Rode `npm run server` — as tabelas (`usuarios`, `assistentes`, `tutoriais`, `perguntas_sem_resposta`) são criadas sozinhas e o admin é semeado. Schema manual em `server/schema.sql`.
4. Confira em http://localhost:4317/health — o campo `banco.modo` mostra `mariadb` ou `local`.

## Roteiro rápido de teste
1. Faça login com **admin / admin**. Na tela inicial, **antes de escanear**, escolha o rosto do assistente (homem/mulher) e escreva o nome dele — ele já nasce personalizado no chat, JSON, manual, vídeos e widget. Depois clique em **Escanear Sistema** (ou abra um assistente salvo).
2. Aba **Tutoriais em Vídeo → Automático**: escolha a plataforma **Web**, informe a URL de um sistema seu e clique em varrer. Para testar sem sistema próprio, use a demonstração incluída: `http://localhost:4317/demo`.
3. Revise os planos, depois gere o manual PDF e os vídeos em partes. Baixe o pacote .zip no final.
4. Aba **Tutoriais em Vídeo → Manual**: grave um tutorial escolhendo a janela do seu software, com legenda passo a passo.
5. Aba **Editor e Backup**: edite módulos/FAQs e exporte/importe o backup do assistente.
6. **Chat incorporável**: na barra lateral, **Baixar Chat Flutuante** gera um HTML único com foto+nome do assistente e a base embutidos. Abra o arquivo para testar (clique na foto no canto inferior direito) ou cole o `<style>` + `<div class="agy-widget-container">` + `<script>` no final do HTML do sistema do cliente.

## Observações
- Ações perigosas (excluir, pagar, enviar) ficam bloqueadas sem sua confirmação.
- Se o sistema pedir login, você loga manualmente na janela que abre — nenhuma senha é guardada.
- Todo vídeo sai com legenda **.srt** (tempos por passo, para gerar o áudio/narração depois num editor), .vtt e roteiro de narração .txt — no pacote .zip e com download individual. Vídeo em WebM (e MP4 se tiver ffmpeg instalado), legenda também queimada.

## Novidades para testar
- **1 clique (Windows)**: duplo clique em `iniciar-guia.bat` — ele instala o que falta na primeira vez e abre o Guia no navegador. Sem terminal.
- **Senha**: no primeiro login com admin/admin, o Guia **obriga** a trocar a senha padrão antes de entrar.
- **Narração por voz**: gere um pacote no modo automático e abra o MP4 — o assistente fala os passos com a voz do avatar escolhido. Para a melhor voz grátis: `py -m pip install edge-tts` (internet). Sem isso, no Windows ele usa a voz do próprio sistema. O áudio também vai separado no pacote (`-narracao.mp3`).
- **Página do cliente**: dentro do pacote, abra `pagina-cliente/index.html` com duplo clique — vídeos, manual e chat do assistente na mesma página, pronta para hospedar ou entregar.
- **Relatório de mudanças + histórico**: rode o pipeline duas vezes no mesmo sistema; a segunda gera `relatorio-mudancas.md` e a tela mostra o **histórico de versões** com downloads das execuções anteriores.
- **Android**: conecte o celular com depuração USB, escolha a plataforma Android e informe o pacote do app no campo URL.
- **Windows desktop**: com o programa aberto, escolha Windows e informe o título da janela no campo URL (precisa do ffmpeg no PATH).
- **IA opcional**: copie `.env.example` para `.env` e preencha `AI_API_KEY` (OpenAI-compatível ou Gemini) para legendas/FAQs mais naturais. Sem chave, tudo funciona pelas regras.
