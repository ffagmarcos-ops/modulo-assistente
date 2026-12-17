# Guia — Crie e leia tutoriais passo a passo

> **Identidade visual:** Azul noturno `#060C18` (fundo), Azul profundo `#101D33` (menus/painéis), Azul elétrico `#2563EB` (botões), Azul celeste `#38BDF8` (destaques/progresso) e Branco gelo `#F1F5F9` (textos). Logo em `public/guia-logo.svg` (livro aberto + play).

Portal do Assistente Virtual, Onboarding e Treinamento Corporativo (LMS).

Este projeto é um portal inteligente e robusto para **rastreamento de sistemas web, geração de bases de conhecimento didáticas e criação de assistentes de onboarding**. Ele analisa a estrutura de uma aplicação web, cruza dados de documentação oficial (README) e compila um manual completo em formato JSON contendo módulos, fluxos de trabalho, FAQs e gatilhos semânticos de linguagem natural (NLP).

O portal inclui um **Simulador de Chat**, um **Módulo de Podcast (Diálogo Falado)** integrado com as vozes ultra-realistas do **Google AI Studio (Gemini)**, e uma **Suíte de Treinamento Corporativo completa (Slides, Quizzes e Cartilhas de Impressão)**.

---

## 📂 Novidades e Recursos do Sistema

### 1. 📂 Repositório Multi-Assistente Persistente
O sistema agora funciona como uma suíte centralizadora para várias aplicações:
- **Dashboard de Projetos**: A tela inicial exibe um repositório com todos os assistentes já gerados.
- **Persistência Local**: Salva automaticamente os dados pós-varredura, customizações de nome, avatares e manuais complementares no `localStorage` do navegador.
- **Alternância Rápida**: Botões para abrir o painel operacional de cada assistente ou excluí-lo, além de um botão de navegação para retornar ao repositório a partir de qualquer assistente ativo.

### 2. 📄 Upload e Cruzamento de Documentação (README)
- **Análise Técnica**: Botão de upload de arquivos de documentação (`README.md` ou `.txt`) integrado ao cabeçalho.
- **Fidelidade da Base**: O parser lê o arquivo e enriquece o JSON extraindo:
  - O nome correto da aplicação (a partir do título `#`).
  - Parágrafos específicos de funcionamento para complementar descrições e passos de cada módulo.
  - Perguntas e respostas do documento (`Q: / A:`) convertidas automaticamente em FAQs do chatbot.
  - Artigos de suporte segmentados gerados a partir de subtópicos (`##`).

### 3. ✍️ Treinamento Manual Complementar
- **Manual do Usuário**: Textarea na barra lateral para digitar instruções operacionais personalizadas e regras de negócio exclusivas da empresa.
- **Busca Semântica Offline**: O chatbot local do painel e do widget exportado analisa este manual complementar e responde dúvidas dos novos usuários extraindo parágrafos precisos por correspondência de palavras-chave.

### 4. 🎓 Suíte de Onboarding e Treinamento (LMS)
Uma aba dedicada dividida em três ferramentas didáticas interativas:
- **📊 Apresentação (Slides)**:
    - Roteiro interativo de 5 slides explicativos baseados na varredura (introdução, módulos, fluxos cruciais, erros comuns e boas práticas).
    - Controles de avanço/retorno e barra de progresso horizontal superior.
- **📝 Quiz de Validação**:
    - Questionários interativos com 3 perguntas de múltipla escolha para cada módulo operacional.
    - **Modo Online**: Geração dinâmica contextualizada usando a API do Gemini 1.5 Flash em formato JSON estruturado.
    - **Modo Offline**: Geração algorítmica instantânea a partir das tabelas, inputs e erros escaneados da tela.
    - Validação instantânea (verde/vermelho) com justificativa de resposta e painel de score final.
- **📋 Cartilha de Bolso (Playbook) para Impressão**:
    - Resumo de consulta rápida com atalhos, boas práticas e prevenção de erros.
    - **Impressão Física (`window.print()`)**: Estilização via CSS `@media print` que oculta o dashboard escuro, botões e barras laterais, formatando a cartilha em um folheto limpo em preto e branco perfeito para impressão física ou PDF.

