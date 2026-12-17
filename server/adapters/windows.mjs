/* Adaptador Windows (app desktop) — UI Automation (.NET via PowerShell)
   + captura de tela com ffmpeg (gdigrab).
   Roda no PC Windows onde o Guia/backend está instalado, com o programa
   alvo aberto. No campo URL informe o título (ou parte) da janela do
   programa, ex.: "Meu Sistema". Sem Windows, erro limpo e explicado.
   Mesmo formato de saída dos demais adaptadores (legenda queimada,
   .srt/.vtt/roteiro + narração). */
import { existsSync } from 'node:fs';
import { mkdir, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { run, narrateTimeline, muxNarrationIntoMp4 } from '../tts.mjs';
import { buildSrt, buildVtt, buildNarrationTxt, isDestructive, OUTPUT_DIR } from '../agent.mjs';
import { normalizeAssistantIdentity } from '../assistantIdentity.mjs';

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

function requireWindows() {
  if (process.platform !== 'win32') {
    throw new Error('O adaptador Windows desktop roda no próprio PC Windows (UI Automation + captura de tela). Neste computador (' + process.platform + ') use a plataforma Web ou Android.');
  }
}

/* Script PowerShell: lista elementos da janela cujo título contém o texto. */
const PS_LISTAR = `
param([string]$Titulo)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$root = [System.Windows.Automation.AutomationElement]::RootElement
$janelas = $root.FindAll([System.Windows.Automation.TreeScope]::Children,
  [System.Windows.Automation.PropertyCondition]::new(
    [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
    [System.Windows.Automation.ControlType]::Window))
$alvo = $null
foreach ($j in $janelas) { if ($j.Current.Name -like "*$Titulo*") { $alvo = $j; break } }
if (-not $alvo) { Write-Output '{"erro":"janela-nao-encontrada"}'; exit 0 }
$alvo.SetFocus()
$todos = $alvo.FindAll([System.Windows.Automation.TreeScope]::Descendants,
  [System.Windows.Automation.Condition]::TrueCondition)
$itens = @()
foreach ($el in $todos) {
  $nome = $el.Current.Name
  if (-not $nome) { continue }
  $r = $el.Current.BoundingRectangle
  $itens += [pscustomobject]@{
    texto = $nome
    tipo = $el.Current.ControlType.ProgrammaticName
    x = [int]($r.X + $r.Width/2); y = [int]($r.Y + $r.Height/2)
  }
  if ($itens.Count -ge 200) { break }
}
[pscustomobject]@{ janela = $alvo.Current.Name; itens = $itens } | ConvertTo-Json -Depth 4 -Compress
`;

const PS_CLICAR = `
param([int]$X, [int]$Y)
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point($X, $Y)
Start-Sleep -Milliseconds 350
Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern void mouse_event(int f,int x,int y,int d,int e);' -Name Mouse -Namespace Guia
[Guia.Mouse]::mouse_event(0x0002,0,0,0,0); Start-Sleep -Milliseconds 80; [Guia.Mouse]::mouse_event(0x0004,0,0,0,0)
`;

async function ps(script, args = []) {
  const r = await run('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script, ...args], { timeoutMs: 60000 });
  return r;
}

async function listarElementos(titulo) {
  const r = await ps(PS_LISTAR, [titulo || '']);
  try {
    const data = JSON.parse(r.out.trim().split('\n').pop());
    if (data.erro) throw new Error(`Janela "${titulo}" não encontrada. Abra o programa e confira o título da janela.`);
    return data;
  } catch (e) {
    if (e.message.includes('não encontrada')) throw e;
    throw new Error('Não consegui ler os elementos da janela (UI Automation). Detalhe: ' + (r.err || r.out).slice(0, 200));
  }
}

export default {
  id: 'windows',
  nome: 'Windows (app desktop)',
  disponivel: true,
  status: 'disponivel',
  requisitos: 'Rodar o Guia no PC Windows com o programa alvo aberto; no campo URL informe o título da janela. Captura com ffmpeg (gdigrab) — instale o ffmpeg e deixe no PATH.',
  async explorar({ url, loginWaitSeconds = 0, log = () => {} }) {
    requireWindows();
    if (loginWaitSeconds > 0) {
      log(`Pausa de ${loginWaitSeconds}s para login manual no programa.`);
      await espera(loginWaitSeconds * 1000);
    }
    const { janela, itens } = await listarElementos(url);
    log(`Janela encontrada: ${janela} (${itens.length} elementos)`);
    const botoes = itens.filter((i) => /Button|MenuItem|TabItem|Hyperlink/.test(i.tipo) && i.texto.length <= 60);
    const campos = itens.filter((i) => /Edit|ComboBox/.test(i.tipo));
    return [{
      rotulo: janela, url: '', title: janela,
      headings: itens.filter((i) => /Text/.test(i.tipo)).slice(0, 5)
        .map((i) => ({ kind: 'heading', tag: 'h2', text: i.texto, type: '', href: '' })),
      links: [],
      buttons: botoes.map((i) => ({ kind: 'button', tag: 'button', text: i.texto, type: '', href: '' })),
      fields: campos.map((i) => ({ kind: 'field', tag: 'input', text: i.texto || 'Campo', type: 'Texto', href: '' })),
    }];
  },

  async executarPlano(session) {
    const dir = session.outputDir || path.join(OUTPUT_DIR, session.id);
    const base = session.fileBase || 'tutorial';
    await mkdir(dir, { recursive: true });
    const log = (msg) => session.log.push(`[${new Date().toLocaleTimeString('pt-BR')}] ${msg}`);
    session.assistente = normalizeAssistantIdentity(session.assistente);
    try {
      requireWindows();
      session.status = 'executando';
      if (session.loginWaitSeconds > 0) {
        log(`Pausa de ${session.loginWaitSeconds}s para login manual no programa.`);
        await espera(session.loginWaitSeconds * 1000);
      }
      const bruto = path.join(dir, `${base}-bruto.mp4`);
      const { spawn } = await import('node:child_process');
      const gravador = spawn('ffmpeg', ['-y', '-f', 'gdigrab', '-framerate', '15', '-i', 'desktop',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', bruto]);
      let gravadorErro = '';
      gravador.stderr?.on('data', (d) => { gravadorErro += d; });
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
          } else if (action.tipo === 'click' && action.alvo && !isDestructive(action.alvo)) {
            const { itens } = await listarElementos(session.url);
            const alvo = itens.find((it) => it.texto.toLowerCase().includes(String(action.alvo).toLowerCase()));
            if (!alvo) log(`  ⚠️ Não encontrei “${action.alvo}” na janela — passo apenas narrado.`);
            else await ps(PS_CLICAR, [String(alvo.x), String(alvo.y)]);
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
      gravador.stdin?.write('q');
      await espera(2000);
      gravador.kill('SIGKILL');
      if (!existsSync(bruto)) {
        throw new Error('A captura de tela não gerou vídeo. Confira se o ffmpeg está instalado e no PATH. ' + gravadorErro.slice(-200));
      }
      session.tempos = session.tempos.map((t) => ({ ...t, fim: Math.max(t.fim, t.inicio + 0.5) }));
      const filtros = session.tempos.map((t, i) => {
        const texto = `${session.assistente.nome} - PASSO ${i + 1} DE ${total}\n${t.texto}`
          .replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'").replace(/%/g, '\\%');
        return `drawtext=text='${texto}':fontcolor=white:fontsize=30:box=1:boxcolor=0x060C18@0.88:boxborderw=16:x=(w-text_w)/2:y=h-text_h-32:enable='between(t,${t.inicio.toFixed(2)},${t.fim.toFixed(2)})'`;
      }).join(',');
      const mp4Path = path.join(dir, `${base}.mp4`);
      const burn = await run('ffmpeg', ['-y', '-i', bruto, '-vf', filtros, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', '-movflags', '+faststart', mp4Path], { timeoutMs: 300000 });
      if (burn.ok && existsSync(mp4Path)) log('Vídeo Windows com legenda queimada gerado.');
      else {
        await rename(bruto, mp4Path);
        log('⚠️ Não consegui queimar a legenda — vídeo entregue com .srt ao lado.');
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
      log(`Tutorial Windows ${session.status}: ${session.duracaoSegundos}s.`);
    } catch (e) {
      session.status = 'erro';
      session.erro = e.message;
      log(`Erro: ${e.message}`);
    }
  },
};
