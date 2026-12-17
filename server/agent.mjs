/* ==========================================================================
   AGENTE DE TUTORIAL AUTOMÁTICO
   --------------------------------------------------------------------------
   Abre o sistema-alvo (web) num Chromium controlado pelo Playwright, lê o
   DOM, executa um plano de ações revisado pelo usuário (navegar, clicar por
   texto, preencher, rolar, esperar), mostra a legenda de cada passo numa
   faixa sobreposta na própria página (portanto a legenda já sai QUEIMADA
   no vídeo) e grava tudo com recordVideo do Playwright (WebM).
   Também gera .srt/.vtt com os tempos e, se houver ffmpeg, uma cópia MP4
   (útil para WhatsApp). Sem chave de API: planejamento por regras +
   casamento de texto com os elementos reais da página.
   SEGURANÇA: ações destrutivas/irreversíveis nascem bloqueadas e só rodam
   se o usuário confirmar explicitamente na revisão do plano. Nenhuma senha
   é pedida nem armazenada — login, quando necessário, é manual na janela
   visível (headed) durante a pausa inicial configurável.
   ========================================================================== */
import { spawn } from 'node:child_process';
import { mkdir, writeFile, rename, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeAssistantIdentity } from './assistantIdentity.mjs';
import { narrateTimeline, muxNarrationIntoMp4 } from './tts.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const OUTPUT_DIR = path.join(__dirname, 'output');

/* Palavras que marcam uma ação como destrutiva/irreversível. */
const DESTRUCTIVE_RE =
  /\b(excluir|exclua|apagar|apague|deletar|delete|remover registro|pagar|pagamento|efetuar pagamento|enviar|confirmar compra|finalizar compra|finalizar pedido|transmitir|cancelar nota|cancelar pedido|sair|logout|log out|desativar|inativar)\b/i;

export function isDestructive(text = '') {
  return DESTRUCTIVE_RE.test(String(text));
}


/* Abre o Chromium do Playwright; se ele não estiver baixado, usa um
   Chrome/Chromium já instalado no computador (Windows/macOS/Linux).
   Pode forçar com a variável de ambiente CHROME_PATH. */
export async function launchBrowser(opts = {}) {
  const { chromium } = await import('playwright');
  try {
    return await chromium.launch(opts);
  } catch (e) {
    const candidatos = [
      process.env.CHROME_PATH,
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
      '/opt/meta-chromium/chrome',
    ].filter(Boolean);
    for (const exe of candidatos) {
      if (existsSync(exe)) return chromium.launch({ ...opts, executablePath: exe });
    }
    throw new Error(
      'Navegador do agente não encontrado. Rode "npx playwright install chromium" na pasta do projeto ' +
      'ou instale o Google Chrome. Detalhe: ' + e.message.split('\n')[0],
    );
  }
}

const normalize = (s = '') =>
  String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

/* --------------------------------------------------------------------------
   Leitura do DOM: elementos visíveis e acionáveis da página atual.
   -------------------------------------------------------------------------- */
export async function inspectPage(page) {
  return page.evaluate(() => {
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none';
    };
    const labelOf = (el) => {
      const aria = el.getAttribute('aria-label');
      if (aria) return aria.trim();
      if (el.id) {
        const lab = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
        if (lab) return lab.textContent.trim();
      }
      return (el.placeholder || el.name || el.title || '').trim();
    };
    const pick = (selector, kind) =>
      Array.from(document.querySelectorAll(selector))
        .filter(visible)
        .map((el) => ({
          kind,
          tag: el.tagName.toLowerCase(),
          text: (el.innerText || el.value || labelOf(el) || '').replace(/\s+/g, ' ').trim().slice(0, 90),
          type: el.getAttribute('type') || '',
          href: el.getAttribute('href') || '',
        }))
        .filter((e) => e.text);
    return {
      title: document.title,
      url: location.href,
      headings: pick('h1,h2,h3', 'heading'),
      links: pick('a[href]', 'link'),
      buttons: pick('button,[role="button"],input[type="submit"],input[type="button"]', 'button'),
      fields: pick('input:not([type="hidden"]):not([type="submit"]):not([type="button"]),textarea,select', 'field'),
    };
  });
}

/* --------------------------------------------------------------------------
   Planejamento por regras.
   Entrada: objetivo + passos do fluxo/módulo escolhido (textos) e, quando
   disponível, o inventário do DOM da página inicial.
   Saída: lista de ações revisável. Tipos: goto, click, fill, scroll,
   wait, narrate. Cada ação tem `explicacao` (a legenda) e, se destrutiva,
   `bloqueada: true` + `confirmada: false`.
   -------------------------------------------------------------------------- */