### 5. 🤖 Modo Automático — Pipeline Completo (faz tudo sozinho)
Na aba **Tutoriais em Vídeo → Automático**, você informa a URL do seu software e o sistema gera o pacote completo de entrega para os clientes, sem você clicar em nada:
1. **Varredura real**: um agente (Playwright/Chromium, backend local em `server/`) abre o sistema-alvo, percorre menus e páginas do mesmo domínio e lê títulos, botões e campos reais do DOM.
2. **Assistente em JSON**: gera o `assistant_guide.json` no formato do portal (sistema, assistente, módulos, base de conhecimento, FAQs, fluxos e gatilhos) a partir das telas encontradas — salvável no repositório do portal e exportável.
3. **Revisão obrigatória**: um plano de vídeo por módulo é montado (navegar, clicar por texto, preencher, rolar, narrar) e você revisa/edita/remove passos antes de executar. Ações destrutivas (excluir, apagar, pagar, enviar, confirmar compra, sair/logout, transmitir, cancelar) nascem **bloqueadas** e só rodam com confirmação explícita passo a passo.
4. **Manual em PDF**: capa, sumário, módulos com campos/botões/passo a passo/erros comuns, fluxos, FAQs e boas práticas (HTML imprimível + PDF via Chromium).
5. **Vídeos tutoriais automáticos — por último e em partes**: com a base e o assistente já prontos, o agente navega e clica sozinho no sistema gravando **um vídeo por módulo/fluxo** (não um vídeo único gigante), com roteiro/legenda derivados do passo a passo da base, destacando o elemento e mostrando a legenda numa faixa sobreposta — a legenda já sai **queimada no vídeo** (WebM via `recordVideo` do Playwright), cada parte com seu `.srt`/`.vtt` e cópia **MP4** quando o `ffmpeg` está instalado.
6. **Pacote de entrega**: tela de resultado com as etapas numeradas e checklist na ordem do pipeline (base/JSON ✓, PDF ✓, vídeos em partes ✓, legendas ✓) e download de tudo junto em **.zip** (com `manifesto.json`) ou item a item, por parte de vídeo.
- **Login**: se o sistema pedir login, use a janela visível (headed, padrão) e a pausa configurável para logar manualmente. Nenhuma senha é pedida nem armazenada.
- **Sem chave de API**: planejamento por regras + casamento de texto com os elementos reais da página.
- **Limitações reais**: o backend precisa estar rodando no seu computador (`iniciar-guia.bat` ou `npm run server`); MP4 e narração dependem de ffmpeg + uma voz disponível (ver Fase 1 no fim deste README); Android exige aparelho/emulador com depuração USB e Windows desktop roda no PC Windows; macOS/Linux/iOS ainda são stubs; revise vídeos e manual antes de entregar aos clientes.

### 🌍 Matriz de plataformas (arquitetura por adaptadores)
O Modo Automático foi desenhado para **qualquer plataforma**: a base de conhecimento, o JSON do assistente, o manual PDF e o formato dos vídeos/legendas são os **mesmos** — só muda o **adaptador** que explora o sistema, executa as ações e grava a tela (`server/adapters/`, interface comum: `explorar()` + `executarPlano()`). O portal em si já é multiplataforma por ser web.

| Plataforma | Status nesta versão | Requisitos / caminho técnico |
|---|---|---|
| 🌐 Web (navegador) | ✅ Disponível e testado | Backend local (`npm run server`) + Chromium do Playwright ou Chrome instalado. Roda em **Windows, Linux e Mac** e captura qualquer sistema web pela URL. |
| 🪟 Windows (app desktop) | ✅ Implementado (testar no PC Windows) | UI Automation (.NET/PowerShell) + captura ffmpeg gdigrab, rodando no PC Windows com o programa aberto; URL = título da janela. |
| 🍎 macOS (app desktop) | 🔜 Próxima etapa (stub documentado) | Accessibility API + ScreenCaptureKit, com permissões de Acessibilidade/Gravação de Tela. |
| 🐧 Linux (app desktop) | 🔜 Próxima etapa (stub documentado) | AT-SPI/xdotool + captura PipeWire/ffmpeg (varia com X11/Wayland). |
| 🤖 Android (app) | ✅ Implementado (testar em aparelho real) | ADB + UIAutomator + gravação `screenrecord`; aparelho/emulador com depuração USB; URL = pacote do app. |
| 📱 iOS (app) | 🔜 Próxima etapa (stub documentado) | WebDriverAgent/XCTest via Appium + ReplayKit/simulator; exige um Mac e assinatura Apple. |

