import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AssistantIdentityPicker } from './AssistantIdentityPicker';
import { identityFromGuide, type AssistantGender } from '../assistantIdentity';

/* ==========================================================================
   MODO AUTOMÁTICO — PIPELINE COMPLETO DE TUTORIAIS
   --------------------------------------------------------------------------
   MARCOS aperta um botão e o sistema faz tudo sozinho:
   1. Varre o software-alvo (web) pelo backend local (Playwright);
   2. Gera a base do assistente em JSON a partir das telas reais;
   3. Monta um plano de vídeo por módulo para REVISÃO (obrigatória);
   4. Executa navegando/clicando sozinho, gravando vídeo com legenda;
   5. Gera manual em PDF e pacote .zip de entrega para os clientes.
   Ações destrutivas nascem bloqueadas e só rodam com confirmação aqui.
   ========================================================================== */

const BACKEND = 'http://localhost:4317';

interface PlanAction {
  id: string;
  tipo: string;
  alvo: string;
  valor: string;
  explicacao: string;
  bloqueada: boolean;
  confirmada: boolean;
}
interface ModulePlan { modulo: string; titulo: string; objetivo: string; actions: PlanAction[] }
interface SessionState {
  id: string; status: string; log: string[]; erro: string | null;
  arquivos: string[]; fileNames: Record<string, string>; tamanhos: Record<string, number>;
  checklist: { assistenteJson: boolean; videos: { modulo: string; titulo: string; duracaoSegundos: number }[]; manualPdf: boolean; legendas: boolean; pacote: boolean; paginaCliente?: boolean; relatorioMudancas?: boolean } | null;
  mudancas?: { semMudancas: boolean; videosParaRegravar: string[] } | null;
}

interface Props {
  defaultUrl?: string;
  assistantName: string;
  assistantGender: AssistantGender;
  onAssistantIdentity: (nome: string, genero: AssistantGender) => void;
  onImportGuide: (assistantItem: any) => void;
}

const inputStyle: React.CSSProperties = {
  width: '100%', backgroundColor: '#060C18', border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: '8px', padding: '9px 12px', color: '#fff', fontSize: '0.78rem',
  outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box',
};
const btn = (bg: string): React.CSSProperties => ({
  background: bg, border: '1px solid rgba(255,255,255,0.14)', color: '#fff',
  borderRadius: '8px', padding: '10px 16px', fontSize: '0.78rem', fontWeight: 800, cursor: 'pointer',
});
const smallBtn: React.CSSProperties = {
  background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)', color: '#fff',
  borderRadius: '6px', padding: '5px 9px', fontSize: '0.68rem', fontWeight: 700, cursor: 'pointer',
};
const fmtSize = (n?: number) => (!n ? '' : n > 1048576 ? ` (${(n / 1048576).toFixed(1)} MB)` : ` (${Math.round(n / 1024)} KB)`);

