/* ==========================================================================
   PIPELINE COMPLETO DO MODO AUTOMÁTICO
   --------------------------------------------------------------------------
   A partir da URL-alvo:
   1. Varre o sistema (páginas do mesmo domínio + botões de navegação de
      SPA), lendo menus, títulos, formulários e botões reais do DOM.
   2. Gera a base de conhecimento (assistant_guide.json) no formato do
      portal: sistema, assistente, modulos, base_conhecimento, faq,
      fluxos, gatilhos, texto_manual.
   3. Gera um plano de vídeo por módulo (revisável na UI antes de rodar).
   4. Gera o manual em HTML imprimível e PDF (Chromium/Playwright).
   5. Empacota tudo (JSON + PDF + vídeos + legendas + manifesto) em .zip
      quando o comando `zip` existe; senão, downloads individuais.
   Segurança: varredura só clica em navegação segura (nunca em ações
   destrutivas); planos nascem com passos destrutivos bloqueados.
   ========================================================================== */
import { spawn } from 'node:child_process';
import { mkdir, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { buildPlan, inspectPage, isDestructive, launchBrowser, runSession, OUTPUT_DIR } from './agent.mjs';
import { applyAssistantIdentity, normalizeAssistantIdentity } from './assistantIdentity.mjs';
import { buildClientPageHtml } from './clientPage.mjs';
import { previousGuide, diffGuides, diffReportMarkdown, registerRun } from './history.mjs';

const slugify = (s = '') =>
  String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'modulo';
const esc = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* --------------------------------------------------------------------------
   1. VARREDURA
   -------------------------------------------------------------------------- */
export async function crawlSystem({ url, headed = false, loginWaitSeconds = 0, maxTelas = 12, log = () => {} }) {
  const browser = await launchBrowser({ headless: !headed });
  const telas = [];
  const seen = new Set();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(900);
    if (loginWaitSeconds > 0) {
      log(`Pausa de ${loginWaitSeconds}s para login manual antes da varredura.`);
      await page.waitForTimeout(loginWaitSeconds * 1000);
    }
    const origin = new URL(page.url()).origin;

    const capture = async (rotulo) => {
      const dom = await inspectPage(page);
      const key = `${dom.url}::${dom.headings.map((h) => h.text).join('|')}`;
      if (seen.has(key)) return null;
      seen.add(key);
      const tela = { rotulo: rotulo || dom.headings[0]?.text || dom.title || 'Tela inicial', ...dom };
      telas.push(tela);
      log(`Tela encontrada: ${tela.rotulo} (${dom.buttons.length} botões, ${dom.fields.length} campos, ${dom.links.length} links)`);
      return tela;
    };

    const inicial = await capture('Tela inicial');

    // 1a. Botões de navegação (menu lateral/topo de SPA): clica só nos
    // seguros e captura o estado resultante, voltando à URL inicial.
    const navTexts = [...(inicial?.buttons || []), ...(inicial?.links || [])]
      .map((b) => b.text)
      .filter((t, i, arr) => t && arr.indexOf(t) === i && !isDestructive(t) && t.length <= 40)
      .slice(0, 10);
    for (const texto of navTexts) {
      if (telas.length >= maxTelas) break;
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(500);
        const re = new RegExp(texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        const loc = page.getByRole('button', { name: re }).first();
        const link = page.getByRole('link', { name: re }).first();
        if (await loc.isVisible({ timeout: 600 }).catch(() => false)) await loc.click({ timeout: 5000 });
        else if (await link.isVisible({ timeout: 600 }).catch(() => false)) await link.click({ timeout: 5000 });
        else continue;
        await page.waitForTimeout(900);
        await capture(texto);
      } catch { /* item de menu não clicável: segue */ }
    }

    // 1b. Links internos (mesmo domínio) ainda não visitados.
    const hrefs = [...new Set(telas.flatMap((t) => t.links.map((l) => l.href)).filter(Boolean))];
    for (const href of hrefs) {
      if (telas.length >= maxTelas) break;
      let abs;
      try { abs = new URL(href, url); } catch { continue; }
      if (abs.origin !== origin || /logout|sair|excluir|delete/i.test(abs.pathname)) continue;
      try {
        await page.goto(abs.href, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(700);
        await capture('');
      } catch { /* página inacessível: segue */ }
    }
  } finally {
    await browser.close().catch(() => {});
  }
  return telas;
}

/* --------------------------------------------------------------------------
   2. BASE DE CONHECIMENTO a partir das telas reais encontradas
   -------------------------------------------------------------------------- */
export function buildGuide({ sistemaNome, url, telas, assistente }) {
  const sistema = (sistemaNome || telas[0]?.title || 'Sistema').toUpperCase();
  const rotulosMenu = new Set(telas.map((t) => t.rotulo));
  const modulos = telas.map((tela) => {
    const nome = (tela.rotulo && tela.rotulo !== 'Tela inicial')
      ? tela.rotulo
      : (tela.headings.find((h) => h.tag === 'h2')?.text || tela.headings[0]?.text || tela.rotulo || 'Tela');
    const campos = tela.fields.map((f) => ({
      nome: f.text, tipo: f.type || 'Texto',
      descricao: `Campo “${f.text}” da tela ${nome}.`, exemplo: '', obrigatorio: false,
    }));
    const botoes = tela.buttons.map((b) => ({
      nome: b.text, acao: slugify(b.text),
      descricao: isDestructive(b.text)
        ? `Ação sensível: ${b.text}. Use com cuidado, pois pode ser irreversível.`
        : `Executa a ação “${b.text}” na tela ${nome}.`,
    }));
    const passos = [
      `Acesse a área “${tela.rotulo}” pelo menu do sistema.`,
      ...(campos.length ? [`Preencha os campos da tela: ${campos.map((c) => c.nome).join(', ')}.`] : []),
      ...botoes.filter((b) => !isDestructive(b.nome) && !rotulosMenu.has(b.nome)).slice(0, 4).map((b) => `Clique em '${b.nome}' — ${b.descricao}`),
      'Confira as informações na tela antes de confirmar qualquer operação.',
    ];
    return {
      id: slugify(nome),
      nome,
      descricao: `Área “${nome}” identificada na varredura automática de ${url}.`,
      objetivo: `Utilizar a tela ${nome} e suas ações: ${botoes.map((b) => b.nome).join(', ') || 'consulta de informações'}.`,
      telas: [{
        id: `${slugify(nome)}_principal`, nome, url: tela.url,
        descricao: `Tela ${nome} com ${campos.length} campo(s) e ${botoes.length} botão(ões).`,
        quando_utilizar: `Sempre que precisar trabalhar com ${nome.toLowerCase()}.`,
        campos, botoes, passos,
        erros_comuns: [
          'Confirmar uma operação sem conferir os dados digitados.',
          'Usar ações de exclusão/cancelamento sem certeza — elas podem ser irreversíveis.',
        ],
      }],
    };
  });

  const base_conhecimento = modulos.flatMap((m) => [
    {
      titulo: `Como usar o módulo ${m.nome}`, categoria: m.nome,
      tags: [slugify(m.nome), 'tutorial'],
      conteudo: m.telas[0].passos.join(' '),
    },
    ...m.telas[0].botoes.map((b) => ({
      titulo: `Botão “${b.nome}” em ${m.nome}`, categoria: m.nome,
      tags: [slugify(m.nome), slugify(b.nome)],
      conteudo: b.descricao,
    })),
  ]);

  const faq = modulos.flatMap((m) => [
    { pergunta: `Como acesso o módulo ${m.nome}?`, resposta: `Pelo menu do sistema, clique em “${m.nome}”. ${m.descricao}` },
    ...(m.telas[0].campos.length
      ? [{ pergunta: `Quais campos preencho em ${m.nome}?`, resposta: `Os campos da tela são: ${m.telas[0].campos.map((c) => c.nome).join(', ')}. Preencha com atenção e confira antes de salvar.` }]
      : []),
    { pergunta: `O que faço se algo der errado em ${m.nome}?`, resposta: `Anote a mensagem exibida na tela e fale com o suporte. Erros comuns: ${m.telas[0].erros_comuns.join(' ')}` },
  ]);

  const fluxos = modulos.map((m) => ({
    nome: `Usando ${m.nome}`,
    etapas: m.telas[0].passos.map((p, i) => ({ ordem: i + 1, titulo: `Passo ${i + 1}`, descricao: p })),
  }));

  const gatilhos = modulos.flatMap((m) => [
    { frase: `como usar ${m.nome.toLowerCase()}`, intencao: `usar_${m.id}`, resposta: m.telas[0].passos.join(' ') },
    { frase: `onde fica ${m.nome.toLowerCase()}`, intencao: `acessar_${m.id}`, resposta: `No menu do sistema, clique em “${m.nome}”.` },
    { frase: `ajuda com ${m.nome.toLowerCase()}`, intencao: `ajuda_${m.id}`, resposta: m.descricao },
  ]);

  return {
    sistema,
    versao: '1.0',
    geradoPor: 'Varredura automática do portal (DOM real do sistema-alvo)',
    urlOrigem: url,
    assistente: normalizeAssistantIdentity(assistente, sistema),
    modulos, base_conhecimento, faq, fluxos, gatilhos,
    texto_manual: modulos.map((m) => `## ${m.nome}\n${m.descricao}\n${m.telas[0].passos.join('\n')}`).join('\n\n'),
    tutoriais: [],
  };
}

/* Plano de vídeo por módulo, a partir dos passos reais da base gerada. */
export function buildModulePlans({ url, guide, domInicial = null }) {
  return guide.modulos.map((m) => ({
    modulo: m.nome,
    titulo: `Tutorial — ${m.nome}`,
    objetivo: `aprender a usar o módulo ${m.nome}`,
    actions: buildPlan({
      url,
      titulo: `Tutorial — ${m.nome}`,
      objetivo: `usar o módulo ${m.nome}`,
      passos: [
        `No menu do sistema, clique em '${m.nome}'.`,
        ...m.telas[0].passos.slice(1),
      ],
      dom: domInicial,
    }),
  }));
}

/* --------------------------------------------------------------------------
   3. MANUAL (HTML imprimível + PDF via Chromium)
   -------------------------------------------------------------------------- */
export function buildManualHtml(guide, videos = []) {
  const data = new Date().toLocaleDateString('pt-BR');
  const toc = guide.modulos.map((m, i) => `<li><a href="#mod-${i}">${esc(m.nome)}</a></li>`).join('');
  const mods = guide.modulos.map((m, i) => `
    <section id="mod-${i}" class="modulo">
      <h2>${i + 1}. ${esc(m.nome)}</h2>
      <p>${esc(m.descricao)}</p><p><strong>Objetivo:</strong> ${esc(m.objetivo)}</p>
      ${m.telas[0].campos.length ? `<h3>Campos da tela</h3><ul>${m.telas[0].campos.map((c) => `<li><strong>${esc(c.nome)}</strong> (${esc(c.tipo)}) — ${esc(c.descricao)}</li>`).join('')}</ul>` : ''}
      ${m.telas[0].botoes.length ? `<h3>Botões e ações</h3><ul>${m.telas[0].botoes.map((b) => `<li><strong>${esc(b.nome)}</strong> — ${esc(b.descricao)}</li>`).join('')}</ul>` : ''}
      <h3>Passo a passo</h3><ol>${m.telas[0].passos.map((p) => `<li>${esc(p)}</li>`).join('')}</ol>
      <h3>Erros comuns</h3><ul>${m.telas[0].erros_comuns.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>
    </section>`).join('');
  const fluxos = guide.fluxos.map((f) => `
    <section class="fluxo"><h3>${esc(f.nome)}</h3>
    <ol>${f.etapas.map((e) => `<li>${esc(e.descricao)}</li>`).join('')}</ol></section>`).join('');
  const faqs = guide.faq.map((f) => `<p><strong>${esc(f.pergunta)}</strong><br/>${esc(f.resposta)}</p>`).join('');
  const vids = videos.length
    ? `<h2>Vídeos tutoriais deste pacote</h2><ul>${videos.map((v) => `<li>${esc(v.titulo)}${v.duracaoSegundos ? ` (${v.duracaoSegundos}s)` : ''} — arquivo ${esc(v.arquivo)}</li>`).join('')}</ul>`
    : '';
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"/>
<title>Manual do Usuário — ${esc(guide.sistema)}</title>
<style>
  body{font-family:Arial,Helvetica,sans-serif;color:#15263F;margin:0;line-height:1.55}
  .capa{background:linear-gradient(135deg,#060C18,#101D33 55%,#2563EB);color:#F1F5F9;padding:90px 60px;page-break-after:always}
  .capa .marca{font-size:54px;font-weight:800;letter-spacing:-1px;margin:0}
  .capa .slogan{color:#38BDF8;font-size:19px;margin:4px 0 46px}
  .capa .play{display:inline-block;background:#2563EB;color:#F1F5F9;border-radius:10px;padding:6px 14px;font-weight:700;margin-bottom:22px}
  .capa h1{font-size:42px;margin:0 0 12px}.capa p{font-size:18px;opacity:.92}
  .assistente{display:flex;align-items:center;gap:18px;margin-top:34px;background:rgba(255,255,255,.08);border:1px solid rgba(56,189,248,.45);border-radius:16px;padding:16px 20px;max-width:560px}
  .assistente img{width:84px;height:84px;border-radius:50%;object-fit:cover;border:3px solid #38BDF8}
  .assistente strong{font-size:24px;display:block}.assistente span{color:#CBD5E1;font-size:15px}
  main{padding:40px 60px} h2{color:#101D33;border-bottom:3px solid #38BDF8;padding-bottom:6px}
  h3{color:#2563EB} .modulo{page-break-inside:avoid;margin-bottom:34px}
  a{color:#101D33;text-decoration:none} li{margin:5px 0}
  footer{padding:20px 60px;color:#777;font-size:12px;border-top:1px solid #ddd}
</style></head><body>
<div class="capa"><p class="marca">Guia</p><p class="slogan">Crie e leia tutoriais passo a passo</p><span class="play">▶ Manual do Usuário</span><h1>Manual do Usuário</h1><p>${esc(guide.sistema)}</p>
<p>Guia completo de módulos, passo a passo, fluxos e perguntas frequentes.</p>
<p>Gerado em ${data} a partir da varredura automática do sistema.</p>
<div class="assistente">${guide.assistente?.avatar?.fotoDataUri ? `<img src="${guide.assistente.avatar.fotoDataUri}" alt="${esc(guide.assistente.nome)}"/>` : ''}<div><strong>${esc(guide.assistente?.nome || 'Assistente')}</strong><span>${esc(guide.assistente?.saudacao || 'Seu guia neste sistema.')} Pergunte a ele no chat incorporado ao sistema.</span></div></div></div>
<main>
<h2>Sumário</h2><ol>${toc}</ol>
${vids}
${mods}
<h2>Fluxos de trabalho</h2>${fluxos}
<h2>Perguntas frequentes</h2>${faqs}
<h2>Boas práticas</h2><ul>
<li>Confira os dados antes de salvar ou confirmar qualquer operação.</li>
<li>Ações de excluir, cancelar e pagar podem ser irreversíveis — use com certeza.</li>
<li>Em caso de erro, anote a mensagem exibida e fale com o suporte.</li>
<li>Mantenha sua senha em sigilo e saia do sistema ao terminar.</li></ul>
</main><footer>Manual gerado automaticamente pelo Guia — crie e leia tutoriais passo a passo — revise o conteúdo antes de entregar aos clientes.</footer>
</body></html>`;
}

export async function htmlToPdf(html, pdfPath) {
  const browser = await launchBrowser({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    await page.pdf({ path: pdfPath, format: 'A4', printBackground: true, margin: { top: '14mm', bottom: '14mm' } });
  } finally {
    await browser.close().catch(() => {});
  }
}

/* --------------------------------------------------------------------------
   4. EXECUÇÃO DO PIPELINE (vídeos + JSON + PDF + pacote)
   session: objeto compartilhado com o servidor (status/log/checklist/arquivos)
   -------------------------------------------------------------------------- */
function zipDir(dir, zipPath) {
  return new Promise((resolve) => {
    const proc = spawn('zip', ['-r', '-q', zipPath, '.'], { cwd: dir, stdio: 'ignore' });
    proc.on('error', () => resolve(false));
    proc.on('close', (code) => resolve(code === 0));
  });
}

export async function runPipeline(session) {
  const log = (msg) => session.log.push(`[${new Date().toLocaleTimeString('pt-BR')}] ${msg}`);
  const dir = path.join(OUTPUT_DIR, session.id);
  await mkdir(dir, { recursive: true });
  try {
    session.status = 'executando';
    const { plans } = session;
    const guide = applyAssistantIdentity(session.guide, session.assistente);
    session.guide = guide;

    // JSON do assistente
    const guidePath = path.join(dir, 'assistant_guide.json');
    await writeFile(guidePath, JSON.stringify(guide, null, 2), 'utf8');
    session.arquivos.guiaJson = guidePath;
    session.fileNames.guiaJson = 'assistant_guide.json';
    session.checklist.assistenteJson = true;
    log(`Assistente JSON gerado: ${guide.modulos.length} módulos, ${guide.faq.length} FAQs, ${guide.fluxos.length} fluxos.`);

    // Vídeos são a ÚLTIMA etapa: primeiro base + assistente + manuais,
    // depois a gravação em partes (um vídeo por módulo/fluxo), com roteiro
    // e legendas derivados da base já construída.
    const videosMeta = [];
    const selecionados = plans.slice(0, session.maxVideos);

    // Manual HTML + PDF
    const html = buildManualHtml(guide, selecionados.map((pl) => ({ titulo: pl.titulo, arquivo: `video-${slugify(pl.modulo)}/tutorial-${slugify(pl.modulo)}.webm`, duracaoSegundos: 0 })));
    const htmlPath = path.join(dir, 'manual.html');
    await writeFile(htmlPath, html, 'utf8');
    session.arquivos.manualHtml = htmlPath;
    session.fileNames.manualHtml = 'manual.html';
    const pdfPath = path.join(dir, 'manual.pdf');
    await htmlToPdf(html, pdfPath);
    session.arquivos.manualPdf = pdfPath;
    session.fileNames.manualPdf = 'manual.pdf';
    session.checklist.manualPdf = true;
    log('Manual em PDF gerado (capa, sumário, módulos, fluxos, FAQs e boas práticas).');

    // ÚLTIMA ETAPA: vídeos em partes, um por módulo/fluxo (planos revisados)
    for (let i = 0; i < selecionados.length; i++) {
      if (session.stopRequested) { log('Parada solicitada pelo usuário.'); break; }
      const plan = selecionados[i];
      const slug = slugify(plan.modulo);
      log(`Gravando vídeo ${i + 1}/${selecionados.length}: ${plan.titulo}`);
      const sub = {
        id: `${session.id}-${slug}`,
        status: 'na-fila', titulo: plan.titulo, url: session.url,
        actions: plan.actions, headed: session.headed,
        loginWaitSeconds: i === 0 ? session.loginWaitSeconds : 0,
        log: [], tempos: [], arquivos: {}, tamanhos: {},
        stopRequested: false, erro: null, duracaoSegundos: 0,
        outputDir: path.join(dir, `video-${slug}`), fileBase: `tutorial-${slug}`,
        assistente: guide.assistente,
      };
      // Espelha o log do vídeo no log do pipeline
      const origPush = sub.log.push.bind(sub.log);
      sub.log.push = (...items) => { items.forEach((m) => session.log.push(m)); return origPush(...items); };
      if (session.adapter?.executarPlano) await session.adapter.executarPlano(sub);
      else await runSession(sub);
      if (sub.status === 'erro') {
        log(`⚠️ Vídeo de ${plan.modulo} falhou: ${sub.erro}`);
        continue;
      }
      const key = `video_${slug}`;
      session.arquivos[key] = sub.arquivos.video;
      session.fileNames[key] = sub.arquivos.video?.endsWith('.mp4') ? `tutorial-${slug}.mp4` : `tutorial-${slug}.webm`;
      if (sub.arquivos.mp4) {
        session.arquivos[`${key}_mp4`] = sub.arquivos.mp4;
        session.fileNames[`${key}_mp4`] = `tutorial-${slug}.mp4`;
      }
      session.arquivos[`legenda_${slug}_srt`] = sub.arquivos.srt;
      session.fileNames[`legenda_${slug}_srt`] = `tutorial-${slug}.srt`;
      session.arquivos[`legenda_${slug}_vtt`] = sub.arquivos.vtt;
      session.fileNames[`legenda_${slug}_vtt`] = `tutorial-${slug}.vtt`;
      if (sub.arquivos.narracao) {
        session.arquivos[`narracao_${slug}`] = sub.arquivos.narracao;
        session.fileNames[`narracao_${slug}`] = `tutorial-${slug}-narracao.mp3`;
      }
      if (sub.arquivos.roteiro) {
        session.arquivos[`roteiro_${slug}`] = sub.arquivos.roteiro;
        session.fileNames[`roteiro_${slug}`] = `tutorial-${slug}-roteiro-narracao.txt`;
      }
      videosMeta.push({
        modulo: plan.modulo, titulo: plan.titulo,
        arquivo: `video-${slug}/tutorial-${slug}.webm`,
        legendaSrt: `video-${slug}/tutorial-${slug}.srt`,
        legendaVtt: `video-${slug}/tutorial-${slug}.vtt`,
        roteiroNarracao: `video-${slug}/tutorial-${slug}-roteiro-narracao.txt`,
        narracaoMp3: sub.arquivos.narracao ? `video-${slug}/tutorial-${slug}-narracao.mp3` : null,
        narracaoProvedor: sub.narracao?.provedor || null,
        duracaoSegundos: sub.duracaoSegundos, tempos: sub.tempos,
      });
      session.checklist.videos.push({ modulo: plan.modulo, titulo: plan.titulo, duracaoSegundos: sub.duracaoSegundos });
      session.checklist.legendas = true;
    }

    // Relatório "o que mudou desde a última varredura"
    try {
      const anterior = await previousGuide(guide.sistema, session.url);
      const diff = diffGuides(anterior?.guide, guide);
      const relatorio = diffReportMarkdown(guide.sistema, diff, anterior?.entry?.geradoEm);
      const relPath = path.join(dir, 'relatorio-mudancas.md');
      await writeFile(relPath, relatorio, 'utf8');
      session.arquivos.relatorioMudancas = relPath;
      session.fileNames.relatorioMudancas = 'relatorio-mudancas.md';
      session.mudancas = anterior ? diff : null;
      session.checklist.relatorioMudancas = true;
      log(anterior
        ? (diff.semMudancas
          ? 'Relatório de mudanças: nenhuma mudança desde a última varredura.'
          : `Relatório de mudanças gerado — vídeos para regravar: ${diff.videosParaRegravar.join(', ') || 'nenhum'}.`)
        : 'Relatório de mudanças gerado (primeira varredura registrada deste sistema).');
    } catch (e) {
      log(`⚠️ Relatório de mudanças não gerado: ${e.message}`);
    }

    // Página publicada do cliente (abre com duplo clique / hospedável)
    try {
      const paginaDir = path.join(dir, 'pagina-cliente');
      await mkdir(paginaDir, { recursive: true });
      const paginaPath = path.join(paginaDir, 'index.html');
      await writeFile(paginaPath, buildClientPageHtml(guide, videosMeta), 'utf8');
      session.arquivos.paginaCliente = paginaPath;
      session.fileNames.paginaCliente = 'pagina-cliente-index.html';
      session.checklist.paginaCliente = true;
      log('Página do cliente gerada em pagina-cliente/index.html (vídeos + manual + chat do assistente).');
    } catch (e) {
      log(`⚠️ Página do cliente não gerada: ${e.message}`);
    }

    // Manifesto + pacote zip
    const manifesto = {
      sistema: guide.sistema, urlOrigem: session.url,
      assistente: { nome: guide.assistente.nome, genero: guide.assistente.genero, avatar: guide.assistente.avatar.arquivo },
      geradoEm: new Date().toISOString(),
      conteudo: {
        assistenteJson: 'assistant_guide.json',
        manualPdf: 'manual.pdf', manualHtml: 'manual.html', paginaCliente: 'pagina-cliente/index.html',
        videos: videosMeta,
      },
      observacao: 'Pacote gerado automaticamente. Revise vídeos e manual antes de entregar aos clientes.',
    };
    const manifestoPath = path.join(dir, 'manifesto.json');
    await writeFile(manifestoPath, JSON.stringify(manifesto, null, 2), 'utf8');
    session.arquivos.manifesto = manifestoPath;
    session.fileNames.manifesto = 'manifesto.json';

    const zipPath = path.join(OUTPUT_DIR, `${session.id}-pacote.zip`);
    if (await zipDir(dir, zipPath)) {
      session.arquivos.pacote = zipPath;
      session.fileNames.pacote = `pacote-tutoriais-${slugify(guide.sistema)}.zip`;
      session.checklist.pacote = true;
      log('Pacote .zip criado com JSON + PDF + vídeos + legendas .srt/.vtt + roteiros de narração + manifesto.');
    } else {
      log('Comando zip não disponível — baixe os itens individualmente pela tela de resultado.');
    }

    for (const [k, p] of Object.entries(session.arquivos)) {
      const st = await stat(p).catch(() => null);
      if (st) session.tamanhos[k] = st.size;
    }
    session.videos = videosMeta;
    // Histórico de versões por sistema (listar/baixar execuções anteriores)
    try {
      await registerRun({
        id: session.id, sistema: guide.sistema, url: session.url,
        plataforma: session.plataforma || 'web',
        assistente: guide.assistente?.nome || '',
        geradoEm: new Date().toISOString(),
        videos: videosMeta.map((v) => ({ modulo: v.modulo, titulo: v.titulo, duracaoSegundos: v.duracaoSegundos })),
        arquivos: { ...session.arquivos },
        fileNames: { ...session.fileNames },
      });
      log('Versão registrada no histórico do sistema.');
    } catch (e) {
      log(`⚠️ Não registrei no histórico: ${e.message}`);
    }
    session.status = session.stopRequested ? 'interrompido' : 'concluido';
    log(`Pipeline ${session.status}.`);
  } catch (e) {
    session.status = 'erro';
    session.erro = e.message;
    log(`Erro no pipeline: ${e.message}`);
  }
}