Na tela do Modo Automático há o **seletor de plataforma** com o status de cada uma; adaptadores não implementados (macOS/Linux/iOS) respondem de forma limpa pela API (`GET /api/platforms` lista todos com status e requisitos).

### 6. 🎬 Gravador Manual de Tutoriais em Vídeo
Aba **Tutoriais em Vídeo**: grave a janela do seu sistema enquanto executa as ações e gere um vídeo tutorial para os clientes.
- **Captura de tela**: usa o seletor do navegador (`getDisplayMedia`) — você escolhe a janela/aba/tela do seu software.
- **Roteiro de passos**: escreva a legenda de cada passo (adicionar/editar/remover/reordenar ou importar de um `.txt`, um passo por linha).
- **Legenda queimada no vídeo**: título, número do passo e legenda são desenhados sobre a gravação (canvas 1280×720), então aparecem em qualquer player.
- **Durante a gravação**: botões de próximo/anterior passo, pausar/retomar e parar; setas ← → trocam o passo com o portal em foco. O tempo de cada legenda é registrado automaticamente.
- **Voz opcional**: checkbox de microfone, mixado com o áudio da tela quando houver.
- **Saídas**: vídeo **WebM** para download, legendas **.srt** e **.vtt** com os tempos, prévia do vídeo gravado e metadados (título, roteiro, tempos) salvos no assistente ativo para regravar depois. O arquivo de vídeo fica no seu computador.

### 7. ✏️ Editor da Base + Backup
Aba **Editor e Backup**:
- **Editor de módulos**: criar/editar/excluir módulos (nome, descrição, objetivo, passo a passo e erros comuns), com busca.
- **Editor de FAQs**: criar/editar/excluir perguntas frequentes, com busca.
- **Perguntas sem resposta**: o que o chat não soube responder cai numa lista para você responder e transformar em FAQ.
- **Backup**: exportar o assistente ativo ou todos em JSON e importar de volta (neste ou em outro computador), com validação do formato. Também aceita importar um `assistant_guide.json` puro.
- Tudo é salvo automaticamente no repositório do navegador (`saved_assistants_repository`) e já vale no chat, podcast e treinamento.

---

### 8. 🔐 Login de usuários + MariaDB (opcional)
- **Tela de login**: o portal abre pedindo usuário e senha. Padrão de primeiro acesso: **`admin` / `admin`** — é senha padrão, **troque após entrar** (botão com seu login no canto inferior esquerdo → trocar senha; admin também lista/cria usuários com papel admin/comum).
- **Com MariaDB**: configure o `.env` (copie de `.env.example`: `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`) e rode `npm run server`. O backend (driver `mysql2`) cria as tabelas sozinho na primeira conexão e semeia o admin com senha hasheada (scrypt, nunca texto puro). Schema completo em `server/schema.sql` — tabelas `usuarios`, `assistentes`, `tutoriais` (metadados, incluindo caminho do `.srt`) e `perguntas_sem_resposta`. Para criar o banco na mão: `CREATE DATABASE guia CHARACTER SET utf8mb4;` e, se quiser, `mysql -u root -p guia < server/schema.sql`.
- **Sem MariaDB (modo local/demo)**: nada quebra — o login vai pelo backend com arquivo local (`server/data-local.json`, só hashes) e os dados seguem no navegador; se nem o backend estiver no ar, há login local de demonstração no navegador (admin/admin) para testar. O `GET http://localhost:4317/health` informa o modo em `banco.modo` (`mariadb` ou `local`).
- **Persistência**: com o banco conectado, o pipeline salva automaticamente o assistente gerado e os metadados de cada tutorial (vídeo, `.srt`, `.vtt`, tempos) no MariaDB; endpoints `POST /api/assistentes`, `POST /api/tutoriais` e `POST /api/perguntas-sem-resposta` também gravam quando o banco está ativo (em modo local respondem `salvo:false` sem erro).
- **Limitação honesta**: login só no frontend não é segurança forte — para uso real com clientes, rode backend + MariaDB e troque a senha padrão.

