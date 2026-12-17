import React, { useEffect, useMemo, useState } from 'react';

/* ==========================================================================
   EDITOR DE MÓDULOS E FAQs + PERGUNTAS SEM RESPOSTA
   --------------------------------------------------------------------------
   CRUD visual sobre o generatedJson do assistente ativo:
   - Módulos (generatedJson.modulos): nome, descrição, objetivo, passos e
     erros comuns da tela principal.
   - FAQs (generatedJson.faq): pergunta e resposta.
   - Perguntas que o chat não soube responder (localStorage), para virar FAQ.
   Toda alteração chama onChange(novoJson), que salva no estado e no
   repositório do navegador (saved_assistants_repository).
   ========================================================================== */

interface Props {
  generatedJson: any;
  assistantKey: string; // URL do assistente ativo (chave do repositório)
  onChange: (novoJson: any) => void;
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  backgroundColor: '#060C18',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: '8px',
  padding: '9px 12px',
  color: '#fff',
  fontSize: '0.78rem',
  outline: 'none',
  fontFamily: 'inherit',
};

const labelStyle: React.CSSProperties = {
  fontSize: '0.66rem',
  fontWeight: 800,
  color: '#94A3B8',
  letterSpacing: '0.05em',
  display: 'block',
  marginBottom: '5px',
};

const smallBtn: React.CSSProperties = {
  background: 'rgba(255,255,255,0.05)',
  border: '1px solid rgba(255,255,255,0.12)',
  color: '#fff',
  borderRadius: '6px',
  padding: '5px 9px',
  fontSize: '0.68rem',
  fontWeight: 700,
  cursor: 'pointer',
};

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || `modulo_${Date.now()}`
  );
}

export function unansweredStorageKey(assistantKey: string): string {
  return `unanswered_questions::${assistantKey || 'sem-assistente'}`;
}

