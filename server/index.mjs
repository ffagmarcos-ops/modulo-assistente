/* ==========================================================================
   BACKEND LOCAL DO GRAVADOR AUTOMÁTICO DE TUTORIAIS
   --------------------------------------------------------------------------
   Servidor HTTP simples (só módulos nativos do Node) que o portal chama
   para: gerar o plano de ações, executar a automação com Playwright,
   acompanhar o log e baixar vídeo/legendas.
   Rode com:  npm run server        (porta 4317, só localhost)
   ========================================================================== */
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPlan, inspectPage, launchBrowser, runSession } from './agent.mjs';
import { buildGuide, buildModulePlans, runPipeline } from './pipeline.mjs';
import { listPlatforms, getAdapter } from './adapters/index.mjs';
import { ttsStatus } from './tts.mjs';
import { aiStatus, enrichGuideWithAi } from './ai.mjs';
import { androidDevices } from './adapters/android.mjs';
import { loadHistory } from './history.mjs';
import {
  initDb, getDbStatus, authenticate, changePassword, listUsers, createUser,
  saveAssistant, saveTutorialMeta, saveUnanswered,
  createSession, getSession, destroySession,
} from './db.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.TUTORIAL_SERVER_PORT || 4317);
const sessions = new Map();

const sendJson = (res, status, obj) => {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(body);
};

const readBody = (req) =>
  new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 15_000_000) req.destroy(); });
    req.on('end', () => {
      try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); }
    });
    req.on('error', reject);
  });

const publicSession = (s) => ({
  id: s.id,
  status: s.status,
  titulo: s.titulo,
  url: s.url,
  log: s.log,
  tempos: s.tempos,
  duracaoSegundos: s.duracaoSegundos || 0,
  erro: s.erro || null,
  arquivos: Object.keys(s.arquivos),
  fileNames: s.fileNames || {},
  tamanhos: s.tamanhos,
  checklist: s.checklist || null,
  videos: s.videos || [],
  mudancas: s.mudancas || null,
});

const FILE_TYPES = {
  video: ['tutorial.webm', 'video/webm'],
  mp4: ['tutorial.mp4', 'video/mp4'],
  srt: ['tutorial.srt', 'text/plain; charset=utf-8'],
  vtt: ['tutorial.vtt', 'text/vtt; charset=utf-8'],
  roteiro: ['tutorial-roteiro-narracao.txt', 'text/plain; charset=utf-8'],
};

