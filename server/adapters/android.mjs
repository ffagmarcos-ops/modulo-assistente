/* Adaptador Android (app) — ADB + UIAutomator + screenrecord.
   Aparelho/emulador com depuração USB autorizada:
   - explorar(): abre o app (pacote no campo URL ou ANDROID_PACKAGE), lê a
     hierarquia UIAutomator, toca nos itens seguros e captura cada tela.
   - executarPlano(session): grava com screenrecord, toca pelo texto,
     queima legenda (ffmpeg), gera .srt/.vtt/roteiro + narração.
   Sem aparelho: erro limpo e explicado. adb via PATH, ADB_PATH ou ANDROID_HOME. */
import { existsSync } from 'node:fs';
import { mkdir, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { run, narrateTimeline, muxNarrationIntoMp4 } from '../tts.mjs';
import { buildSrt, buildVtt, buildNarrationTxt, isDestructive, OUTPUT_DIR } from '../agent.mjs';
import { normalizeAssistantIdentity } from '../assistantIdentity.mjs';

export function findAdb() {
  const exe = process.platform === 'win32' ? 'adb.exe' : 'adb';
  const candidatos = [
    process.env.ADB_PATH,
    process.env.ANDROID_HOME && path.join(process.env.ANDROID_HOME, 'platform-tools', exe),
    process.env.ANDROID_SDK_ROOT && path.join(process.env.ANDROID_SDK_ROOT, 'platform-tools', exe),
    path.join(process.env.HOME || '', 'Android', 'Sdk', 'platform-tools', exe),
    path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
  ].filter(Boolean);
  for (const c of candidatos) if (existsSync(c)) return c;
  return 'adb';
}

export async function androidDevices() {
  const adb = findAdb();
  const r = await run(adb, ['devices'], { timeoutMs: 20000 });
  if (!r.ok) return { adb, ok: false, dispositivos: [], erro: 'adb não encontrado. Instale o Android SDK platform-tools ou defina ADB_PATH no .env.' };
  const dispositivos = r.out.split('\n').slice(1)
    .map((l) => l.trim().split(/\s+/))
    .filter(([id, estado]) => id && estado === 'device')
    .map(([id]) => id);
  return { adb, ok: true, dispositivos };
}

async function requireDevice(log = () => {}) {
  const { adb, ok, dispositivos, erro } = await androidDevices();
  if (!ok) throw new Error(erro);
  if (!dispositivos.length) {
    throw new Error('Nenhum aparelho/emulador Android conectado. Conecte o celular por USB com a depuração USB ativada (Configurações > Opções do desenvolvedor) e autorize o computador, ou inicie um emulador — depois tente de novo.');
  }
  log(`Aparelho Android detectado: ${dispositivos[0]}`);
  return { adb, serial: dispositivos[0] };
}

const adbShell = (adb, serial, args, opts) => run(adb, ['-s', serial, 'shell', ...args], opts);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

export async function dumpHierarchy(adb, serial) {
  await adbShell(adb, serial, ['uiautomator', 'dump', '/sdcard/guia-window.xml'], { timeoutMs: 30000 });
  const r = await run(adb, ['-s', serial, 'exec-out', 'cat', '/sdcard/guia-window.xml'], { timeoutMs: 30000 });
  const nos = [];
  const re = /<node[^>]*>/g;
  let m;
  while ((m = re.exec(r.out || ''))) {
    const tag = m[0];
    const attr = (nome) => (tag.match(new RegExp(`${nome}="([^"]*)"`)) || [])[1] || '';
    const bounds = attr('bounds').match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (!bounds) continue;
    const [, x1, y1, x2, y2] = bounds.map(Number);
    nos.push({
      texto: (attr('text') || attr('content-desc')).trim(),
      classe: attr('class'),
      clicavel: attr('clickable') === 'true',
      editavel: /EditText/.test(attr('class')),
      centro: { x: Math.round((x1 + x2) / 2), y: Math.round((y1 + y2) / 2) },
    });
  }
  return nos;
}

function nosParaTela(nos, rotulo) {
  const comTexto = nos.filter((n) => n.texto);
  return {
    rotulo, url: '', title: rotulo,
    headings: comTexto.filter((n) => /TextView/.test(n.classe) && !n.clicavel).slice(0, 5)
      .map((n) => ({ kind: 'heading', tag: 'h2', text: n.texto, type: '', href: '' })),
    links: [],
    buttons: comTexto.filter((n) => n.clicavel && !n.editavel)
      .map((n) => ({ kind: 'button', tag: 'button', text: n.texto, type: '', href: '' })),
    fields: comTexto.filter((n) => n.editavel)
      .map((n) => ({ kind: 'field', tag: 'input', text: n.texto, type: 'Texto', href: '' })),
  };
}

const pacoteDe = (url) => (/^[a-z][\w]*(\.[\w]+)+$/i.test(String(url || '').trim())
  ? String(url).trim() : (process.env.ANDROID_PACKAGE || ''));

async function abrirApp(adb, serial, pacote, log) {
  if (!pacote) return;
  log(`Abrindo o app ${pacote} no aparelho...`);
  await adbShell(adb, serial, ['monkey', '-p', pacote, '-c', 'android.intent.category.LAUNCHER', '1'], { timeoutMs: 30000 });
  await espera(2500);
}

export default {
  id: 'android',
  nome: 'Android (app)',
  disponivel: true,
  status: 'disponivel',
  requisitos: 'Aparelho/emulador Android com depuração USB + adb (platform-tools ou ADB_PATH no .env). No campo URL, informe o pacote do app (ex.: com.empresa.sistema) ou deixe o app aberto na tela inicial.',
  async explorar({ url, loginWaitSeconds = 0, maxTelas = 8, log = () => {} }) {
    const { adb, serial } = await requireDevice(log);
    await abrirApp(adb, serial, pacoteDe(url), log);
    if (loginWaitSeconds > 0) {
      log(`Pausa de ${loginWaitSeconds}s para login manual no aparelho.`);
      await espera(loginWaitSeconds * 1000);
    }
    const telas = [];
    const vistos = new Set();
    const capturar = async (rotulo) => {
      const nos = await dumpHierarchy(adb, serial);
      const chave = nos.filter((n) => n.texto).map((n) => n.texto).join('|').slice(0, 400);
      if (vistos.has(chave)) return null;
      vistos.add(chave);
      const tela = nosParaTela(nos, rotulo);
      telas.push(tela);
      log(`Tela Android encontrada: ${rotulo} (${tela.buttons.length} botões, ${tela.fields.length} campos)`);
      return nos;
    };
    const inicial = await capturar('Tela inicial');
    const menu = (inicial || []).filter((n) => n.clicavel && n.texto && !isDestructive(n.texto) && n.texto.length <= 40).slice(0, 8);
    for (const item of menu) {
      if (telas.length >= maxTelas) break;
      try {
        await adbShell(adb, serial, ['input', 'tap', String(item.centro.x), String(item.centro.y)]);
        await espera(1800);
        await capturar(item.texto);
        await adbShell(adb, serial, ['input', 'keyevent', '4']);
        await espera(1200);
      } catch { /* segue */ }
    }
    return telas;
  },

  async executarPlano(session) {
    const dir = session.outputDir || path.join(OUTPUT_DIR, session.id);
    const base = session.fileBase || 'tutorial';
    await mkdir(dir, { recursive: true });
    const log = (msg) => session.log.push(`[${new Date().toLocaleTimeString('pt-BR')}] ${msg}`);
    session.assistente = normalizeAssistantIdentity(session.assistente);
    try {
      session.status = 'executando';
      const { adb, serial } = await requireDevice(log);
      await abrirApp(adb, serial, pacoteDe(session.url), log);
      if (session.loginWaitSeconds > 0) {
        log(`Pausa de ${session.loginWaitSeconds}s para login manual no aparelho.`);
        await espera(session.loginWaitSeconds * 1000);
      }
      const remoto = '/sdcard/guia-tutorial.mp4';
      const { spawn } = await import('node:child_process');
      const gravador = spawn(adb, ['-s', serial, 'shell', 'screenrecord', '--time-limit', '180', remoto]);
      const t0 = Date.now();
      const elapsed = () => (Date.now() - t0) / 1000;
      const readingMs = (t) => Math.min(4500, Math.max(2000, 900 + String(t).length * 55));
      const total = session.actions.length;
      for (let i = 0; i < total; i++) {
        if (session.stopRequested) break;
        const action = session.actions[i];
        const inicio = elapsed();
        log(`Passo ${i + 1}/${total}: ${action.explicacao}`);
        try {
          if (action.bloqueada && !action.confirmada) {
            log(`  ⛔ Passo bloqueado por segurança: ${action.alvo || action.explicacao}`);
            await espera(readingMs(action.explicacao));
          } else if (action.tipo === 'click' && action.alvo) {
            const nos = await dumpHierarchy(adb, serial);
            const alvo = nos.find((n) => n.texto && n.texto.toLowerCase().includes(String(action.alvo).toLowerCase()));
            if (!alvo) log(`  ⚠️ Não encontrei “${action.alvo}” na tela — passo apenas narrado.`);
            else await adbShell(adb, serial, ['input', 'tap', String(alvo.centro.x), String(alvo.centro.y)]);
            await espera(readingMs(action.explicacao));
          } else if (action.tipo === 'fill' && action.valor) {
            const nos = await dumpHierarchy(adb, serial);
            const campo = nos.find((n) => n.editavel);
            if (campo) {
              await adbShell(adb, serial, ['input', 'tap', String(campo.centro.x), String(campo.centro.y)]);
              await adbShell(adb, serial, ['input', 'text', String(action.valor).replace(/ /g, '%s')]);
            }
            await espera(readingMs(action.explicacao));
          } else if (action.tipo === 'scroll') {
            await adbShell(adb, serial, ['input', 'swipe', '500', '1400', '500', '600', '400']);
            await espera(readingMs(action.explicacao));
          } else {
            await espera(readingMs(action.explicacao));
          }
        } catch (e) {
          log(`  ⚠️ Passo falhou (${e.message.split('\n')[0]}) — seguindo.`);
        }
        session.tempos.push({ texto: action.explicacao, inicio, fim: elapsed() });
      }
      const duracao = elapsed();
      gravador.kill('SIGINT');
      await espera(1500);
      const bruto = path.join(dir, `${base}-bruto.mp4`);
      const pull = await run(adb, ['-s', serial, 'pull', remoto, bruto], { timeoutMs: 120000 });
      if (!pull.ok || !existsSync(bruto)) throw new Error('Não consegui baixar a gravação do aparelho (screenrecord).');
      await adbShell(adb, serial, ['rm', remoto]);

      session.tempos = session.tempos.map((t) => ({ ...t, fim: Math.max(t.fim, t.inicio + 0.5) }));
      const filtros = session.tempos.map((t, i) => {
        const texto = `${session.assistente.nome} - PASSO ${i + 1} DE ${total}\n${t.texto}`
          .replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'").replace(/%/g, '\\%');
        return `drawtext=text='${texto}':fontcolor=white:fontsize=34:box=1:boxcolor=0x060C18@0.88:boxborderw=18:x=(w-text_w)/2:y=h-text_h-36:enable='between(t,${t.inicio.toFixed(2)},${t.fim.toFixed(2)})'`;
      }).join(',');
      const mp4Path = path.join(dir, `${base}.mp4`);
      const burn = await run('ffmpeg', ['-y', '-i', bruto, '-vf', filtros, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', '-movflags', '+faststart', mp4Path], { timeoutMs: 300000 });
      if (burn.ok && existsSync(mp4Path)) log('Vídeo Android com legenda queimada gerado.');
      else {
        await rename(bruto, mp4Path);
        log('⚠️ Não consegui queimar a legenda (ffmpeg/fonte) — vídeo entregue com .srt ao lado.');
      }
      session.arquivos.mp4 = mp4Path;
      session.arquivos.video = mp4Path;

      const srtPath = path.join(dir, `${base}.srt`);
      const vttPath = path.join(dir, `${base}.vtt`);
      const roteiroPath = path.join(dir, `${base}-roteiro-narracao.txt`);
      await writeFile(srtPath, buildSrt(session.tempos), 'utf8');
      await writeFile(vttPath, buildVtt(session.tempos), 'utf8');
      await writeFile(roteiroPath, buildNarrationTxt(session.titulo || base, session.tempos), 'utf8');
      session.arquivos.srt = srtPath;
      session.arquivos.vtt = vttPath;
      session.arquivos.roteiro = roteiroPath;

      session.narracao = null;
      const narr = await narrateTimeline({
        tempos: session.tempos, genero: session.assistente?.genero || 'feminino',
        dir, base, duracaoTotal: duracao, log,
      }).catch(() => null);
      if (narr) {
        session.arquivos.narracao = narr.arquivoMp3;
        session.narracao = { provedor: narr.provedor };
        await muxNarrationIntoMp4(mp4Path, narr.arquivoMp3);
      }
      session.duracaoSegundos = Math.round(duracao);
      session.status = session.stopRequested ? 'interrompido' : 'concluido';
      log(`Tutorial Android ${session.status}: ${session.duracaoSegundos}s.`);
    } catch (e) {
      session.status = 'erro';
      session.erro = e.message;
      log(`Erro: ${e.message}`);
    }
  },
};