### 9. 🎞️ Legenda .srt em todo vídeo (para gerar o áudio depois)
Todo vídeo gerado — automático ou manual — sai acompanhado de **legenda `.srt`** com os tempos de cada passo, mais `.vtt` e **roteiro de narração `.txt`** (texto limpo por passo). No modo automático eles vão dentro do pacote `.zip` e também têm download individual na tela de resultado; no gravador manual, os botões de download ficam junto do vídeo pronto e dos tutoriais salvos. Objetivo: importar o `.srt` num editor/TTS e gerar a narração sincronizada depois.

## 📂 Estrutura de Pastas e Arquivos

O projeto segue a estrutura padrão de uma aplicação React moderna construída com Vite e TypeScript:

```bash
modulo-assistente/
├── public/                 # Recursos estáticos acessíveis diretamente pela aplicação
│   ├── male_avatar.png     # Retrato realista do assistente Lucas (Masc)
│   ├── female_avatar.png   # Retrato realista da assistente Sofia (Fem)
│   └── favicon.svg         # Favorito da aba do navegador
├── src/
│   ├── assets/             # Ativos e imagens consumidos pelo React
│   ├── components/         # Componentes organizados do Portal
│   │   ├── ScannerConsole.tsx     # Terminal animado que simula a varredura (Crawler)
│   │   ├── TutorialRecorder.tsx   # Gravador manual de tutoriais em vídeo com legenda
│   │   ├── AutoTutorial.tsx       # Modo automático: pipeline completo de tutoriais
│   │   ├── KnowledgeEditor.tsx    # Editor de módulos/FAQs e perguntas sem resposta
│   │   └── BackupPanel.tsx        # Exportar/importar backup dos assistentes
│   │   └── modulo-assistente/     # Módulo embarcado
│   │       ├── AssistantDrawer.tsx # Componente de drawer flutuante do assistente
│   │       └── assistant_guide.json # Base gerada
│   ├── App.tsx             # Arquivo central (Configurador, Chat, Podcast, Treinamento, Exportador)
│   ├── index.css           # Design system premium dark/glassmorphic e regras de impressão (@media print)
│   ├── main.tsx            # Ponto de entrada da renderização React
│   └── types.ts            # Tipagens do TypeScript
├── server/                 # Backend local do Modo Automático (Node + Playwright)
│   ├── index.mjs           # Servidor HTTP (porta 4317): plano, sessões, downloads
│   ├── agent.mjs           # Agente de navegação + gravação de vídeo com legenda
│   ├── pipeline.mjs        # Varredura, JSON, manual PDF e pacote .zip
│   ├── adapters/           # Adaptadores: web, android e windows funcionais; macos/linux/ios = stubs
│   ├── demo.html           # Sistema de demonstração p/ testar (http://localhost:4317/demo)
│   └── output/             # Vídeos/pacotes gerados (fora do Git)
├── scratch/                # Scripts auxiliares e de automação
│   └── push_to_github.js   # Script CLI para criação automática de repositórios no GitHub
├── eslint.config.js        # Configurações de padronização de código
├── tsconfig.json           # Configurações gerais do compilador TypeScript
├── vite.config.ts          # Arquivo de configuração de empacotamento do Vite
└── README.md               # Este arquivo (Manual Geral do Desenvolvedor)
```

---

## 🛠️ Tecnologias Utilizadas

1. **Core**: React (v19) com TypeScript (v5) e Vite (v6).
2. **Estilização**: Vanilla CSS com variáveis CSS, Glassmorphism, animações fluídas de HMR e regras especializadas para folha de impressão física.
3. **Áudio & Voz (TTS)**:
   - **Online**: API do Google AI Studio (Gemini 1.5 Flash) configurando `responseModalities: ["AUDIO"]` para saída de áudio com as vozes de estúdio ultra-realistas `Puck` (Lucas) e `Aoede` (Sofia).
   - **Offline (Fallback)**: API de Síntese de Voz Nativa do Navegador (`SpeechSynthesis`) filtrando vozes locais de português.
4. **Armazenamento**: `localStorage` do navegador para persistência da chave de API e do repositório de assistentes.

---

## 🚀 Como Executar o Projeto Localmente

### Pré-requisitos
- Node.js instalado (versão 18 ou superior).
- NPM (gerenciador de pacotes).

