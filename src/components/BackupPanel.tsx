import { useRef, useState } from 'react';

/* ==========================================================================
   BACKUP — EXPORTAR / IMPORTAR ASSISTENTES
   --------------------------------------------------------------------------
   Exporta o assistente ativo ou o repositório inteiro em JSON e importa de
   volta (neste ou em outro computador), com validação básica do formato.
   Formato do arquivo:
     { tipo: 'modulo-assistente-backup', versao: 1, exportadoEm, assistentes: [...] }
   Também aceita importar um assistant_guide.json puro (só a base).
   ========================================================================== */

interface Props {
  /** Item do repositório correspondente ao assistente ativo (ou null). */
  activeAssistant: any | null;
  /** Repositório completo. */
  savedAssistants: any[];
  /** Recebe os assistentes importados já validados. */
  onImport: (assistants: any[]) => void;
}

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'assistente'
  );
}

function downloadJson(data: any, filename: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function isValidGuideJson(json: any): boolean {
  return (
    !!json &&
    typeof json === 'object' &&
    typeof json.sistema === 'string' &&
    Array.isArray(json.modulos) &&
    Array.isArray(json.faq)
  );
}

function normalizeAssistant(raw: any): any | null {
  if (!raw || typeof raw !== 'object') return null;
  // Item completo do repositório
  if (isValidGuideJson(raw.json)) {
    return {
      id: raw.id?.toString() || Date.now().toString(),
      sistema: raw.sistema || raw.json.sistema,
      url: typeof raw.url === 'string' && raw.url ? raw.url : `importado://${slugify(raw.json.sistema)}-${Date.now()}`,
      assistantName: raw.assistantName || raw.json.assistente?.nome || 'Assistente',
      assistantGender: raw.assistantGender === 'masculino' || raw.json.assistente?.genero === 'masculino' ? 'masculino' : 'feminino',
      supplementaryText: raw.supplementaryText || raw.json.texto_manual || '',
      json: raw.json,
    };
  }
  // assistant_guide.json puro
  if (isValidGuideJson(raw)) {
    return {
      id: Date.now().toString(),
      sistema: raw.sistema,
      url: `importado://${slugify(raw.sistema)}-${Date.now()}`,
      assistantName: raw.assistente?.nome || 'Assistente',
      assistantGender: raw.assistente?.genero === 'masculino' ? 'masculino' : 'feminino',
      supplementaryText: raw.texto_manual || '',
      json: raw,
    };
  }
  return null;
}

export function BackupPanel({ activeAssistant, savedAssistants, onImport }: Props) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const exportActive = () => {
    if (!activeAssistant) return;
    downloadJson(
      {
        tipo: 'modulo-assistente-backup',
        versao: 1,
        exportadoEm: new Date().toISOString(),
        assistentes: [activeAssistant],
      },
      `backup-${slugify(activeAssistant.sistema || 'assistente')}.json`
    );
    setMessage({ ok: true, text: 'Backup do assistente ativo baixado. Guarde o arquivo em local seguro.' });
  };

  const exportAll = () => {
    downloadJson(
      {
        tipo: 'modulo-assistente-backup',
        versao: 1,
        exportadoEm: new Date().toISOString(),
        assistentes: savedAssistants,
      },
      `backup-todos-assistentes-${new Date().toISOString().slice(0, 10)}.json`
    );
    setMessage({ ok: true, text: `Backup com ${savedAssistants.length} assistente(s) baixado.` });
  };

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const rawList: any[] = Array.isArray(parsed?.assistentes)
        ? parsed.assistentes
        : Array.isArray(parsed)
          ? parsed
          : [parsed];
      const valid = rawList.map(normalizeAssistant).filter(Boolean);
      if (valid.length === 0) {
        setMessage({
          ok: false,
          text: 'Este arquivo não parece um backup válido do Portal do Assistente (faltam sistema/módulos/FAQ). Nada foi importado.',
        });
        return;
      }
      onImport(valid);
      setMessage({
        ok: true,
        text: `${valid.length} assistente(s) importado(s) e aberto(s) no painel. Eles já estão salvos no repositório deste navegador.`,
      });
    } catch {
      setMessage({ ok: false, text: 'Não foi possível ler o arquivo — confira se é um JSON válido exportado por este portal.' });
    }
  };

  return (
    <div
      style={{
        margin: '0 20px 18px',
        background: 'rgba(255,255,255,0.02)',
        border: '1px solid rgba(255,255,255,0.08)',
        borderRadius: '10px',
        padding: '14px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
      }}
    >
      <div>
        <strong style={{ fontSize: '0.82rem', color: '#fff' }}>💾 Backup dos assistentes</strong>
        <p style={{ fontSize: '0.7rem', color: '#94A3B8', marginTop: '4px', lineHeight: 1.55 }}>
          Hoje tudo fica salvo só neste navegador — se limpar os dados, perde. Exporte um arquivo de backup e
          importe de volta aqui ou em outro computador quando precisar. O backup inclui módulos, FAQs, manual e os
          roteiros de tutoriais salvos (os vídeos ficam nos arquivos .webm baixados).
        </p>
      </div>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <button className="btn btn-secondary" onClick={exportActive} disabled={!activeAssistant}>
          <i className="fas fa-download"></i> Exportar assistente ativo
        </button>
        <button className="btn btn-secondary" onClick={exportAll} disabled={savedAssistants.length === 0}>
          <i className="fas fa-box-archive"></i> Exportar todos ({savedAssistants.length})
        </button>
        <button className="btn btn-primary" onClick={() => fileRef.current?.click()}>
          <i className="fas fa-upload"></i> Importar backup (.json)
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleImportFile(file);
            e.target.value = '';
          }}
        />
      </div>
      {message && (
        <div
          style={{
            fontSize: '0.74rem',
            lineHeight: 1.5,
            color: message.ok ? '#6ee7b7' : '#fca5a5',
            background: message.ok ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)',
            border: `1px solid ${message.ok ? 'rgba(16,185,129,0.4)' : 'rgba(239,68,68,0.4)'}`,
            borderRadius: '8px',
            padding: '9px 12px',
          }}
        >
          {message.ok ? '✅' : '⚠️'} {message.text}
        </div>
      )}
    </div>
  );
}
