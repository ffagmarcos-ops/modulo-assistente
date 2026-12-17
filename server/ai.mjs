/* ==========================================================================
   IA OPCIONAL (varredura/legendas/FAQs mais inteligentes)
   --------------------------------------------------------------------------
   Desligada por padrão: sem AI_API_KEY no .env, o Guia usa as regras
   atuais e nada muda. Com a chave do MARCOS, usa:
   - AI_PROVIDER=openai  -> API compatível com OpenAI (AI_BASE_URL/AI_MODEL)
   - AI_PROVIDER=gemini  -> Google Gemini (AI_MODEL, ex.: gemini-2.0-flash)
   Custo aproximado com modelo pequeno: centavos de dólar por varredura.
   A chave NUNCA fica no código nem no Git — só no .env local.
   Qualquer erro (chave inválida, rede, resposta estranha) volta para as
   regras, sem quebrar o pipeline.
   ========================================================================== */

export function aiStatus() {
  return {
    ativa: !!process.env.AI_API_KEY,
    provedor: process.env.AI_PROVIDER || 'openai',
    modelo: process.env.AI_MODEL || ((process.env.AI_PROVIDER === 'gemini') ? 'gemini-2.0-flash' : 'gpt-4o-mini'),
  };
}

async function callAi(prompt) {
  const key = process.env.AI_API_KEY;
  if (!key) return null;
  const provider = process.env.AI_PROVIDER || 'openai';
  try {
    if (provider === 'gemini') {
      const model = process.env.AI_MODEL || 'gemini-2.0-flash';
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(30000),
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.4 },
          }),
        },
      );
      if (!resp.ok) throw new Error(`Gemini HTTP ${resp.status}`);
      const data = await resp.json();
      return data.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || null;
    }
    const base = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
    const resp = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(30000),
      body: JSON.stringify({
        model: process.env.AI_MODEL || 'gpt-4o-mini',
        temperature: 0.4,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'Você escreve tutoriais de software em português brasileiro, claros e amigáveis. Responda só JSON válido.' },
          { role: 'user', content: prompt },
        ],
      }),
    });
    if (!resp.ok) throw new Error(`IA HTTP ${resp.status}`);
    const data = await resp.json();
    return data.choices?.[0]?.message?.content || null;
  } catch (e) {
    console.warn(`[ia] Falha na chamada (${e.message}) — seguindo pelas regras.`);
    return null;
  }
}

/* Enriquece a base gerada pelas regras: descrições/legendas mais naturais
   e FAQs melhores, SEM inventar telas/botões que não existem na base.
   Retorna o guide (enriquecido ou original). */
export async function enrichGuideWithAi(guide, log = () => {}) {
  if (!process.env.AI_API_KEY) return guide;
  const resumo = guide.modulos.map((m) => ({
    nome: m.nome,
    campos: m.telas[0].campos.map((c) => c.nome),
    botoes: m.telas[0].botoes.map((b) => b.nome),
    passos: m.telas[0].passos,
  }));
  const prompt = `Sistema: ${guide.sistema}. Assistente: ${guide.assistente?.nome || 'Assistente'}.
Módulos reais encontrados na varredura (NÃO invente telas, campos ou botões fora desta lista):
${JSON.stringify(resumo, null, 1)}

Reescreva em português natural e acolhedor, para usuários leigos:
1. Para cada módulo: "descricao" (1-2 frases) e "passos" (mesma quantidade ou até 2 a mais, frases curtas de tutorial falado, mantendo os nomes de botões/campos entre aspas simples quando forem clicáveis).
2. "faq": 2 a 3 perguntas frequentes por módulo com respostas úteis baseadas só nos dados acima.
Responda JSON: {"modulos":[{"nome":"...","descricao":"...","passos":["..."]}],"faq":[{"pergunta":"...","resposta":"..."}]}`;
  const raw = await callAi(prompt);
  if (!raw) { log('IA configurada mas não respondeu — base mantida pelas regras.'); return guide; }
  try {
    const data = JSON.parse(raw.replace(/^```json\s*|\s*```$/g, ''));
    let tocados = 0;
    for (const m of guide.modulos) {
      const novo = (data.modulos || []).find((x) => x.nome === m.nome);
      if (!novo) continue;
      if (novo.descricao) m.descricao = String(novo.descricao);
      if (Array.isArray(novo.passos) && novo.passos.length) {
        m.telas[0].passos = novo.passos.map(String).slice(0, 8);
      }
      tocados++;
    }
    if (Array.isArray(data.faq) && data.faq.length) {
      guide.faq = data.faq.filter((f) => f.pergunta && f.resposta).slice(0, 40);
    }
    guide.geradoPor = `${guide.geradoPor} + textos enriquecidos por IA (${aiStatus().provedor}/${aiStatus().modelo})`;
    log(`IA enriqueceu ${tocados} módulo(s): descrições, passos/legendas e FAQs mais naturais.`);
  } catch {
    log('Resposta da IA não veio em JSON válido — base mantida pelas regras.');
  }
  return guide;
}