### Passo 1: Instalar as Dependências
Abra o terminal na pasta do projeto e execute:
```bash
npm install
```

### Passo 2: Iniciar o Servidor de Desenvolvimento
Inicie a aplicação localmente:
```bash
npm run dev
```

### Passo 2b: Ligar o Motor Automático (tutoriais automáticos)
Na primeira vez, baixe o navegador do agente:
```bash
npx playwright install chromium
```
Depois, em outro terminal na mesma pasta, deixe o backend rodando:
```bash
npm run server
```
Ele sobe em **http://localhost:4317** (só no seu computador). Para testar sem um sistema seu, use a página de demonstração **http://localhost:4317/demo** como URL-alvo na aba Tutoriais → Automático. Opcional: instale o `ffmpeg` para ganhar a cópia MP4 dos vídeos.
O servidor estará disponível no endereço: **[http://localhost:5174/](http://localhost:5174/)**

### Passo 3: Compilar para Produção (Build)
Para compilar o código e validar a corretude das tipagens estritas do TypeScript:
```bash
npm run build
```
O resultado de distribuição otimizada será salvo na pasta `dist/`.

---

## 💬 Exportação do Chat Flutuante (Widget)

O portal permite baixar um arquivo autossuficiente chamado `[nome_do_sistema]_widget.html`:
- Contém todo o JSON da base de conhecimento (incluindo o manual complementar e documentação do README) embutido.
- Fornece um chat flutuante completo com inteligência artificial local de correspondência de gatilhos (NLP local sem consumo de tokens).
- Oferece suporte nativo de áudio gratuito utilizando a síntese do próprio navegador, de acordo com o avatar selecionado (Lucas ou Sofia).
- A caixa de busca do widget realiza pesquisas inteligentes parágrafo por parágrafo do manual de treinamento suplementar de forma autônoma e offline.

---

## ✍️ Guia de Orientações no Código (`App.tsx`)

Ao abrir o arquivo `src/App.tsx`, você encontrará orientações comentadas sobre:
- **`generateErpJson`**: Função programática que monta o JSON de conhecimento (módulos, FAQs, gatilhos, etc.).
- **`enrichJsonWithReadme`**: Parser local que analisa o conteúdo da documentação Markdown carregada para injetar regras operacionais nos módulos e FAQs correspondentes.
- **`fetchGeminiAudio`**: Integração com as vozes de estúdio Gemini configurando modality de AUDIO nativa.
- **`generateOfflineQuiz` / `fetchGeminiQuiz`**: Motores de questionário didático de múltipla escolha para validação de onboarding.
- **`triggerChatResponse`**: Motor de correspondência semântica NLP que localiza FAQs, fluxos operacionais e parágrafos do manual complementar sem consumo de internet ou tokens.

---

## 👤 Assistente personalizado (nome + foto) e chat incorporável

Antes de gerar a varredura — na tela inicial, na barra lateral e no modo automático — você escolhe **o rosto do assistente** (avatar homem ou mulher, em `public/avatars/avatar-homem.jpg` / `avatar-mulher.jpg`) e **escreve o nome dele** (ex.: "Rafa do Suporte"). A escolha fica salva no navegador e vale para tudo que nasce daquela varredura:

- **Chat do portal e podcast**: foto + nome no cabeçalho e nas mensagens.
- **JSON do assistente** (`assistant_guide.json`): o bloco `assistente` carrega `nome`, `genero`, `saudacao` e `avatar` com a **foto embutida em base64** (`avatar.fotoDataUri`, ~45 KB) + o caminho do arquivo (`avatar.arquivo`). Assim o chat funciona sozinho em outro sistema, sem arquivo solto.
- **Manual PDF/HTML**: capa apresenta o assistente com foto e nome.
- **Vídeos tutoriais** (automático e manual): a legenda queimada mostra a foto circular + o nome do assistente em cada passo.
- **Widget exportado**: botão flutuante é a foto do assistente; o cabeçalho mostra foto + nome.

### Como incorporar o chat no sistema do cliente
1. No portal, clique em **Baixar Chat Flutuante** — sai um único arquivo `[sistema]_widget.html`, autossuficiente (foto, nome e base de conhecimento embutidos, sem servidor).
2. Para testar, abra o arquivo no navegador e clique na foto no canto inferior direito.
3. Para colocar dentro do sistema do cliente, copie do arquivo o bloco `<style>`, a `<div class="agy-widget-container">` e a tag `<script>`, e cole no final do HTML do sistema (antes de `</body>`). Opcional: link do FontAwesome no `<head>` para os ícones de áudio.
4. Alternativa React: copie a pasta `src/components/modulo-assistente` (AssistantDrawer) para o projeto do cliente e passe o JSON gerado — o Drawer mostra foto + nome e responde por FAQ, módulos, base de conhecimento e manual (ver o README daquela pasta).

> Compatibilidade: `public/male_avatar.png` e `public/female_avatar.png` (nomes antigos) agora contêm as fotos novas, para nada que referencie os nomes antigos quebrar. O código novo usa `public/avatars/avatar-homem.jpg` / `avatar-mulher.jpg` (cópias em `src/assets/` para embutir em base64 no bundle).

---

## 🚀 Melhorias recentes (6 fases)

### 1. 🔊 Narração por voz automática nos vídeos
Cada vídeo sai com **voz do assistente** (feminina/masculina conforme o avatar) falando os passos, sincronizada com a legenda queimada, no MP4 final + arquivo `tutorial-*-narracao.mp3` separado no pacote. Provedor plugável e **grátis por padrão** (`server/tts.mjs`), tentado nesta ordem: **edge-tts** (vozes neurais pt-BR, `pip install edge-tts`, internet) → **Piper** local offline (ver `server/voices/README.md`) → **voz do Windows (SAPI)** → espeak-ng → API externa compatível com OpenAI (`TTS_API_KEY` no `.env`, chave sua). Sem nenhuma voz disponível, o vídeo sai só com legenda e o log avisa — nunca quebra. `TTS_PROVIDER=off` desliga.

### 2. 🖱️ Instalador de 1 clique
- **Windows**: duplo clique em `iniciar-guia.bat` (ou `iniciar-guia.ps1`) — verifica o Node (abre o download se faltar), instala dependências na primeira vez, sobe motor + portal e abre o navegador em http://localhost:5174.
- **Linux/macOS**: `./iniciar-guia.sh`.
- **Instalador .exe**: `instalador/guia-instalador.iss` (Inno Setup) gera `Guia-Setup.exe` com atalho na Área de Trabalho — instruções de compilação no próprio arquivo.

### 3. 🌐 Página publicada do cliente
O pacote inclui `pagina-cliente/index.html`: página estática na identidade Guia com nome/foto do assistente, vídeos em partes, botão do manual PDF, módulos, FAQs e o **chat incorporável funcionando na página**. Abre com duplo clique (`file://`, vídeos por caminho relativo) e pode ser hospedada como está, junto da pasta do pacote.

### 4. 🧠 IA opcional na varredura
Com `AI_API_KEY` no `.env` (provedor `openai` compatível ou `gemini`, ver `.env.example`), descrições, passos/legendas e FAQs são reescritos de forma mais natural, sem inventar telas/botões. Sem chave: regras atuais. Erro de chave/rede volta para as regras sem quebrar. Custo com modelo pequeno: centavos por varredura. A chave nunca fica no código/Git.

### 5. 📱🪟 Adaptadores Android e Windows desktop
- **Android**: aparelho/emulador com depuração USB + `adb`. Varredura pela hierarquia UIAutomator, toques por texto, gravação `screenrecord`, legenda queimada + narração. No campo URL, o pacote do app (`com.empresa.sistema`). Sem aparelho, erro limpo e explicado.
- **Windows desktop**: rodando o Guia no PC Windows com o programa aberto — UI Automation (.NET/PowerShell) lê os elementos e clica; captura com ffmpeg `gdigrab`. No campo URL, o título da janela.
- macOS/Linux/iOS: stubs honestos com caminho técnico documentado.

### 6. ✨ Acabamentos
- **Troca obrigatória da senha padrão** admin no primeiro login (tela dedicada; nova senha não pode ser "admin").
- **Histórico de versões por sistema** na tela do modo automático: execuções anteriores com data, plataforma e downloads (pacote, PDF, JSON, página, relatório).
- **Relatório "o que mudou desde a última varredura"** (`relatorio-mudancas.md` no pacote): módulos/campos/botões/passos adicionados, removidos ou alterados e quais vídeos regravar.