export function KnowledgeEditor({ generatedJson, assistantKey, onChange }: Props) {
  const [section, setSection] = useState<'modulos' | 'faq' | 'sem-resposta'>('modulos');
  const [search, setSearch] = useState('');
  const [selectedModule, setSelectedModule] = useState(0);
  const [selectedFaq, setSelectedFaq] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const [unanswered, setUnanswered] = useState<{ pergunta: string; data: string }[]>([]);
  const [answers, setAnswers] = useState<Record<number, string>>({});

  const modulos: any[] = generatedJson?.modulos || [];
  const faqs: any[] = generatedJson?.faq || [];

  useEffect(() => {
    try {
      const raw = localStorage.getItem(unansweredStorageKey(assistantKey));
      setUnanswered(raw ? JSON.parse(raw) : []);
    } catch {
      setUnanswered([]);
    }
  }, [assistantKey, section]);

  const persistUnanswered = (list: { pergunta: string; data: string }[]) => {
    setUnanswered(list);
    try {
      localStorage.setItem(unansweredStorageKey(assistantKey), JSON.stringify(list));
    } catch {
      /* localStorage cheio/indisponível: mantém só em memória */
    }
  };

  const clone = () => JSON.parse(JSON.stringify(generatedJson));

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3500);
  };

  /* ---------------- Módulos ---------------- */
  const filteredModules = useMemo(
    () =>
      modulos
        .map((m, i) => ({ m, i }))
        .filter(({ m }) => m.nome.toLowerCase().includes(search.toLowerCase())),
    [modulos, search]
  );
  const currentModule = modulos[selectedModule];

  const updateModule = (patch: Record<string, any>) => {
    const data = clone();
    data.modulos[selectedModule] = { ...data.modulos[selectedModule], ...patch };
    onChange(data);
  };

  const updateModuleScreen = (patch: Record<string, any>) => {
    const data = clone();
    const mod = data.modulos[selectedModule];
    if (!Array.isArray(mod.telas) || mod.telas.length === 0) {
      mod.telas = [{ id: `${mod.id}_principal`, nome: `Painel de ${mod.nome}`, descricao: '', quando_utilizar: '', campos: [], botoes: [], passos: [], erros_comuns: [] }];
    }
    mod.telas[0] = { ...mod.telas[0], ...patch };
    onChange(data);
  };

  const addModule = () => {
    const data = clone();
    const nome = 'Novo Módulo';
    data.modulos = [
      ...(data.modulos || []),
      {
        id: slugify(`${nome}_${Date.now()}`),
        nome,
        descricao: 'Descreva para que serve este módulo.',
        objetivo: 'Descreva o objetivo principal.',
        telas: [
          {
            id: `novo_modulo_principal_${Date.now()}`,
            nome: 'Painel do Novo Módulo',
            descricao: '',
            quando_utilizar: '',
            campos: [],
            botoes: [],
            passos: ['Acesse a tela pelo menu lateral.'],
            erros_comuns: [],
          },
        ],
      },
    ];
    onChange(data);
    setSelectedModule(data.modulos.length - 1);
    setSearch('');
    flash('Módulo criado. Edite o nome, a descrição e os passos ao lado.');
  };

  const deleteModule = () => {
    if (!currentModule) return;
    if (!window.confirm(`Excluir o módulo "${currentModule.nome}" da base do assistente?`)) return;
    const data = clone();
    data.modulos.splice(selectedModule, 1);
    onChange(data);
    setSelectedModule(0);
    flash('Módulo excluído.');
  };

  /* ---------------- FAQs ---------------- */
  const filteredFaqs = useMemo(
    () =>
      faqs
        .map((f, i) => ({ f, i }))
        .filter(
          ({ f }) =>
            f.pergunta.toLowerCase().includes(search.toLowerCase()) ||
            f.resposta.toLowerCase().includes(search.toLowerCase())
        )
        .slice(0, 60),
    [faqs, search]
  );

  const updateFaq = (index: number, patch: Record<string, any>) => {
    const data = clone();
    data.faq[index] = { ...data.faq[index], ...patch };
    onChange(data);
  };

  const addFaq = (pergunta = 'Nova pergunta?', resposta = 'Escreva a resposta aqui.') => {
    const data = clone();
    data.faq = [{ pergunta, resposta }, ...(data.faq || [])];
    onChange(data);
    setSelectedFaq(0);
    setSearch('');
    return data;
  };

  const deleteFaq = (index: number) => {
    if (!window.confirm('Excluir esta pergunta da base?')) return;
    const data = clone();
    data.faq.splice(index, 1);
    onChange(data);
    setSelectedFaq(null);
    flash('FAQ excluída.');
  };

  const convertUnanswered = (index: number) => {
    const item = unanswered[index];
    const resposta = (answers[index] || '').trim();
    if (!item || !resposta) {
      flash('Escreva a resposta antes de transformar em FAQ.');
      return;
    }
    addFaq(item.pergunta, resposta);
    persistUnanswered(unanswered.filter((_, i) => i !== index));
    setSection('faq');
    flash('Pergunta virou FAQ e já está valendo no chat.');
  };

  const sectionBtn = (id: typeof section, label: string, icon: string) => (
    <button
      onClick={() => {
        setSection(id);
        setSearch('');
      }}
      style={{
        padding: '8px 14px',
        borderRadius: '8px',
        border: `1px solid ${section === id ? '#2563EB' : 'rgba(255,255,255,0.1)'}`,
        background: section === id ? 'rgba(37,99,235,0.18)' : 'rgba(255,255,255,0.03)',
        color: section === id ? '#fff' : 'rgba(255,255,255,0.55)',
        fontSize: '0.72rem',
        fontWeight: 800,
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
      }}
    >
      <i className={`fas ${icon}`}></i> {label}
    </button>
  );

  return (
    <div style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div>
        <h4 style={{ fontSize: '0.92rem', color: '#fff', fontWeight: 900, margin: 0 }}>✏️ Editor da Base de Conhecimento</h4>
        <p style={{ fontSize: '0.72rem', color: '#94A3B8', marginTop: '5px', lineHeight: 1.55 }}>
          Edite módulos e perguntas frequentes direto na tela — sem depender da varredura. Tudo é salvo
          automaticamente no assistente ativo e já vale no chat, no podcast e no treinamento.
        </p>
      </div>

      {notice && (
        <div style={{ background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.4)', borderRadius: '8px', padding: '9px 14px', fontSize: '0.74rem', color: '#6ee7b7' }}>
          ✅ {notice}
        </div>
      )}

      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
        {sectionBtn('modulos', `Módulos (${modulos.length})`, 'fa-layer-group')}
        {sectionBtn('faq', `FAQs (${faqs.length})`, 'fa-circle-question')}
        {sectionBtn('sem-resposta', `Perguntas sem resposta (${unanswered.length})`, 'fa-inbox')}
        {section !== 'sem-resposta' && (
          <input
            style={{ ...inputStyle, width: '240px', marginLeft: 'auto' }}
            placeholder="Buscar..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        )}
      </div>

      {section === 'modulos' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(200px, 1fr) minmax(0, 2fr)', gap: '14px', alignItems: 'start' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '520px', overflowY: 'auto', paddingRight: '2px' }}>
            <button className="btn btn-primary" onClick={addModule} style={{ justifyContent: 'center' }}>
              <i className="fas fa-plus"></i> Novo módulo
            </button>
            {filteredModules.map(({ m, i }) => (
              <button
                key={`${m.id}-${i}`}
                onClick={() => setSelectedModule(i)}
                style={{
                  textAlign: 'left',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: `1px solid ${i === selectedModule ? '#2563EB' : 'rgba(255,255,255,0.07)'}`,
                  background: i === selectedModule ? 'rgba(37,99,235,0.15)' : 'rgba(255,255,255,0.02)',
                  color: '#fff',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {m.nome}
              </button>
            ))}
            {filteredModules.length === 0 && (
              <p style={{ fontSize: '0.72rem', color: '#94A3B8' }}>Nenhum módulo encontrado.</p>
            )}
          </div>

          {currentModule ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '10px', padding: '16px' }}>
              <div>
                <label style={labelStyle}>NOME DO MÓDULO</label>
                <input style={inputStyle} value={currentModule.nome} onChange={(e) => updateModule({ nome: e.target.value })} />
              </div>
              <div>
                <label style={labelStyle}>DESCRIÇÃO (O QUE É)</label>
                <textarea style={{ ...inputStyle, resize: 'vertical' }} rows={2} value={currentModule.descricao || ''} onChange={(e) => updateModule({ descricao: e.target.value })} />
              </div>
              <div>
                <label style={labelStyle}>OBJETIVO</label>
                <textarea style={{ ...inputStyle, resize: 'vertical' }} rows={2} value={currentModule.objetivo || ''} onChange={(e) => updateModule({ objetivo: e.target.value })} />
              </div>
              <div>
                <label style={labelStyle}>PASSO A PASSO DA TELA (UM PASSO POR LINHA)</label>
                <textarea
                  style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.5 }}
                  rows={6}
                  value={(currentModule.telas?.[0]?.passos || []).join('\n')}
                  onChange={(e) => updateModuleScreen({ passos: e.target.value.split('\n') })}
                />
              </div>
              <div>
                <label style={labelStyle}>ERROS COMUNS (UM POR LINHA)</label>
                <textarea
                  style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.5 }}
                  rows={3}
                  value={(currentModule.telas?.[0]?.erros_comuns || []).join('\n')}
                  onChange={(e) => updateModuleScreen({ erros_comuns: e.target.value.split('\n') })}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.66rem', color: '#94A3B8' }}>Salvo automaticamente ✓</span>
                <button className="btn btn-danger" onClick={deleteModule}>
                  <i className="fas fa-trash"></i> Excluir módulo
                </button>
              </div>
            </div>
          ) : (
            <p style={{ fontSize: '0.76rem', color: '#94A3B8' }}>Nenhum módulo na base. Clique em “Novo módulo” para criar o primeiro.</p>
          )}
        </div>
      )}

      {section === 'faq' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div>
            <button className="btn btn-primary" onClick={() => addFaq()}>
              <i className="fas fa-plus"></i> Nova FAQ
            </button>
            <span style={{ fontSize: '0.66rem', color: '#94A3B8', marginLeft: '10px' }}>
              Mostrando até 60 resultados — use a busca para encontrar uma pergunta específica.
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '540px', overflowY: 'auto', paddingRight: '2px' }}>
            {filteredFaqs.map(({ f, i }) => (
              <div key={i} style={{ border: '1px solid rgba(255,255,255,0.08)', borderRadius: '10px', background: 'rgba(255,255,255,0.02)', padding: '12px 14px' }}>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <button
                    onClick={() => setSelectedFaq(selectedFaq === i ? null : i)}
                    style={{ flex: 1, textAlign: 'left', background: 'transparent', border: 'none', color: '#fff', fontSize: '0.78rem', fontWeight: 700, cursor: 'pointer', padding: 0 }}
                  >
                    {selectedFaq === i ? '▾' : '▸'} {f.pergunta}
                  </button>
                  <button style={{ ...smallBtn, color: '#fca5a5' }} onClick={() => deleteFaq(i)}>
                    Excluir
                  </button>
                </div>
                {selectedFaq === i && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '12px' }}>
                    <div>
                      <label style={labelStyle}>PERGUNTA</label>
                      <input style={inputStyle} value={f.pergunta} onChange={(e) => updateFaq(i, { pergunta: e.target.value })} />
                    </div>
                    <div>
                      <label style={labelStyle}>RESPOSTA</label>
                      <textarea style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.5 }} rows={4} value={f.resposta} onChange={(e) => updateFaq(i, { resposta: e.target.value })} />
                    </div>
                    <span style={{ fontSize: '0.66rem', color: '#94A3B8' }}>Salvo automaticamente ✓</span>
                  </div>
                )}
              </div>
            ))}
            {filteredFaqs.length === 0 && <p style={{ fontSize: '0.74rem', color: '#94A3B8' }}>Nenhuma FAQ encontrada.</p>}
          </div>
        </div>
      )}

      {section === 'sem-resposta' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <p style={{ fontSize: '0.74rem', color: '#94A3B8', lineHeight: 1.55, margin: 0 }}>
            Quando alguém pergunta algo no chat e o assistente não encontra resposta, a pergunta cai aqui.
            Escreva a resposta e transforme em FAQ — da próxima vez ele já sabe responder.
          </p>
          {unanswered.length === 0 && (
            <p style={{ fontSize: '0.78rem', color: '#6ee7b7' }}>🎉 Nenhuma pergunta sem resposta por enquanto.</p>
          )}
          {unanswered.map((item, i) => (
            <div key={`${item.data}-${i}`} style={{ border: '1px solid rgba(245,158,11,0.3)', borderRadius: '10px', background: 'rgba(245,158,11,0.05)', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '9px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                <strong style={{ fontSize: '0.8rem', color: '#fff' }}>❓ {item.pergunta}</strong>
                <span style={{ fontSize: '0.66rem', color: '#94A3B8' }}>{new Date(item.data).toLocaleString('pt-BR')}</span>
              </div>
              <textarea
                style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.5 }}
                rows={2}
                placeholder="Escreva a resposta que o assistente deve dar..."
                value={answers[i] || ''}
                onChange={(e) => setAnswers((prev) => ({ ...prev, [i]: e.target.value }))}
              />
              <div style={{ display: 'flex', gap: '8px' }}>
                <button className="btn btn-success" onClick={() => convertUnanswered(i)}>
                  <i className="fas fa-check"></i> Transformar em FAQ
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={() => persistUnanswered(unanswered.filter((_, idx) => idx !== i))}
                >
                  Descartar
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
