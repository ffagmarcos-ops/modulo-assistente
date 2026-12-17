/* ==========================================================================
   NARRAÇÃO POR VOZ (TTS) — provedor plugável, gratuito por padrão
   --------------------------------------------------------------------------
   Ordem automática (TTS_PROVIDER=auto, padrão):
   1. edge   — vozes neurais pt-BR da Microsoft via pacote Python edge-tts
               (grátis, sem chave; precisa de internet e do pacote:
               pip install edge-tts). Feminina: pt-BR-FranciscaNeural,
               masculina: pt-BR-AntonioNeural.
   2. piper  — voz local offline (pip install piper-tts + modelo .onnx
               pt-BR). Caminhos por PIPER_VOICE_FEMININA / PIPER_VOICE_MASCULINA
               ou pasta server/voices/. Se só houver voz masculina, a
               feminina é derivada com ajuste de tom (ffmpeg).
   3. sapi   — Windows: voz do próprio sistema via PowerShell (offline).
   4. espeak — espeak-ng/espeak se instalado (offline, voz robótica).
   5. api    — API externa compatível com OpenAI (/audio/speech), chave do
               usuário em TTS_API_KEY (nunca embutida no código).
   Se nada estiver disponível, retorna null e o pipeline segue SEM voz,
   avisando no resultado — nunca quebra a geração do tutorial.
   ========================================================================== */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function run(cmd, args, { input = '', timeoutMs = 120000, env = {} } = {}) {
  return new Promise((resolve) => {
    let out = '', err = '';
    let proc;
    try {
      proc = spawn(cmd, args, { env: { ...process.env, ...env } });
    } catch { return resolve({ ok: false, out, err: 'spawn falhou' }); }
    const timer = setTimeout(() => { proc.kill('SIGKILL'); }, timeoutMs);
    proc.stdout?.on('data', (d) => { out += d; });
    proc.stderr?.on('data', (d) => { err += d; });
    proc.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, out, err: e.message }); });
    proc.on('close', (code) => { clearTimeout(timer); resolve({ ok: code === 0, out, err }); });
    if (input) proc.stdin?.write(input);
    proc.stdin?.end();
  });
}

export async function audioDuration(file) {
  const r = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { timeoutMs: 30000 });
  const d = parseFloat(r.out);
  return Number.isFinite(d) ? d : 0;
}

const pythonCmd = () => process.env.TTS_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');

/* --- Provedores: cada um gera UM arquivo de áudio para UM texto. --- */
async function ttsEdge(texto, genero, outFile) {
  const voice = genero === 'masculino'
    ? (process.env.TTS_EDGE_VOICE_M || 'pt-BR-AntonioNeural')
    : (process.env.TTS_EDGE_VOICE_F || 'pt-BR-FranciscaNeural');
  const script = [
    'import asyncio, os, sys, edge_tts',
    'async def main():',
    '    kw = {}',
    '    proxy = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")',
    '    if proxy: kw["proxy"] = proxy',
    '    c = edge_tts.Communicate(sys.argv[3], sys.argv[1], **kw)',
    '    await c.save(sys.argv[2])',
    'asyncio.run(main())',
  ].join('\n');
  const r = await run(pythonCmd(), ['-c', script, voice, outFile, texto], { timeoutMs: 60000 });
  return r.ok && existsSync(outFile);
}

function piperModel(genero) {
  const envPath = genero === 'masculino' ? process.env.PIPER_VOICE_MASCULINA : process.env.PIPER_VOICE_FEMININA;
  if (envPath && existsSync(envPath)) return { model: envPath, pitch: false };
  const dir = process.env.PIPER_VOICES_DIR || path.join(__dirname, 'voices');
  const candidatos = genero === 'masculino'
    ? ['pt_BR-faber-medium.onnx', 'pt_BR-edresson-low.onnx', 'pt_BR-cadu-medium.onnx']
    : ['pt_BR-feminina.onnx', 'pt_BR-faber-medium.onnx', 'pt_BR-edresson-low.onnx'];
  for (const nome of candidatos) {
    const p = path.join(dir, nome);
    if (existsSync(p)) return { model: p, pitch: genero === 'feminino' && !nome.includes('feminina') };
  }
  return null;
}

async function ttsPiper(texto, genero, outFile) {
  const found = piperModel(genero);
  if (!found) return false;
  const raw = outFile + '.raw.wav';
  const r = await run(pythonCmd(), ['-m', 'piper', '-m', found.model, '-f', raw], { input: texto, timeoutMs: 120000 });
  if (!r.ok || !existsSync(raw)) return false;
  if (found.pitch) {
    // Voz feminina derivada: sobe o tom ~35% mantendo a duração.
    const f = await run('ffmpeg', ['-y', '-i', raw, '-af', 'asetrate=22050*1.35,aresample=22050,atempo=0.74', outFile], { timeoutMs: 60000 });
    await rm(raw, { force: true });
    return f.ok && existsSync(outFile);
  }
  const f = await run('ffmpeg', ['-y', '-i', raw, outFile], { timeoutMs: 60000 });
  await rm(raw, { force: true });
  return f.ok && existsSync(outFile);
}

async function ttsSapi(texto, genero, outFile) {
  if (process.platform !== 'win32') return false;
  const ps = [
    'Add-Type -AssemblyName System.Speech;',
    '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer;',
    genero === 'masculino'
      ? 'try { $s.SelectVoiceByHints([System.Speech.Synthesis.VoiceGender]::Male) } catch {}'
      : 'try { $s.SelectVoiceByHints([System.Speech.Synthesis.VoiceGender]::Female) } catch {}',
    `$s.SetOutputToWaveFile('${outFile.replace(/'/g, "''")}');`,
    '$s.Speak([Console]::In.ReadToEnd()); $s.Dispose();',
  ].join(' ');
  const r = await run('powershell', ['-NoProfile', '-Command', ps], { input: texto, timeoutMs: 120000 });
  return r.ok && existsSync(outFile);
}