/* Usuário logado a partir do header Authorization: Bearer <token>. */
const authUser = (req) => {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? getSession(h.slice(7)) : null;
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const parts = url.pathname.split('/').filter(Boolean);
  try {
    if (req.method === 'OPTIONS') return sendJson(res, 204, {});

    if (req.method === 'GET' && url.pathname === '/health') {
      let playwrightOk = true;
      try { await import('playwright'); } catch { playwrightOk = false; }
      return sendJson(res, 200, {
        ok: true, servico: 'gravador-automatico', playwright: playwrightOk,
        banco: getDbStatus(), voz: ttsStatus(), ia: aiStatus(), android: await androidDevices().then(d=>({adbOk:d.ok,dispositivos:d.dispositivos})).catch(()=>({adbOk:false,dispositivos:[]})),
      });
    }

    /* ---------------- Autenticação / usuários ----------------
       Login padrão: admin / admin (troque após entrar). Com MariaDB
       conectado, usuários vivem no banco; senão, em arquivo local. */
    if (req.method === 'POST' && url.pathname === '/api/auth/login') {
      const body = await readBody(req);
      const user = await authenticate(body.login, body.senha);
      if (!user) return sendJson(res, 401, { erro: 'Login ou senha incorretos.' });
      const token = createSession(user);
      return sendJson(res, 200, { token, usuario: user, banco: getDbStatus() });
    }
    if (req.method === 'GET' && url.pathname === '/api/auth/me') {
      const user = authUser(req);
      if (!user) return sendJson(res, 401, { erro: 'Sessão expirada. Faça login de novo.' });
      return sendJson(res, 200, { usuario: user, banco: getDbStatus() });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/logout') {
      const h = req.headers.authorization || '';
      if (h.startsWith('Bearer ')) destroySession(h.slice(7));
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/change-password') {
      const user = authUser(req);
      if (!user) return sendJson(res, 401, { erro: 'Sessão expirada. Faça login de novo.' });
      const body = await readBody(req);
      const r = await changePassword(user.login, body.senhaAtual, body.novaSenha);
      if (!r.ok) return sendJson(res, 400, { erro: r.erro });
      return sendJson(res, 200, { ok: true });
    }
    if (url.pathname === '/api/usuarios' && (req.method === 'GET' || req.method === 'POST')) {
      const user = authUser(req);
      if (!user) return sendJson(res, 401, { erro: 'Sessão expirada. Faça login de novo.' });
      if (user.papel !== 'admin') return sendJson(res, 403, { erro: 'Só administradores gerenciam usuários.' });
      if (req.method === 'GET') return sendJson(res, 200, { usuarios: await listUsers(), banco: getDbStatus() });
      const body = await readBody(req);
      const r = await createUser(body);
      if (!r.ok) return sendJson(res, 400, { erro: r.erro });
      return sendJson(res, 201, { usuario: r.usuario });
    }

    /* Persistência principal no MariaDB (em modo local, responde
       salvo:false e o portal continua guardando no navegador). */
    if (req.method === 'POST' && url.pathname === '/api/assistentes') {
      const body = await readBody(req);
      const r = await saveAssistant({
        sistema: body.sistema, urlOrigem: body.urlOrigem,
        nomeAssistente: body.nomeAssistente, baseJson: body.baseJson,
        criadoPor: authUser(req)?.login || '',
      });
      return sendJson(res, 200, r);
    }
    if (req.method === 'POST' && url.pathname === '/api/tutoriais') {
      const body = await readBody(req);
      const r = await saveTutorialMeta({ ...body, criadoPor: authUser(req)?.login || '' });
      return sendJson(res, 200, r);
    }
    if (req.method === 'POST' && url.pathname === '/api/perguntas-sem-resposta') {
      const body = await readBody(req);
      const r = await saveUnanswered(body);
      return sendJson(res, 200, r);
    }

    /* Histórico de versões de tutoriais por sistema */
    if (req.method === 'GET' && url.pathname === '/api/historico') {
      const hist = await loadHistory();
      return sendJson(res, 200, {
        historico: hist.map((h) => ({
          id: h.id, sistema: h.sistema, url: h.url, plataforma: h.plataforma,
          assistente: h.assistente, geradoEm: h.geradoEm, videos: h.videos,
          arquivos: Object.keys(h.arquivos || {}), fileNames: h.fileNames || {},
        })),
      });
    }
    if (req.method === 'GET' && parts[0] === 'api' && parts[1] === 'historico' && parts[2] && parts[3] === 'files' && parts[4]) {
      const hist = await loadHistory();
      const entry = hist.find((h) => h.id === parts[2]);
      const filePath = entry?.arquivos?.[parts[4]];
      if (!filePath) return sendJson(res, 404, { erro: 'Arquivo não encontrado no histórico.' });
      const ext = path.extname(filePath).slice(1);
      const typeByExt = { webm: 'video/webm', mp4: 'video/mp4', pdf: 'application/pdf', zip: 'application/zip', json: 'application/json; charset=utf-8', html: 'text/html; charset=utf-8', srt: 'text/plain; charset=utf-8', vtt: 'text/vtt; charset=utf-8', txt: 'text/plain; charset=utf-8', md: 'text/markdown; charset=utf-8', mp3: 'audio/mpeg' };
      const data = await readFile(filePath).catch(() => null);
      if (!data) return sendJson(res, 404, { erro: 'Arquivo da versão anterior não está mais no disco.' });
      res.writeHead(200, {
        'Content-Type': typeByExt[ext] || 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${entry.fileNames?.[parts[4]] || path.basename(filePath)}"`,
        'Access-Control-Allow-Origin': '*',
      });
      return res.end(data);
    }

    if (req.method === 'GET' && url.pathname === '/api/platforms') {
      return sendJson(res, 200, { plataformas: listPlatforms() });
    }

    if (req.method === 'GET' && url.pathname === '/demo') {
      const html = await readFile(path.join(__dirname, 'demo.html'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(html);
    }

    /* Gera o plano de ações (revisável). Se possível, lê o DOM real da
       página inicial para casar os passos com elementos existentes. */
    if (req.method === 'POST' && url.pathname === '/api/plan') {
      const body = await readBody(req);
      if (!body.url) return sendJson(res, 400, { erro: 'Informe a URL do sistema-alvo.' });
      let dom = null;
      let domErro = null;
      try {
        const browser = await launchBrowser({ headless: true });
        const page = await browser.newPage();
        await page.goto(body.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(800);
        dom = await inspectPage(page);
        await browser.close();
      } catch (e) {
        domErro = `Não consegui ler a página agora (${e.message.split('\n')[0]}). O plano foi gerado só pelas regras — revise os passos.`;
      }
      const actions = buildPlan({
        url: body.url,
        titulo: body.titulo || '',
        objetivo: body.objetivo || '',
        passos: Array.isArray(body.passos) ? body.passos : [],
        dom,
      });
      return sendJson(res, 200, { actions, dom, aviso: domErro });
    }

    /* PIPELINE COMPLETO — etapa 1: varre o sistema, gera a base JSON e os
       planos de vídeo por módulo para REVISÃO na UI (nada é executado). */
    if (req.method === 'POST' && url.pathname === '/api/pipeline/analyze') {
      const body = await readBody(req);
      if (!body.url) return sendJson(res, 400, { erro: 'Informe a URL do sistema-alvo.' });
      const adapter = getAdapter(body.plataforma || 'web');
      if (!adapter) return sendJson(res, 400, { erro: 'Plataforma desconhecida.' });
      if (!adapter.disponivel) {
        return sendJson(res, 501, {
          erro: `O adaptador ${adapter.nome} ainda não está disponível nesta versão (próxima etapa). ${adapter.requisitos} Por enquanto, use a plataforma Web.`,
        });
      }
      const logs = [];
      const telas = await adapter.explorar({
        url: body.url,
        headed: body.headed === true,
        loginWaitSeconds: Math.min(300, Math.max(0, Number(body.loginWaitSeconds) || 0)),
        maxTelas: Math.min(20, Math.max(1, Number(body.maxTelas) || 12)),
        log: (m) => logs.push(m),
      });
      if (!telas.length) return sendJson(res, 422, { erro: 'Nenhuma tela foi encontrada na varredura. Confira a URL e se o sistema abre sem login.', logs });
      const guide = await enrichGuideWithAi(buildGuide({ sistemaNome: body.titulo || '', url: body.url, telas, assistente: body.assistente }), (m) => logs.push(m));
      const plans = buildModulePlans({ url: body.url, guide, domInicial: telas[0] });
      return sendJson(res, 200, {
        guide, plans, logs,
        telas: telas.map((t) => ({ rotulo: t.rotulo, url: t.url, botoes: t.buttons.length, campos: t.fields.length })),
      });
    }

    /* PIPELINE COMPLETO — etapa 2: executa os planos revisados e gera
       vídeos + JSON + manual PDF + pacote. */
    if (req.method === 'POST' && url.pathname === '/api/pipeline/run') {
      const body = await readBody(req);
      if (!body.url || !body.guide || !Array.isArray(body.plans) || !body.plans.length) {
        return sendJson(res, 400, { erro: 'Informe URL, a base gerada e os planos revisados.' });
      }
      const adapterRun = getAdapter(body.plataforma || 'web');
      if (!adapterRun || !adapterRun.disponivel) {
        return sendJson(res, 501, { erro: 'Plataforma ainda não disponível nesta versão. Use a plataforma Web.' });
      }
      const session = {
        id: `pipe-${Date.now().toString(36)}`,
        plataforma: adapterRun.id, adapter: adapterRun,
        status: 'na-fila', titulo: body.titulo || `Pacote ${body.guide.sistema || ''}`,
        url: body.url, guide: body.guide, plans: body.plans, assistente: body.assistente,
        headed: body.headed !== false,
        loginWaitSeconds: Math.min(300, Math.max(0, Number(body.loginWaitSeconds) || 0)),
        maxVideos: Math.min(20, Math.max(1, Number(body.maxVideos) || 3)),
        log: [], tempos: [], arquivos: {}, fileNames: {}, tamanhos: {},
        checklist: { assistenteJson: false, videos: [], manualPdf: false, legendas: false, pacote: false, paginaCliente: false, relatorioMudancas: false },
        videos: [], stopRequested: false, erro: null, duracaoSegundos: 0,
      };
      sessions.set(session.id, session);
      runPipeline(session).then(async () => {
        // Persistência no MariaDB (se conectado): assistente + tutoriais.
        try {
          const salvo = await saveAssistant({
            sistema: session.guide.sistema, urlOrigem: session.url,
            nomeAssistente: session.guide.assistente?.nome || '',
            baseJson: session.guide, criadoPor: '',
          });
          for (const v of session.videos || []) {
            await saveTutorialMeta({
              assistenteId: salvo.id || null, titulo: v.titulo, modulo: v.modulo,
              tipo: 'automatico', duracaoSegundos: v.duracaoSegundos,
              arquivoVideo: v.arquivo, arquivoSrt: v.legendaSrt || '',
              arquivoVtt: v.legendaVtt || '', tempos: v.tempos,
            });
          }
          if (salvo.salvo) session.log.push('[banco] Assistente e tutoriais salvos no MariaDB.');
        } catch (e) {
          session.log.push(`[banco] Não consegui salvar no MariaDB: ${e.message}`);
        }
      });
      return sendJson(res, 201, publicSession(session));
    }

    /* Inicia a execução/gravação. O plano precisa vir revisado da UI. */
    if (req.method === 'POST' && url.pathname === '/api/sessions') {
      const body = await readBody(req);
      if (!body.url || !Array.isArray(body.actions) || !body.actions.length) {
        return sendJson(res, 400, { erro: 'Informe URL e o plano de ações revisado.' });
      }
      const session = {
        id: `tut-${Date.now().toString(36)}`,
        status: 'na-fila',
        titulo: body.titulo || 'Tutorial automático',
        url: body.url,
        objetivo: body.objetivo || '',
        assistente: body.assistente,
        actions: body.actions,
        headed: body.headed !== false, // padrão: janela visível (login manual)
        loginWaitSeconds: Math.min(300, Math.max(0, Number(body.loginWaitSeconds) || 0)),
        log: [],
        tempos: [],
        arquivos: {}, fileNames: {},
        tamanhos: {},
        stopRequested: false,
        erro: null,
        duracaoSegundos: 0,
      };
      sessions.set(session.id, session);
      runSession(session).then(async () => {
        try {
          await saveTutorialMeta({
            titulo: session.titulo, tipo: 'automatico',
            duracaoSegundos: session.duracaoSegundos,
            arquivoVideo: session.arquivos.video || '',
            arquivoSrt: session.arquivos.srt || '',
            arquivoVtt: session.arquivos.vtt || '',
            tempos: session.tempos,
          });
        } catch { /* modo local: sem banco, segue o jogo */ }
      }); // assíncrono; progresso via GET
      return sendJson(res, 201, publicSession(session));
    }

    if (parts[0] === 'api' && parts[1] === 'sessions' && parts[2]) {
      const session = sessions.get(parts[2]);
      if (!session) return sendJson(res, 404, { erro: 'Sessão não encontrada.' });

      if (req.method === 'GET' && parts.length === 3) {
        return sendJson(res, 200, publicSession(session));
      }
      if (req.method === 'POST' && parts[3] === 'stop') {
        session.stopRequested = true;
        return sendJson(res, 200, publicSession(session));
      }
      if (req.method === 'GET' && parts[3] === 'files' && parts[4]) {
        const filePath = session.arquivos[parts[4]];
        if (!filePath) return sendJson(res, 404, { erro: 'Arquivo ainda não gerado.' });
        const ext = path.extname(filePath).slice(1);
        const typeByExt = { webm: 'video/webm', mp4: 'video/mp4', pdf: 'application/pdf', zip: 'application/zip', json: 'application/json; charset=utf-8', html: 'text/html; charset=utf-8', srt: 'text/plain; charset=utf-8', vtt: 'text/vtt; charset=utf-8', txt: 'text/plain; charset=utf-8', mp3: 'audio/mpeg', wav: 'audio/wav' };
        const filename = (session.fileNames && session.fileNames[parts[4]]) || (FILE_TYPES[parts[4]] || [path.basename(filePath)])[0];
        const type = typeByExt[ext] || 'application/octet-stream';
        const data = await readFile(filePath);
        res.writeHead(200, {
          'Content-Type': type,
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Access-Control-Allow-Origin': '*',
        });
        return res.end(data);
      }
    }

    return sendJson(res, 404, { erro: 'Rota não encontrada.' });
  } catch (e) {
    return sendJson(res, 500, { erro: e.message });
  }
});

initDb().finally(() => {
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Gravador Automático de Tutoriais rodando em http://localhost:${PORT}`);
    console.log(`Página de demonstração: http://localhost:${PORT}/demo`);
    console.log(`Banco: ${getDbStatus().detalhe}`);
  });
});