export function buildPlan({ url, titulo, objetivo, passos = [], dom = null }) {
  const actions = [];
  const push = (a) => {
    const destructive = isDestructive(`${a.alvo || ''} ${a.explicacao || ''}`);
    actions.push({
      id: `a${actions.length + 1}`,
      tipo: a.tipo,
      alvo: a.alvo || '',
      valor: a.valor || '',
      explicacao: a.explicacao || '',
      bloqueada: destructive,
      confirmada: false,
    });
  };

  push({ tipo: 'narrate', explicacao: `Olá! Neste tutorial você vai aprender: ${objetivo || titulo || 'como usar o sistema'}. Acompanhe cada passo na tela.` });
  push({ tipo: 'goto', alvo: url, explicacao: 'Primeiro, abrimos o sistema no navegador.' });

  const quoted = (text) => {
    const m = String(text).match(/['‘’“”]([^'‘’“”]{2,60})['‘’“”]/);
    return m ? m[1].trim() : '';
  };

  if (passos.length) {
    for (const passo of passos) {
      const texto = typeof passo === 'string' ? passo : `${passo.titulo || ''}. ${passo.descricao || ''}`.trim();
      const alvo = quoted(texto);
      const low = normalize(texto);
      if (/\b(preencha|preencher|informe|informar|insira|inserir|digite|digitar|cadastre os dados)\b/.test(low) && !alvo) {
        push({ tipo: 'scroll', explicacao: texto });
      } else if (alvo) {
        push({ tipo: 'click', alvo, explicacao: texto });
      } else if (/\b(clique|clicar|selecione|selecionar|acesse|acessar|abra|abrir|va para|vá para)\b/.test(low)) {
        // tenta casar alguma palavra do passo com um elemento real da página
        const candidatos = dom ? [...dom.links, ...dom.buttons] : [];
        const achado = candidatos.find((c) => c.text.length > 2 && low.includes(normalize(c.text)));
        if (achado) push({ tipo: 'click', alvo: achado.text, explicacao: texto });
        else push({ tipo: 'narrate', explicacao: texto });
      } else {
        push({ tipo: 'narrate', explicacao: texto });
      }
    }
  } else if (dom) {
    // Sem fluxo escolhido: tour guiado pelos elementos seguros da página,
    // priorizando os que casam com palavras do objetivo.
    const palavras = normalize(objetivo).split(/\W+/).filter((w) => w.length > 3);
    const seguros = [...dom.links, ...dom.buttons].filter((c) => !isDestructive(c.text));
    const relevantes = seguros.filter((c) => palavras.some((p) => normalize(c.text).includes(p)));
    const tour = (relevantes.length ? relevantes : seguros).slice(0, 6);
    if (dom.headings[0]) {
      push({ tipo: 'narrate', explicacao: `Esta é a tela inicial: ${dom.headings[0].text}. Vamos conhecer as principais opções.` });
    }
    for (const item of tour) {
      push({ tipo: 'click', alvo: item.text, explicacao: `Agora clicamos em “${item.text}” para abrir essa área do sistema.` });
      push({ tipo: 'scroll', explicacao: 'Observe as informações e opções desta tela.' });
      push({ tipo: 'goto', alvo: url, explicacao: 'Voltamos para a tela inicial para continuar o tour.' });
    }
    if (!tour.length) push({ tipo: 'scroll', explicacao: 'Vamos percorrer a tela para conhecer as opções disponíveis.' });
  } else {
    push({ tipo: 'scroll', explicacao: 'Vamos percorrer a tela inicial para conhecer as opções do sistema.' });
  }

  push({ tipo: 'narrate', explicacao: 'Pronto! Você concluiu o tutorial. Se ficar alguma dúvida, fale com o suporte.' });
  return actions;
}

/* --------------------------------------------------------------------------
   Legendas .srt / .vtt a partir dos tempos registrados.
   -------------------------------------------------------------------------- */
function ts(seconds, sep) {
  const ms = Math.round((seconds - Math.floor(seconds)) * 1000);
  const s = Math.floor(seconds) % 60;
  const m = Math.floor(seconds / 60) % 60;
  const h = Math.floor(seconds / 3600);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}${sep}${String(ms).padStart(3, '0')}`;
}
export const buildSrt = (tempos) =>
  tempos.map((t, i) => `${i + 1}\n${ts(t.inicio, ',')} --> ${ts(t.fim, ',')}\n${t.texto}\n`).join('\n');
export const buildVtt = (tempos) =>
  'WEBVTT\n\n' + tempos.map((t) => `${ts(t.inicio, '.')} --> ${ts(t.fim, '.')}\n${t.texto}\n`).join('\n');

/* Roteiro de narração (.txt limpo, um passo por bloco) para gerar o áudio
   depois num editor/TTS a partir das legendas. */
export const buildNarrationTxt = (titulo, tempos) =>
  `Roteiro de narração — ${titulo}\n` +
  `Gerado pelo Guia. Use junto com o arquivo .srt (mesmos tempos) para gerar o áudio num editor.\n\n` +
  tempos.map((t, i) => `[${ts(t.inicio, ',')} --> ${ts(t.fim, ',')}] Passo ${i + 1}: ${t.texto}`).join('\n\n') + '\n';

/* Faixa de legenda injetada na página — sai queimada no vídeo gravado. */
async function showCaption(page, titulo, texto, passo, total, assistente) {
  await page.evaluate(
    ({ titulo, texto, passo, total, assistente }) => {
      let bar = document.getElementById('__tutorial_caption__');
      if (!bar) {
        bar = document.createElement('div');
        bar.id = '__tutorial_caption__';
        bar.style.cssText =
          'position:fixed;left:0;right:0;bottom:0;z-index:2147483647;pointer-events:none;' +
          'background:linear-gradient(180deg,rgba(6,12,24,0) 0%,rgba(6,12,24,.92) 38%);' +
          'color:#fff;font-family:Arial,Helvetica,sans-serif;padding:34px 48px 26px;text-align:center;';
        document.documentElement.appendChild(bar);
      }
      const escHtml = (v) => String(v || '').replace(/</g, '&lt;');
      const avatar = assistente?.avatar?.fotoDataUri
        ? `<div style="display:flex;align-items:center;gap:14px;justify-content:center;margin-bottom:8px">` +
          `<img src="${assistente.avatar.fotoDataUri}" style="width:64px;height:64px;border-radius:50%;object-fit:cover;border:3px solid #38BDF8;box-shadow:0 4px 16px rgba(0,0,0,.6)"/>` +
          `<div style="text-align:left"><div style="font-size:24px;font-weight:800;color:#F1F5F9;text-shadow:0 2px 8px rgba(0,0,0,.8)">${escHtml(assistente.nome)}</div>` +
          `<div style="font-size:13px;letter-spacing:2px;color:#38BDF8;font-weight:700">${escHtml(titulo)} &nbsp;•&nbsp; PASSO ${passo} DE ${total}</div></div></div>`
        : `<div style="font-size:15px;letter-spacing:2px;color:#38BDF8;font-weight:700;margin-bottom:6px">${escHtml(titulo)} &nbsp;•&nbsp; PASSO ${passo} DE ${total}</div>`;
      bar.innerHTML = avatar +
        `<div style="font-size:30px;line-height:1.3;font-weight:700;text-shadow:0 2px 8px rgba(0,0,0,.8)">` +
        `${escHtml(texto)}</div>`;
    },
    { titulo, texto, passo, total, assistente },
  ).catch(() => {});
}

async function highlight(page, locator) {
  try {
    const handle = await locator.elementHandle({ timeout: 1500 });
    if (!handle) return;
    await handle.evaluate((el) => {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.style.outline = '4px solid #2563EB';
      el.style.outlineOffset = '3px';
      el.style.transition = 'outline .2s';
    });
    await page.waitForTimeout(650);
    await handle.evaluate((el) => { el.style.outline = ''; }).catch(() => {});
  } catch { /* destaque é cosmético */ }
}

/* Localiza um elemento clicável pelo texto visível (botão, link ou texto). */
async function findClickable(page, alvo) {
  const escaped = alvo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(escaped, 'i');
  const candidates = [
    page.getByRole('button', { name: re }),
    page.getByRole('link', { name: re }),
    page.getByRole('menuitem', { name: re }),
    page.getByRole('tab', { name: re }),
    page.getByText(re, { exact: false }),
  ];
  for (const loc of candidates) {
    try {
      const first = loc.first();
      if (await first.isVisible({ timeout: 800 })) return first;
    } catch { /* tenta o próximo */ }
  }
  return null;
}

async function findField(page, alvo) {
  const escaped = alvo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(escaped, 'i');
  const candidates = [
    page.getByLabel(re),
    page.getByPlaceholder(re),
    page.getByRole('textbox', { name: re }),
  ];
  for (const loc of candidates) {
    try {
      const first = loc.first();
      if (await first.isVisible({ timeout: 800 })) return first;
    } catch { /* próximo */ }
  }
  return null;
}

const readingTimeMs = (texto) => Math.min(4500, Math.max(2000, 900 + String(texto).length * 55));

function runFfmpeg(args) {
  return new Promise((resolve) => {
    const proc = spawn('ffmpeg', args, { stdio: 'ignore' });
    proc.on('error', () => resolve(false));
    proc.on('close', (code) => resolve(code === 0));
  });
}

/* --------------------------------------------------------------------------
   Execução da sessão: grava o vídeo, executa o plano, gera legendas.
   session = objeto mutável compartilhado com o servidor HTTP
   (status, log[], tempos[], arquivos{}, erro, stopRequested).
   -------------------------------------------------------------------------- */
export async function runSession(session) {
  const dir = session.outputDir || path.join(OUTPUT_DIR, session.id);
  const base = session.fileBase || 'tutorial';
  await mkdir(dir, { recursive: true });
  const log = (msg) => {
    session.log.push(`[${new Date().toLocaleTimeString('pt-BR')}] ${msg}`);
  };

  // Garante foto+nome na legenda mesmo se veio só {nome, genero} da UI
  session.assistente = normalizeAssistantIdentity(session.assistente);
  let browser;
  try {
    session.status = 'executando';
    log(`Abrindo o sistema-alvo: ${session.url} (${session.headed ? 'janela visível' : 'janela oculta'})`);
    browser = await launchBrowser({ headless: !session.headed, slowMo: 120 });
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      recordVideo: { dir, size: { width: 1280, height: 720 } },
    });
    const page = await context.newPage();
    const t0 = Date.now();
    const elapsed = () => (Date.now() - t0) / 1000;
    const total = session.actions.length;

    await page.goto(session.url, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch((e) => {
      log(`Aviso ao abrir a página inicial: ${e.message.split('\n')[0]}`);
    });

    if (session.loginWaitSeconds > 0) {
      log(`Pausa de ${session.loginWaitSeconds}s para login manual (nenhuma senha é armazenada).`);
      await showCaption(page, session.titulo, 'Faça login manualmente nesta janela, se o sistema pedir. O tutorial começa em seguida.', 0, total, session.assistente);
      await page.waitForTimeout(session.loginWaitSeconds * 1000);
    }

    for (let i = 0; i < session.actions.length; i++) {
      if (session.stopRequested) { log('Parada solicitada pelo usuário.'); break; }
      const action = session.actions[i];
      const inicio = elapsed();
      await showCaption(page, session.titulo, action.explicacao, i + 1, total, session.assistente);
      log(`Passo ${i + 1}/${total}: ${action.explicacao}`);

      try {
        if (action.bloqueada && !action.confirmada) {
          log(`  ⛔ Passo bloqueado por segurança (ação destrutiva sem confirmação): ${action.alvo || action.explicacao}`);
          await page.waitForTimeout(readingTimeMs(action.explicacao));
        } else if (action.tipo === 'goto') {
          await page.goto(action.alvo || session.url, { waitUntil: 'domcontentloaded', timeout: 45000 });
          await showCaption(page, session.titulo, action.explicacao, i + 1, total, session.assistente);
          await page.waitForTimeout(readingTimeMs(action.explicacao));
        } else if (action.tipo === 'click') {
          const loc = await findClickable(page, action.alvo);
          if (!loc) {
            log(`  ⚠️ Não encontrei “${action.alvo}” nesta tela — passo apenas narrado.`);
            await page.waitForTimeout(readingTimeMs(action.explicacao));
          } else {
            await highlight(page, loc);
            await loc.click({ timeout: 8000 });
            await page.waitForLoadState('domcontentloaded', { timeout: 8000 }).catch(() => {});
            await showCaption(page, session.titulo, action.explicacao, i + 1, total, session.assistente);
            await page.waitForTimeout(readingTimeMs(action.explicacao));
          }
        } else if (action.tipo === 'fill') {
          const loc = await findField(page, action.alvo);
          if (!loc) {
            log(`  ⚠️ Campo “${action.alvo}” não encontrado — passo apenas narrado.`);
          } else {
            await highlight(page, loc);
            await loc.fill(action.valor || '', { timeout: 8000 });
          }
          await page.waitForTimeout(readingTimeMs(action.explicacao));
        } else if (action.tipo === 'scroll') {
          await page.mouse.wheel(0, 520);
          await page.waitForTimeout(readingTimeMs(action.explicacao));
          await page.mouse.wheel(0, -520);
          await page.waitForTimeout(600);
        } else if (action.tipo === 'wait') {
          await page.waitForTimeout(Math.min(10000, Math.max(1000, Number(action.valor) || 2000)));
        } else {
          // narrate
          await page.waitForTimeout(readingTimeMs(action.explicacao));
        }
      } catch (e) {
        log(`  ⚠️ Passo falhou (${e.message.split('\n')[0]}) — seguindo para o próximo.`);
        await page.waitForTimeout(1200);
      }
      session.tempos.push({ texto: action.explicacao, inicio, fim: elapsed() });
    }

    const duracao = elapsed();
    await context.close(); // finaliza o arquivo de vídeo
    await browser.close();
    browser = null;

    // Localiza o WebM gerado pelo Playwright e renomeia para nome amigável.
    const files = await readdir(dir);
    const webm = files.find((f) => f.endsWith('.webm'));
    if (!webm) throw new Error('O Playwright não gerou o arquivo de vídeo.');
    const videoPath = path.join(dir, `${base}.webm`);
    await rename(path.join(dir, webm), videoPath);
    session.arquivos.video = videoPath;

    // Legendas SEMPRE acompanham o vídeo: .srt + .vtt (tempos por passo,
    // para gerar o áudio/narração depois num editor) + roteiro .txt limpo.
    // Garante fim > início em cada legenda (SRT válido em qualquer editor).
    session.tempos = session.tempos.map((t) => ({ ...t, fim: Math.max(t.fim, t.inicio + 0.5) }));
    const srtPath = path.join(dir, `${base}.srt`);
    const vttPath = path.join(dir, `${base}.vtt`);
    const roteiroPath = path.join(dir, `${base}-roteiro-narracao.txt`);
    await writeFile(srtPath, buildSrt(session.tempos), 'utf8');
    await writeFile(vttPath, buildVtt(session.tempos), 'utf8');
    await writeFile(roteiroPath, buildNarrationTxt(session.titulo || base, session.tempos), 'utf8');
    session.arquivos.srt = srtPath;
    session.arquivos.vtt = vttPath;
    session.arquivos.roteiro = roteiroPath;
    log('Legendas .srt/.vtt + roteiro de narração .txt gerados (use o .srt para gerar o áudio depois).');

    // Cópia MP4 via ffmpeg (a legenda já está queimada pela faixa sobreposta).
    const mp4Path = path.join(dir, `${base}.mp4`);
    const okMp4 = await runFfmpeg([
      '-y', '-i', videoPath, '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart', '-an', mp4Path,
    ]);
    if (okMp4) {
      session.arquivos.mp4 = mp4Path;
      log('Cópia MP4 gerada com ffmpeg (legenda já queimada no vídeo).');
    } else {
      log('ffmpeg não disponível ou falhou — entregue o WebM + legendas .srt/.vtt.');
    }

    // Narração por voz sincronizada (masculina/feminina conforme o avatar).
    // Sem voz disponível, segue só com legenda e avisa — nunca quebra.
    session.narracao = null;
    try {
      const narr = await narrateTimeline({
        tempos: session.tempos, genero: session.assistente?.genero || 'feminino',
        dir, base, duracaoTotal: duracao, log,
      });
      if (narr) {
        session.arquivos.narracao = narr.arquivoMp3;
        session.narracao = { provedor: narr.provedor, genero: session.assistente?.genero || 'feminino' };
        if (!session.arquivos.mp4) {
          const okMp4b = await runFfmpeg(['-y', '-i', videoPath, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', mp4Path]);
          if (okMp4b) session.arquivos.mp4 = mp4Path;
        }
        if (session.arquivos.mp4 && await muxNarrationIntoMp4(mp4Path, narr.arquivoMp3)) {
          log('MP4 final com narração por voz + legenda queimada.');
        }
      }
    } catch (e) {
      log(`⚠️ Narração não gerada (${e.message.split('\n')[0]}) — vídeo segue com legenda.`);
    }

    session.duracaoSegundos = Math.round(duracao);
    for (const [k, p] of Object.entries(session.arquivos)) {
      const st = await stat(p).catch(() => null);
      if (st) session.tamanhos[k] = st.size;
    }
    session.status = session.stopRequested ? 'interrompido' : 'concluido';
    log(`Tutorial ${session.status}: ${session.duracaoSegundos}s de vídeo, ${session.tempos.length} legendas.`);
  } catch (e) {
    session.status = 'erro';
    session.erro = e.message;
    log(`Erro: ${e.message}`);
    if (browser) await browser.close().catch(() => {});
  }
}