async function ttsEspeak(texto, genero, outFile) {
  const voice = genero === 'masculino' ? 'pt-br' : 'pt-br+f3';
  for (const cmd of ['espeak-ng', 'espeak']) {
    const r = await run(cmd, ['-v', voice, '-s', '155', '-w', outFile, texto], { timeoutMs: 60000 });
    if (r.ok && existsSync(outFile)) return true;
  }
  return false;
}

async function ttsApi(texto, genero, outFile) {
  const key = process.env.TTS_API_KEY;
  if (!key) return false;
  const base = (process.env.TTS_API_BASE || 'https://api.openai.com/v1').replace(/\/$/, '');
  try {
    const resp = await fetch(`${base}/audio/speech`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.TTS_API_MODEL || 'tts-1',
        voice: genero === 'masculino' ? (process.env.TTS_API_VOICE_M || 'onyx') : (process.env.TTS_API_VOICE_F || 'nova'),
        input: texto,
      }),
    });
    if (!resp.ok) return false;
    await writeFile(outFile, Buffer.from(await resp.arrayBuffer()));
    return existsSync(outFile);
  } catch { return false; }
}

const PROVIDERS = { edge: ttsEdge, piper: ttsPiper, sapi: ttsSapi, espeak: ttsEspeak, api: ttsApi };

export function ttsStatus() {
  return {
    provedorConfigurado: process.env.TTS_PROVIDER || 'auto',
    piperMasculina: !!piperModel('masculino'),
    piperFeminina: !!piperModel('feminino'),
    sapi: process.platform === 'win32',
    apiConfigurada: !!process.env.TTS_API_KEY,
  };
}

/* Gera a narração completa sincronizada com os tempos dos passos.
   tempos: [{ texto, inicio, fim }] (segundos no vídeo).
   Retorna { arquivoMp3, provedor } ou null se nenhuma voz disponível. */
export async function narrateTimeline({ tempos, genero = 'feminino', dir, base, duracaoTotal, log = () => {} }) {
  if (!tempos?.length) return null;
  if ((process.env.TTS_PROVIDER || 'auto') === 'off') { log('Narração desligada (TTS_PROVIDER=off).'); return null; }
  const ordem = (process.env.TTS_PROVIDER && process.env.TTS_PROVIDER !== 'auto')
    ? [process.env.TTS_PROVIDER]
    : ['edge', 'piper', 'sapi', 'espeak', 'api'];
  const work = path.join(dir, '.narracao');
  await mkdir(work, { recursive: true });

  for (const nome of ordem) {
    const fn = PROVIDERS[nome];
    if (!fn) continue;
    const partes = [];
    let ok = true;
    for (let i = 0; i < tempos.length; i++) {
      const parte = path.join(work, `passo-${String(i).padStart(3, '0')}.wav`);
      const gerou = await fn(tempos[i].texto, genero, parte).catch(() => false);
      if (!gerou) { ok = false; break; }
      partes.push(parte);
    }
    if (!ok) { log(`Voz "${nome}" indisponível — tentando a próxima opção.`); continue; }

    // Monta a trilha: cada fala entra no seu tempo; se passar da janela do
    // passo, acelera até 1,4x; silêncio preenche o resto.
    const inputs = [];
    const filters = [];
    for (let i = 0; i < partes.length; i++) {
      inputs.push('-i', partes[i]);
      const janela = Math.max(0.6, tempos[i].fim - tempos[i].inicio);
      const dur = await audioDuration(partes[i]);
      let filtro = `[${i}:a]aresample=44100`;
      if (dur > janela) filtro += `,atempo=${Math.min(1.4, dur / janela).toFixed(3)}`;
      filtro += `,adelay=${Math.round(tempos[i].inicio * 1000)}:all=1[a${i}]`;
      filters.push(filtro);
    }
    const total = duracaoTotal || tempos[tempos.length - 1].fim;
    filters.push(`${partes.map((_, i) => `[a${i}]`).join('')}amix=inputs=${partes.length}:duration=longest:normalize=0,apad,atrim=0:${total.toFixed(2)}[out]`);
    const mp3 = path.join(dir, `${base}-narracao.mp3`);
    const r = await run('ffmpeg', ['-y', ...inputs, '-filter_complex', filters.join(';'), '-map', '[out]', '-c:a', 'libmp3lame', '-q:a', '4', mp3], { timeoutMs: 180000 });
    await rm(work, { recursive: true, force: true });
    if (r.ok && existsSync(mp3)) {
      log(`Narração gerada com a voz "${nome}" (${genero}), sincronizada com os ${tempos.length} passos.`);
      return { arquivoMp3: mp3, provedor: nome };
    }
    log(`Falha ao mixar a narração (${nome}).`);
    return null;
  }
  await rm(work, { recursive: true, force: true }).catch(() => {});
  log('⚠️ Nenhuma voz de narração disponível neste computador — vídeo entregue só com legenda. Instale edge-tts (pip install edge-tts) ou Piper, ou configure TTS_API_KEY no .env.');
  return null;
}

/* Mixa a narração no MP4 (legenda já queimada). Retorna true se ok. */
export async function muxNarrationIntoMp4(mp4Path, mp3Path) {
  const tmp = mp4Path + '.narrado.mp4';
  const r = await run('ffmpeg', [
    '-y', '-i', mp4Path, '-i', mp3Path,
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', tmp,
  ], { timeoutMs: 180000 });
  if (!r.ok || !existsSync(tmp)) return false;
  const { rename } = await import('node:fs/promises');
  await rename(tmp, mp4Path);
  return true;
}