export function AutoTutorial({ defaultUrl, assistantName, assistantGender, onAssistantIdentity, onImportGuide }: Props) {
  const [backendOk, setBackendOk] = useState<boolean | null>(null);
  const [plataforma, setPlataforma] = useState('web');
  const PLATAFORMAS = [
    { id: 'web', nome: '🌐 Web (navegador)', disponivel: true, info: 'Disponível nesta versão. Roda em Windows, Linux e Mac e captura qualquer sistema web pela URL.' },
    { id: 'windows', nome: '🪟 Windows (app desktop)', disponivel: true, info: 'Disponível rodando o Guia no PC Windows, com o programa aberto. No campo URL informe o título da janela do programa. Captura com ffmpeg (gdigrab).' },
    { id: 'macos', nome: '🍎 macOS (app desktop)', disponivel: false, info: 'Próxima etapa. Caminho técnico: Accessibility API + ScreenCaptureKit, com permissões do Mac.' },
    { id: 'linux', nome: '🐧 Linux (app desktop)', disponivel: false, info: 'Próxima etapa. Caminho técnico: AT-SPI/xdotool + captura PipeWire/ffmpeg.' },
    { id: 'android', nome: '🤖 Android (app)', disponivel: true, info: 'Disponível com aparelho/emulador Android conectado por USB (depuração USB) + adb. No campo URL informe o pacote do app (ex.: com.empresa.sistema).' },
    { id: 'ios', nome: '📱 iOS (app)', disponivel: false, info: 'Próxima etapa. Caminho técnico: WebDriverAgent/XCTest via Appium + ReplayKit/simulator; exige um Mac e assinatura Apple.' },
  ];
  const plataformaAtual = PLATAFORMAS.find((p) => p.id === plataforma) || PLATAFORMAS[0];
  const [url, setUrl] = useState(defaultUrl && defaultUrl.startsWith('http') ? defaultUrl : `${BACKEND}/demo`);
  const [titulo, setTitulo] = useState('');
  const [headed, setHeaded] = useState(true);
  const [loginWait, setLoginWait] = useState(0);
  const [maxVideos, setMaxVideos] = useState(3);
  const [analisando, setAnalisando] = useState(false);
  const [erro, setErro] = useState('');
  const [guide, setGuide] = useState<any>(null);
  const [plans, setPlans] = useState<ModulePlan[]>([]);
  const [telas, setTelas] = useState<any[]>([]);
  const [session, setSession] = useState<SessionState | null>(null);
  const [historico, setHistorico] = useState<any[]>([]);
  const pollRef = useRef<number | null>(null);
  const logRef = useRef<HTMLDivElement>(null);

  const executando = session && ['na-fila', 'executando'].includes(session.status);
  const checklist = session?.checklist;

  const loadHistorico = useCallback(async () => {
    try {
      const r = await fetch(`${BACKEND}/api/historico`);
      const d = await r.json();
      setHistorico(d.historico || []);
    } catch { setHistorico([]); }
  }, []);

  const checkBackend = useCallback(async () => {
    try {
      const r = await fetch(`${BACKEND}/health`);
      setBackendOk(r.ok);
    } catch { setBackendOk(false); }
  }, []);

  useEffect(() => { checkBackend(); loadHistorico(); }, [checkBackend, loadHistorico]);
  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }); }, [session?.log.length]);

  const analisar = async () => {
    setErro(''); setAnalisando(true); setSession(null);
    try {
      const r = await fetch(`${BACKEND}/api/pipeline/analyze`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, titulo, headed, loginWaitSeconds: loginWait, plataforma, assistente: { nome: assistantName, genero: assistantGender } }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.erro || 'Falha na varredura.');
      setGuide(data.guide); setPlans(data.plans); setTelas(data.telas || []);
    } catch (e: any) {
      setErro(e.message || 'Não consegui falar com o motor de tutoriais.');
      checkBackend();
    } finally { setAnalisando(false); }
  };

  const executar = async () => {
    setErro('');
    try {
      const r = await fetch(`${BACKEND}/api/pipeline/run`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, titulo, guide, plans, headed, loginWaitSeconds: loginWait, maxVideos, plataforma, assistente: { nome: assistantName, genero: assistantGender } }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.erro || 'Falha ao iniciar.');
      setSession(data);
      if (pollRef.current) window.clearInterval(pollRef.current);
      pollRef.current = window.setInterval(async () => {
        try {
          const rr = await fetch(`${BACKEND}/api/sessions/${data.id}`);
          const ss = await rr.json();
          setSession(ss);
          if (['concluido', 'erro', 'interrompido'].includes(ss.status)) loadHistorico();
          if (['concluido', 'erro', 'interrompido'].includes(ss.status) && pollRef.current) {
            window.clearInterval(pollRef.current);
          }
        } catch { /* mantém tentando */ }
      }, 1500);
    } catch (e: any) { setErro(e.message); }
  };

  const parar = async () => {
    if (!session) return;
    await fetch(`${BACKEND}/api/sessions/${session.id}/stop`, { method: 'POST' }).catch(() => {});
  };

  const updateAction = (pi: number, ai: number, patch: Partial<PlanAction> | null) => {
    setPlans((prev) => prev.map((p, i) => i !== pi ? p : {
      ...p,
      actions: patch === null
        ? p.actions.filter((_, j) => j !== ai)
        : p.actions.map((a, j) => (j === ai ? { ...a, ...patch } : a)),
    }));
  };

  const salvarNoPortal = () => {
    if (!guide) return;
    onImportGuide({
      id: Date.now().toString(),
      sistema: guide.sistema,
      url,
      assistantName: guide.assistente?.nome || `${guide.sistema} AI`,
      assistantGender: identityFromGuide(guide).genero,
      supplementaryText: '',
      json: guide,
    });
  };


  return (
    <div style={{ padding: '18px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div>
        <h3 style={{ margin: '0 0 6px', color: '#fff', fontSize: '1rem' }}>
          <i className="fas fa-robot" style={{ color: '#2563EB', marginRight: 8 }} />
          Automático — o sistema faz tudo sozinho
        </h3>
        <p style={{ margin: 0, color: '#CBD5E1', fontSize: '0.76rem', lineHeight: 1.6 }}>
          Informe a URL do seu software e aperte o botão. A ordem é: 1) varrer o sistema e construir a
          base completa; 2) gerar o assistente em JSON; 3) gerar o manual em PDF; e só por último
          4) gravar os vídeos em partes — um por módulo — com roteiro e legenda saindo da base já pronta.
          No fim, o pacote completo para entregar aos seus clientes.
        </p>
      </div>

      {backendOk === false && (
        <div style={{ background: 'rgba(255,170,0,0.1)', border: '1px solid rgba(255,170,0,0.4)', borderRadius: 10, padding: 14, color: '#ffd28a', fontSize: '0.76rem', lineHeight: 1.7 }}>
          <strong>O motor automático ainda não está ligado.</strong> Ele roda no seu computador, junto do portal:
          <br />1. Abra um terminal na pasta do projeto (<code>modulo-assistente</code>).
          <br />2. Rode <code>npm install</code> e depois <code>npx playwright install chromium</code> (só na primeira vez).
          <br />3. Rode <code>npm run server</code> e deixe esse terminal aberto.
          <br />4. Volte aqui e clique em “Verificar de novo”. O modo manual continua funcionando sem isso.
          <div style={{ marginTop: 10 }}>
            <button style={smallBtn} onClick={checkBackend}>Verificar de novo</button>
          </div>
        </div>
      )}
      {backendOk && (
        <div style={{ color: '#7ee2a8', fontSize: '0.72rem', fontWeight: 700 }}>
          ● Motor automático ligado em {BACKEND}
        </div>
      )}



      <AssistantIdentityPicker nome={assistantName} genero={assistantGender} onChange={onAssistantIdentity} />

      <div>
        <div style={{ color: '#CBD5E1', fontSize: '0.7rem', fontWeight: 700, marginBottom: 8 }}>
          PLATAFORMA DO SISTEMA-ALVO
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {PLATAFORMAS.map((p) => (
            <button key={p.id} onClick={() => setPlataforma(p.id)} style={{
              background: plataforma === p.id ? 'linear-gradient(135deg,#2563EB,#38BDF8)' : 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.14)', color: '#fff', borderRadius: 20,
              padding: '7px 14px', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer',
              opacity: p.disponivel ? 1 : 0.75,
            }}>
              {p.nome}{p.disponivel ? '' : ' · próxima etapa'}
            </button>
          ))}
        </div>
        <p style={{ color: plataformaAtual.disponivel ? '#7ee2a8' : '#ffd28a', fontSize: '0.72rem', margin: '9px 0 0', lineHeight: 1.6 }}>
          {plataformaAtual.info}
          {' '}O pacote gerado (JSON, manual PDF, vídeos em partes e legendas) tem o mesmo formato em qualquer plataforma — só muda o adaptador que explora, executa e grava.
        </p>
      </div>

      <ol style={{ display: 'flex', gap: 8, flexWrap: 'wrap', listStyle: 'none', margin: 0, padding: 0 }}>
        {[
          { n: 1, label: 'Varrer o sistema e construir a base', done: !!guide, doing: analisando },
          { n: 2, label: 'Assistente em JSON', done: !!guide, doing: analisando },
          { n: 3, label: 'Manual em PDF', done: !!checklist?.manualPdf, doing: !!executando && !checklist?.manualPdf },
          { n: 4, label: 'Vídeos em partes (um por módulo)', done: !!checklist?.videos.length && session?.status === 'concluido', doing: !!executando && !!checklist?.manualPdf },
          { n: 5, label: 'Pacote de entrega (.zip)', done: !!checklist?.pacote, doing: false },
        ].map((st) => (
          <li key={st.n} style={{
            background: st.done ? 'rgba(6,214,160,0.14)' : st.doing ? 'rgba(37,99,235,0.2)' : 'rgba(255,255,255,0.04)',
            border: `1px solid ${st.done ? 'rgba(6,214,160,0.5)' : st.doing ? 'rgba(37,99,235,0.6)' : 'rgba(255,255,255,0.1)'}`,
            color: st.done ? '#7ee2a8' : '#d8d8de', borderRadius: 20, padding: '6px 13px',
            fontSize: '0.7rem', fontWeight: 800,
          }}>
            {st.done ? '✓' : st.doing ? '⏳' : st.n} {st.label}
          </li>
        ))}
      </ol>

      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
        <label style={{ color: '#CBD5E1', fontSize: '0.7rem', fontWeight: 700 }}>
          URL DO SEU SOFTWARE (WEB)
          <input style={{ ...inputStyle, marginTop: 6 }} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://localhost:3000 ou https://sistema.do.cliente" />
        </label>
        <label style={{ color: '#CBD5E1', fontSize: '0.7rem', fontWeight: 700 }}>
          NOME DO SISTEMA (OPCIONAL)
          <input style={{ ...inputStyle, marginTop: 6 }} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ex.: Minha Loja ERP" />
        </label>
      </div>

      <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'center', color: '#CBD5E1', fontSize: '0.74rem' }}>
        <label style={{ display: 'flex', gap: 7, alignItems: 'center', cursor: 'pointer' }}>
          <input type="checkbox" checked={headed} onChange={(e) => setHeaded(e.target.checked)} />
          Mostrar a janela do navegador (recomendado p/ login manual)
        </label>
        <label style={{ display: 'flex', gap: 7, alignItems: 'center' }}>
          Pausa p/ login (segundos):
          <input type="number" min={0} max={300} value={loginWait} onChange={(e) => setLoginWait(Number(e.target.value))}
            style={{ ...inputStyle, width: 70, padding: '6px 8px' }} />
        </label>
        <label style={{ display: 'flex', gap: 7, alignItems: 'center' }}>
          Vídeos (módulos):
          <input type="number" min={1} max={20} value={maxVideos} onChange={(e) => setMaxVideos(Number(e.target.value))}
            style={{ ...inputStyle, width: 60, padding: '6px 8px' }} />
        </label>
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button style={btn('linear-gradient(135deg,#2563EB,#38BDF8)')} disabled={!backendOk || analisando || !!executando || !plataformaAtual.disponivel} onClick={analisar}>
          {analisando ? 'Varrendo o sistema…' : 'Etapas 1–2) Varrer sistema, gerar base + assistente JSON'}
        </button>
        {plans.length > 0 && (
          <button style={btn('linear-gradient(135deg,#2563EB,#38BDF8)')} disabled={!!executando} onClick={executar}>
            2) Gravar vídeos + manual PDF + pacote
          </button>
        )}
        {executando && <button style={btn('#c0392b')} onClick={parar}>Parar</button>}
      </div>

      {erro && <div style={{ color: '#ff8fa3', fontSize: '0.76rem', fontWeight: 700 }}>{erro}</div>}

      {guide && (
        <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.09)', borderRadius: 12, padding: 16 }}>
          <div style={{ color: '#fff', fontWeight: 800, fontSize: '0.85rem', marginBottom: 8 }}>
            Varredura concluída — {guide.sistema}: {telas.length} tela(s), {guide.modulos.length} módulo(s), {guide.faq.length} FAQs, {guide.fluxos.length} fluxos
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            {telas.map((t, i) => (
              <span key={i} style={{ background: 'rgba(37,99,235,0.16)', color: '#7DD3FC', borderRadius: 20, padding: '4px 11px', fontSize: '0.68rem', fontWeight: 700 }}>
                {t.rotulo} · {t.botoes} botões · {t.campos} campos
              </span>
            ))}
          </div>
          <button style={smallBtn} onClick={salvarNoPortal}>
            <i className="fas fa-floppy-disk" style={{ marginRight: 6 }} />Salvar assistente gerado no portal
          </button>

          <h4 style={{ color: '#fff', fontSize: '0.8rem', margin: '18px 0 4px' }}>Revise os planos de vídeo antes de gravar</h4>
          <p style={{ color: '#CBD5E1', fontSize: '0.72rem', margin: '0 0 12px', lineHeight: 1.6 }}>
            Remova passos que não quiser. Passos em vermelho são ações sensíveis (excluir, pagar, enviar…) e
            ficam <strong>bloqueados</strong> — só executam se você marcar “confirmo” em cada um.
          </p>
          {plans.map((plan, pi) => (
            <details key={pi} open={pi === 0} style={{ marginBottom: 10, background: 'rgba(0,0,0,0.25)', borderRadius: 10, padding: '10px 14px' }}>
              <summary style={{ color: '#fff', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer' }}>
                🎬 {plan.titulo} — {plan.actions.length} passos
              </summary>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 10 }}>
                {plan.actions.map((a, ai) => (
                  <div key={a.id} style={{
                    display: 'flex', gap: 9, alignItems: 'flex-start',
                    background: a.bloqueada ? 'rgba(255,60,90,0.1)' : 'rgba(255,255,255,0.03)',
                    border: `1px solid ${a.bloqueada ? 'rgba(255,60,90,0.45)' : 'rgba(255,255,255,0.07)'}`,
                    borderRadius: 8, padding: '8px 11px',
                  }}>
                    <span style={{ color: '#2563EB', fontWeight: 800, fontSize: '0.68rem', minWidth: 58, textTransform: 'uppercase' }}>{a.tipo}</span>
                    <div style={{ flex: 1 }}>
                      <input value={a.explicacao} onChange={(e) => updateAction(pi, ai, { explicacao: e.target.value })}
                        style={{ ...inputStyle, padding: '6px 9px', fontSize: '0.72rem' }} />
                      {a.alvo && <div style={{ color: '#94A3B8', fontSize: '0.66rem', marginTop: 4 }}>Alvo: {a.alvo}</div>}
                      {a.bloqueada && (
                        <label style={{ display: 'flex', gap: 6, alignItems: 'center', color: '#ff8fa3', fontSize: '0.7rem', fontWeight: 700, marginTop: 6, cursor: 'pointer' }}>
                          <input type="checkbox" checked={a.confirmada} onChange={(e) => updateAction(pi, ai, { confirmada: e.target.checked })} />
                          Ação sensível bloqueada — confirmo executar mesmo assim
                        </label>
                      )}
                    </div>
                    <button style={smallBtn} title="Remover passo" onClick={() => updateAction(pi, ai, null)}>✕</button>
                  </div>
                ))}
              </div>
            </details>
          ))}
        </div>
      )}

      {session && (
        <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.09)', borderRadius: 12, padding: 16 }}>
          <div style={{ color: '#fff', fontWeight: 800, fontSize: '0.85rem', marginBottom: 10 }}>
            {session.status === 'concluido' ? '✅ Pacote pronto para entregar ao cliente'
              : session.status === 'erro' ? '❌ Algo deu errado'
              : '⏳ Gerando o pacote… (o agente está navegando e gravando sozinho)'}
          </div>

          {checklist && (
            <ul style={{ color: '#d8d8de', fontSize: '0.76rem', lineHeight: 1.9, margin: '0 0 12px', paddingLeft: 18 }}>
              <li>{checklist.assistenteJson ? '✓' : '…'} 1–2. Base varrida + assistente em JSON</li>
              <li>{checklist.manualPdf ? '✓' : '…'} 3. Manual completo em PDF</li>
              <li>{checklist.videos.length ? '✓' : '…'} 4. Vídeos em partes, um por módulo{checklist.videos.length ? `: ${checklist.videos.map((v) => `${v.modulo} (${v.duracaoSegundos}s)`).join(', ')}` : ''}</li>
              <li>{checklist.legendas ? '✓' : '…'} Legenda .srt de cada vídeo + .vtt + roteiro .txt — legenda queimada e narração por voz no MP4 (voz do avatar; sem voz disponível, avisa no log)</li>
              <li>{checklist.relatorioMudancas ? '✓' : '…'} Relatório do que mudou desde a última varredura{session.mudancas ? (session.mudancas.semMudancas ? ' (sem mudanças)' : ` — regravar: ${session.mudancas.videosParaRegravar.join(', ') || 'nenhum'}`) : ''}</li>
              <li>{checklist.paginaCliente ? '✓' : '…'} Página do cliente (pagina-cliente/index.html: vídeos + manual + chat)</li>
              <li>{checklist.pacote ? '✓' : '…'} 5. Pacote .zip com tudo junto</li>
            </ul>
          )}

          {session.arquivos.length > 0 && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
              {session.arquivos.map((key) => (
                <a key={key} href={`${BACKEND}/api/sessions/${session.id}/files/${key}`} download
                  style={{ ...smallBtn, textDecoration: 'none', display: 'inline-block', background: key === 'pacote' ? 'linear-gradient(135deg,#2563EB,#38BDF8)' : smallBtn.background }}>
                  ⬇ {session.fileNames[key] || key}{fmtSize(session.tamanhos[key])}
                </a>
              ))}
            </div>
          )}

          {session.arquivos.filter((k) => k.startsWith('video_') && !k.endsWith('_mp4')).map((key) => (
            <div key={key} style={{ marginBottom: 12 }}>
              <div style={{ color: '#CBD5E1', fontSize: '0.7rem', fontWeight: 700, marginBottom: 6 }}>{session.fileNames[key]}</div>
              <video controls style={{ width: '100%', maxWidth: 760, borderRadius: 10, background: '#000' }}
                src={`${BACKEND}/api/sessions/${session.id}/files/${key}`} />
            </div>
          ))}

          <div ref={logRef} style={{
            background: '#07070c', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10,
            padding: 12, maxHeight: 260, overflowY: 'auto', fontFamily: 'monospace',
            fontSize: '0.68rem', color: '#9fe8b1', lineHeight: 1.7, whiteSpace: 'pre-wrap',
          }}>
            {session.log.join('\n') || 'Iniciando…'}
          </div>
          {session.erro && <div style={{ color: '#ff8fa3', fontSize: '0.76rem', marginTop: 10 }}>{session.erro}</div>}
        </div>
      )}

      {historico.length > 0 && (
        <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.09)', borderRadius: 12, padding: 16 }}>
          <div style={{ color: '#fff', fontWeight: 800, fontSize: '0.85rem', marginBottom: 10 }}>
            🕘 Histórico de versões por sistema
          </div>
          {historico.slice(0, 10).map((h) => (
            <div key={h.id} style={{ borderTop: '1px solid rgba(255,255,255,0.07)', padding: '10px 0' }}>
              <div style={{ color: '#F1F5F9', fontSize: '0.78rem', fontWeight: 700 }}>
                {h.sistema} <span style={{ color: '#94A3B8', fontWeight: 400 }}>
                  · {new Date(h.geradoEm).toLocaleString('pt-BR')} · {h.plataforma} · assistente {h.assistente}
                  {h.videos?.length ? ` · ${h.videos.length} vídeo(s)` : ''}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                {(h.arquivos || []).filter((k: string) => ['pacote', 'manualPdf', 'guiaJson', 'paginaCliente', 'relatorioMudancas'].includes(k)).map((key: string) => (
                  <a key={key} href={`${BACKEND}/api/historico/${h.id}/files/${key}`} download
                    style={{ ...smallBtn, textDecoration: 'none', display: 'inline-block' }}>
                    ⬇ {h.fileNames?.[key] || key}
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <p style={{ color: '#94A3B8', fontSize: '0.7rem', lineHeight: 1.7, margin: 0 }}>
        Segurança: o agente só navega em sistemas web que você indicar; nenhuma senha é pedida ou guardada
        (login é manual na janela visível); ações de excluir/pagar/enviar ficam bloqueadas sem sua confirmação.
        Todo vídeo sai com legenda .srt (tempos por passo, para gerar o áudio depois num editor), .vtt e roteiro de narração .txt, incluídos no pacote .zip e com download individual acima; legenda também queimada no vídeo WebM, com cópia MP4 quando o ffmpeg está instalado.
        O portal em si roda em qualquer plataforma por ser web. Experimente com a página de demonstração: <code>{BACKEND}/demo</code>.
      </p>
    </div>
  );
}
