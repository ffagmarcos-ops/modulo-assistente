import { AVATAR_OPTIONS, type AssistantGender } from '../assistantIdentity';

/* Seletor de identidade do assistente: nome + foto (homem/mulher).
   Usado ANTES da varredura (tela inicial), na barra lateral e no modo
   automático — a escolha vale para chat, JSON, manual, vídeos e widget. */
interface Props {
  nome: string;
  genero: AssistantGender;
  onChange: (nome: string, genero: AssistantGender) => void;
  compact?: boolean;
}

export function AssistantIdentityPicker({ nome, genero, onChange, compact }: Props) {
  const fotoSize = compact ? 44 : 64;
  return (
    <div style={{
      backgroundColor: 'rgba(255,255,255,0.02)', border: '1px solid rgba(56,189,248,0.25)',
      borderRadius: 12, padding: compact ? 10 : 16, textAlign: 'left',
    }}>
      <strong style={{ display: 'block', color: '#F1F5F9', fontSize: compact ? '0.72rem' : '0.85rem', marginBottom: 4 }}>
        👤 Quem vai apresentar este sistema?
      </strong>
      <span style={{ display: 'block', color: '#94A3B8', fontSize: '0.68rem', lineHeight: 1.5, marginBottom: 10 }}>
        Escolha o rosto e escreva o nome do assistente <strong>antes</strong> de gerar a varredura —
        ele já nasce personalizado no chat, no manual, nos vídeos e no widget do cliente.
      </span>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 10 }}>
          {AVATAR_OPTIONS.map((op) => {
            const ativo = genero === op.genero;
            return (
              <button
                key={op.genero}
                type="button"
                onClick={() => onChange(nome, op.genero)}
                title={`Avatar ${op.rotulo.toLowerCase()}`}
                style={{
                  background: ativo ? 'rgba(37,99,235,0.18)' : 'rgba(255,255,255,0.03)',
                  border: ativo ? '2px solid #38BDF8' : '2px solid rgba(255,255,255,0.1)',
                  borderRadius: 12, padding: 6, cursor: 'pointer', textAlign: 'center',
                }}
              >
                <img src={op.foto} alt={`Avatar ${op.rotulo.toLowerCase()}`}
                  style={{ width: fotoSize, height: fotoSize, borderRadius: '50%', objectFit: 'cover', display: 'block' }} />
                <span style={{ display: 'block', color: ativo ? '#38BDF8' : '#94A3B8', fontSize: '0.62rem', fontWeight: 800, marginTop: 4 }}>
                  {ativo ? '✓ ' : ''}{op.rotulo}
                </span>
              </button>
            );
          })}
        </div>
        <label style={{ flex: 1, minWidth: 180, color: '#94A3B8', fontSize: '0.62rem', fontWeight: 800, textTransform: 'uppercase' }}>
          Nome do assistente
          <input
            type="text"
            value={nome}
            maxLength={40}
            onChange={(e) => onChange(e.target.value, genero)}
            placeholder="Ex.: Sofia, Lucas, Bia do Suporte..."
            style={{
              display: 'block', width: '100%', marginTop: 5, padding: '9px 12px', fontSize: '0.82rem',
              backgroundColor: '#060C18', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8,
              color: '#fff', outline: 'none', boxSizing: 'border-box', textTransform: 'none',
            }}
          />
        </label>
      </div>
    </div>
  );
}
