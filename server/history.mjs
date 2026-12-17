/* ==========================================================================
   HISTÓRICO DE VERSÕES + RELATÓRIO DE MUDANÇAS
   --------------------------------------------------------------------------
   Cada execução do pipeline é registrada em server/output/historico.json
   (sistema, data, pasta da sessão, pacote, vídeos). A tela do modo
   automático lista as versões anteriores e permite baixar de novo.
   Antes de gravar uma nova versão, comparamos a base nova com a última
   do mesmo sistema: módulos/telas/passos/botões/campos adicionados,
   removidos ou alterados — e quais vídeos precisam ser regravados.
   ========================================================================== */
import { existsSync } from 'node:fs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { OUTPUT_DIR } from './agent.mjs';

const HIST_FILE = path.join(OUTPUT_DIR, 'historico.json');

export async function loadHistory() {
  try {
    const data = JSON.parse(await readFile(HIST_FILE, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch { return []; }
}

export async function registerRun(entry) {
  await mkdir(OUTPUT_DIR, { recursive: true });
  const hist = await loadHistory();
  hist.unshift(entry);
  await writeFile(HIST_FILE, JSON.stringify(hist.slice(0, 200), null, 2), 'utf8');
  return entry;
}

export async function previousGuide(sistema, url) {
  const hist = await loadHistory();
  const anterior = hist.find((h) => h.sistema === sistema || (url && h.url === url));
  if (!anterior?.arquivos?.guiaJson || !existsSync(anterior.arquivos.guiaJson)) return null;
  try {
    return { entry: anterior, guide: JSON.parse(await readFile(anterior.arquivos.guiaJson, 'utf8')) };
  } catch { return null; }
}

const nomes = (lista = []) => new Set(lista.map((x) => (typeof x === 'string' ? x : x.nome)).filter(Boolean));
const diffSet = (antes, depois) => ({
  adicionados: [...depois].filter((x) => !antes.has(x)),
  removidos: [...antes].filter((x) => !depois.has(x)),
});

export function diffGuides(antes, depois) {
  const modAntes = new Map((antes?.modulos || []).map((m) => [m.nome, m]));
  const modDepois = new Map((depois?.modulos || []).map((m) => [m.nome, m]));
  const resultado = {
    modulosAdicionados: [...modDepois.keys()].filter((n) => !modAntes.has(n)),
    modulosRemovidos: [...modAntes.keys()].filter((n) => !modDepois.has(n)),
    modulosAlterados: [],
    videosParaRegravar: [],
  };
  for (const [nome, novo] of modDepois) {
    const velho = modAntes.get(nome);
    if (!velho) { resultado.videosParaRegravar.push(nome); continue; }
    const telaNova = novo.telas?.[0] || {};
    const telaVelha = velho.telas?.[0] || {};
    const campos = diffSet(nomes(telaVelha.campos), nomes(telaNova.campos));
    const botoes = diffSet(nomes(telaVelha.botoes), nomes(telaNova.botoes));
    const passosAntes = (telaVelha.passos || []).join('\n');
    const passosDepois = (telaNova.passos || []).join('\n');
    const mudou = campos.adicionados.length || campos.removidos.length
      || botoes.adicionados.length || botoes.removidos.length
      || passosAntes !== passosDepois || velho.descricao !== novo.descricao;
    if (mudou) {
      resultado.modulosAlterados.push({ nome, campos, botoes, passosMudaram: passosAntes !== passosDepois });
      resultado.videosParaRegravar.push(nome);
    }
  }
  resultado.semMudancas = !resultado.modulosAdicionados.length && !resultado.modulosRemovidos.length
    && !resultado.modulosAlterados.length;
  return resultado;
}

export function diffReportMarkdown(sistema, diff, dataAnterior) {
  const linhas = [
    `# O que mudou — ${sistema}`,
    '',
    dataAnterior
      ? `Comparação com a varredura anterior (${new Date(dataAnterior).toLocaleString('pt-BR')}).`
      : 'Primeira varredura registrada deste sistema (sem versão anterior para comparar).',
    '',
  ];
  if (!dataAnterior) {
    linhas.push('Da próxima vez, este relatório mostra módulos, campos, botões e passos adicionados/removidos/alterados e quais vídeos regravar.');
    return linhas.join('\n') + '\n';
  }
  if (diff.semMudancas) {
    linhas.push('✅ Nenhuma mudança detectada nos módulos, campos, botões e passos. Os vídeos atuais continuam válidos.');
    return linhas.join('\n') + '\n';
  }
  if (diff.modulosAdicionados.length) linhas.push(`## Módulos novos\n${diff.modulosAdicionados.map((m) => `- ${m}`).join('\n')}\n`);
  if (diff.modulosRemovidos.length) linhas.push(`## Módulos removidos\n${diff.modulosRemovidos.map((m) => `- ${m}`).join('\n')}\n`);
  for (const m of diff.modulosAlterados) {
    linhas.push(`## Módulo alterado: ${m.nome}`);
    if (m.campos.adicionados.length) linhas.push(`- Campos novos: ${m.campos.adicionados.join(', ')}`);
    if (m.campos.removidos.length) linhas.push(`- Campos removidos: ${m.campos.removidos.join(', ')}`);
    if (m.botoes.adicionados.length) linhas.push(`- Botões novos: ${m.botoes.adicionados.join(', ')}`);
    if (m.botoes.removidos.length) linhas.push(`- Botões removidos: ${m.botoes.removidos.join(', ')}`);
    if (m.passosMudaram) linhas.push('- Passo a passo mudou.');
    linhas.push('');
  }
  linhas.push(`## Vídeos para regravar\n${diff.videosParaRegravar.length ? diff.videosParaRegravar.map((m) => `- Tutorial — ${m}`).join('\n') : '- Nenhum.'}`);
  return linhas.join('\n') + '\n';
}
