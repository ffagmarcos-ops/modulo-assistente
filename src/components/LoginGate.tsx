import React, { useEffect, useState } from 'react';

/* ==========================================================================
   TELA DE LOGIN DO GUIA
   --------------------------------------------------------------------------
   - Usuário padrão: admin / admin (troque a senha após o primeiro login).
   - Se o backend (npm run server) estiver no ar, o login vai pela API:
     com MariaDB conectado, os usuários vivem no banco; sem banco, o
     backend guarda os usuários em arquivo local (só hashes).
   - Se o backend estiver desligado, login LOCAL de demonstração no
     navegador (hash SHA-256 com sal no localStorage) para conseguir
     testar o portal. Isso é conveniência de teste, não segurança forte:
     segurança de verdade = backend + MariaDB.
   - Sessão persistida no navegador; botão Sair e troca de senha no
     canto inferior esquerdo. Admin pode listar/criar usuários (backend).
   ========================================================================== */

const BACKEND = 'http://localhost:4317';
const SESSION_KEY = 'guia_session';
const LOCAL_USERS_KEY = 'guia_local_users';

interface Session {
  login: string;
  nome: string;
  papel: 'admin' | 'comum';
  token?: string;
  modo: 'mariadb' | 'local-backend' | 'local-navegador';
  expiraEm: number;
  deveTrocarSenha?: boolean;
}

interface LocalUser {
  login: string;
  nome: string;
  papel: 'admin' | 'comum';
  sal: string;
  hash: string;
  deveTrocarSenha?: boolean;
}

const sha256 = async (texto: string): Promise<string> => {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
};

const randomSal = () =>
  [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

async function loadLocalUsers(): Promise<LocalUser[]> {
  try {
    const raw = localStorage.getItem(LOCAL_USERS_KEY);
    if (raw) return JSON.parse(raw) as LocalUser[];
  } catch { /* recria abaixo */ }
  const sal = randomSal();
  const users: LocalUser[] = [{
    login: 'admin', nome: 'Administrador', papel: 'admin', deveTrocarSenha: true,
    sal, hash: await sha256(`${sal}:admin`),
  }];
  localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users));
  return users;
}

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '12px 14px', borderRadius: 10,
  border: '1px solid rgba(56,189,248,0.35)', background: '#060C18',
  color: '#F1F5F9', fontSize: '0.9rem', outline: 'none', boxSizing: 'border-box',
};
const labelStyle: React.CSSProperties = {
  display: 'block', fontSize: '0.7rem', fontWeight: 800, letterSpacing: '0.06em',
  color: '#38BDF8', marginBottom: 6, textTransform: 'uppercase',
};
const primaryBtn: React.CSSProperties = {
  width: '100%', padding: '13px', borderRadius: 10, border: 'none', cursor: 'pointer',
  background: 'linear-gradient(135deg, #2563EB, #38BDF8)', color: '#F1F5F9',
  fontWeight: 900, fontSize: '0.92rem',
};
const smallBtn: React.CSSProperties = {
  padding: '7px 12px', borderRadius: 8, cursor: 'pointer', fontSize: '0.72rem', fontWeight: 800,
  border: '1px solid rgba(56,189,248,0.4)', background: 'rgba(16,29,51,0.92)', color: '#F1F5F9',
};

export function LoginGate({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw) as Session;
      return s.expiraEm > Date.now() ? s : null;
    } catch { return null; }
  });
  const [login, setLogin] = useState('admin');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [entrando, setEntrando] = useState(false);
  const [backendInfo, setBackendInfo] = useState<string>('');
  const [showAccount, setShowAccount] = useState(false);
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [accountMsg, setAccountMsg] = useState('');
  const [usuarios, setUsuarios] = useState<{ login: string; nome: string; papel: string }[]>([]);
  const [novoLogin, setNovoLogin] = useState('');
  const [novoNome, setNovoNome] = useState('');
  const [novaSenhaUser, setNovaSenhaUser] = useState('');
  const [novoPapel, setNovoPapel] = useState<'admin' | 'comum'>('comum');

  useEffect(() => {
    fetch(`${BACKEND}/health`)
      .then((r) => r.json())
      .then((d) => setBackendInfo(
        d?.banco?.modo === 'mariadb'
          ? '🗄️ MariaDB conectado — usuários e dados no banco.'
          : '💻 Modo local/demo (MariaDB não configurado) — veja o .env.example para conectar o banco.',
      ))
      .catch(() => setBackendInfo('💻 Backend desligado — login local de demonstração no navegador (rode "npm run server" para usar o backend/MariaDB).'));
  }, []);

  const persist = (s: Session) => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    setSession(s);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    setEntrando(true);
    try {
      // 1) Tenta o backend (MariaDB ou arquivo local do servidor).
      try {
        const r = await fetch(`${BACKEND}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ login: login.trim(), senha }),
        });
        const data = await r.json().catch(() => ({}));
        if (r.ok && data.token) {
          persist({
            login: data.usuario.login, nome: data.usuario.nome, papel: data.usuario.papel, deveTrocarSenha: Boolean(data.usuario.deveTrocarSenha),
            token: data.token,
            modo: data.banco?.modo === 'mariadb' ? 'mariadb' : 'local-backend',
            expiraEm: Date.now() + 12 * 60 * 60 * 1000,
          });
          return;
        }
        if (r.status === 401) { setErro('Login ou senha incorretos.'); return; }
        // Backend antigo/sem rota de login ou erro do servidor: se o banco
        // estiver em MariaDB, NÃO cai para o local (segurança); senão,
        // segue para o login local de demonstração abaixo.
        if (data?.banco?.modo === 'mariadb') {
          setErro('O servidor de login retornou um erro. Confira o backend/MariaDB e tente de novo.');
          return;
        }
      } catch {
        // fetch falhou (backend desligado): cai para o login local abaixo.
      }
      // 2) Backend desligado: login local no navegador (admin/admin).
      const users = await loadLocalUsers();
      const user = users.find((u) => u.login === login.trim().toLowerCase());
      if (!user || (await sha256(`${user.sal}:${senha}`)) !== user.hash) {
        setErro('Login ou senha incorretos.');
        return;
      }
      persist({
        login: user.login, nome: user.nome, papel: user.papel, deveTrocarSenha: Boolean(user.deveTrocarSenha),
        modo: 'local-navegador', expiraEm: Date.now() + 12 * 60 * 60 * 1000,
      });
    } finally {
      setEntrando(false);
      setSenha('');
    }
  };

  const handleLogout = async () => {
    if (session?.token) {
      fetch(`${BACKEND}/api/auth/logout`, {
        method: 'POST', headers: { Authorization: `Bearer ${session.token}` },
      }).catch(() => {});
    }
    localStorage.removeItem(SESSION_KEY);
    setSession(null);
    setShowAccount(false);
  };

  const handleChangePassword = async () => {
    setAccountMsg('');
    if (novaSenha.length < 4) { setAccountMsg('A nova senha precisa ter pelo menos 4 caracteres.'); return; }
    if (novaSenha === 'admin') { setAccountMsg('Escolha uma senha diferente da padrão (admin).'); return; }
    if (session?.token) {
      const r = await fetch(`${BACKEND}/api/auth/change-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` },
        body: JSON.stringify({ senhaAtual, novaSenha }),
      }).catch(() => null);
      const data = await r?.json().catch(() => ({}));
      if (!r?.ok) { setAccountMsg(data?.erro || 'Não consegui trocar a senha (backend fora do ar?).'); return; }
    } else if (session) {
      const users = await loadLocalUsers();
      const user = users.find((u) => u.login === session.login);
      if (!user || (await sha256(`${user.sal}:${senhaAtual}`)) !== user.hash) {
        setAccountMsg('Senha atual incorreta.');
        return;
      }
      user.deveTrocarSenha = false;
      user.sal = randomSal();
      user.hash = await sha256(`${user.sal}:${novaSenha}`);
      localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users));
    }
    setSenhaAtual(''); setNovaSenha('');
    if (session?.deveTrocarSenha) persist({ ...session, deveTrocarSenha: false });
    setAccountMsg('✅ Senha trocada com sucesso.');
  };

  const loadUsers = async () => {
    if (!session?.token) { setAccountMsg('Gestão de usuários precisa do backend no ar (npm run server).'); return; }
    const r = await fetch(`${BACKEND}/api/usuarios`, {
      headers: { Authorization: `Bearer ${session.token}` },
    }).catch(() => null);
    const data = await r?.json().catch(() => ({}));
    if (r?.ok) setUsuarios(data.usuarios || []);
    else setAccountMsg(data?.erro || 'Não consegui listar os usuários.');
  };

  const handleCreateUser = async () => {
    if (!session?.token) { setAccountMsg('Criar usuário precisa do backend no ar (npm run server).'); return; }
    const r = await fetch(`${BACKEND}/api/usuarios`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` },
      body: JSON.stringify({ login: novoLogin, nome: novoNome, senha: novaSenhaUser, papel: novoPapel }),
    }).catch(() => null);
    const data = await r?.json().catch(() => ({}));
    if (!r?.ok) { setAccountMsg(data?.erro || 'Não consegui criar o usuário.'); return; }
    setNovoLogin(''); setNovoNome(''); setNovaSenhaUser('');
    setAccountMsg('✅ Usuário criado.');
    loadUsers();
  };

  if (!session) {
    return (
      <div style={{
        minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'radial-gradient(1000px 600px at 50% -10%, rgba(37,99,235,0.35), transparent), #060C18',
        padding: 20, fontFamily: "'Outfit','Inter',system-ui,sans-serif",
      }}>
        <form onSubmit={handleLogin} style={{
          width: '100%', maxWidth: 400, background: '#101D33',
          border: '1px solid rgba(56,189,248,0.3)', borderRadius: 18,
          padding: '34px 32px', boxShadow: '0 24px 60px rgba(0,0,0,0.55)',
        }}>
          <div style={{ textAlign: 'center', marginBottom: 22 }}>
            <img src="/guia-logo.svg" alt="Guia" style={{ width: 72, height: 58, objectFit: 'contain' }} />
            <h1 style={{ color: '#F1F5F9', fontSize: '2rem', fontWeight: 900, margin: '8px 0 2px' }}>Guia</h1>
            <p style={{ color: '#38BDF8', fontSize: '0.82rem', margin: 0 }}>Crie e leia tutoriais passo a passo</p>
          </div>
          <label style={labelStyle} htmlFor="guia-login">Usuário</label>
          <input id="guia-login" style={{ ...inputStyle, marginBottom: 14 }} value={login}
            onChange={(e) => setLogin(e.target.value)} autoComplete="username" required />
          <label style={labelStyle} htmlFor="guia-senha">Senha</label>
          <input id="guia-senha" style={{ ...inputStyle, marginBottom: 18 }} type="password" value={senha}
            onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" required />
          {erro && (
            <div style={{
              background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.45)',
              color: '#fca5a5', borderRadius: 10, padding: '10px 12px', fontSize: '0.8rem', marginBottom: 14,
            }}>⚠️ {erro}</div>
          )}
          <button type="submit" style={primaryBtn} disabled={entrando}>
            {entrando ? 'Entrando…' : 'Entrar'}
          </button>
          <p style={{ color: '#94A3B8', fontSize: '0.72rem', lineHeight: 1.6, margin: '16px 0 0', textAlign: 'center' }}>
            Primeiro acesso: usuário <strong style={{ color: '#F1F5F9' }}>admin</strong> · senha{' '}
            <strong style={{ color: '#F1F5F9' }}>admin</strong> (senha padrão — troque após entrar).
          </p>
          {backendInfo && (
            <p style={{ color: '#64748B', fontSize: '0.68rem', lineHeight: 1.55, margin: '10px 0 0', textAlign: 'center' }}>
              {backendInfo}
            </p>
          )}
        </form>
      </div>
    );
  }

  if (session.deveTrocarSenha) {
    return (
      <div style={{
        minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'radial-gradient(1000px 600px at 50% -10%, rgba(37,99,235,0.35), transparent), #060C18',
        padding: 20, fontFamily: "'Outfit','Inter',system-ui,sans-serif",
      }}>
        <div style={{
          width: '100%', maxWidth: 400, background: '#101D33',
          border: '1px solid rgba(56,189,248,0.3)', borderRadius: 18,
          padding: '34px 32px', boxShadow: '0 24px 60px rgba(0,0,0,0.55)',
        }}>
          <div style={{ textAlign: 'center', marginBottom: 18 }}>
            <img src="/guia-logo.svg" alt="Guia" style={{ width: 64, height: 52, objectFit: 'contain' }} />
            <h1 style={{ color: '#F1F5F9', fontSize: '1.4rem', fontWeight: 900, margin: '8px 0 6px' }}>Troque a senha padrão</h1>
            <p style={{ color: '#94A3B8', fontSize: '0.82rem', lineHeight: 1.6, margin: 0 }}>
              Você entrou com a senha padrão. Por segurança, defina uma senha sua para continuar.
            </p>
          </div>
          <label style={labelStyle} htmlFor="guia-senha-atual">Senha atual</label>
          <input id="guia-senha-atual" style={{ ...inputStyle, marginBottom: 14 }} type="password" value={senhaAtual}
            onChange={(e) => setSenhaAtual(e.target.value)} autoComplete="current-password" />
          <label style={labelStyle} htmlFor="guia-nova-senha">Nova senha</label>
          <input id="guia-nova-senha" style={{ ...inputStyle, marginBottom: 18 }} type="password" value={novaSenha}
            onChange={(e) => setNovaSenha(e.target.value)} autoComplete="new-password" />
          {accountMsg && (
            <div style={{
              background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.45)',
              color: '#fca5a5', borderRadius: 10, padding: '10px 12px', fontSize: '0.8rem', marginBottom: 14,
            }}>{accountMsg}</div>
          )}
          <button type="button" style={primaryBtn} onClick={handleChangePassword}>Salvar nova senha e entrar</button>
          <button type="button" onClick={handleLogout} style={{ ...smallBtn, width: '100%', marginTop: 12 }}>Sair</button>
        </div>
      </div>
    );
  }

  return (
    <>
      {children}
      {/* Chip do usuário logado + conta (sair / trocar senha / usuários) */}
      <div style={{ position: 'fixed', left: 14, bottom: 14, zIndex: 9999, fontFamily: "'Outfit','Inter',system-ui,sans-serif" }}>
        {showAccount && (
          <div style={{
            width: 320, maxHeight: '72vh', overflowY: 'auto', marginBottom: 10,
            background: '#101D33', border: '1px solid rgba(56,189,248,0.35)',
            borderRadius: 14, padding: 16, boxShadow: '0 18px 44px rgba(0,0,0,0.55)',
          }}>
            <div style={{ color: '#F1F5F9', fontWeight: 900, fontSize: '0.9rem' }}>
              {session.nome || session.login}
              <span style={{ color: '#38BDF8', fontSize: '0.7rem', fontWeight: 800 }}> · {session.papel}</span>
            </div>
            <div style={{ color: '#94A3B8', fontSize: '0.7rem', margin: '4px 0 14px' }}>
              {session.modo === 'mariadb' ? '🗄️ Sessão via MariaDB'
                : session.modo === 'local-backend' ? '💻 Sessão via backend local (sem MariaDB)'
                : '💻 Sessão local de demonstração (backend desligado)'}
            </div>
            <label style={labelStyle}>Senha atual</label>
            <input style={{ ...inputStyle, marginBottom: 10 }} type="password" value={senhaAtual}
              onChange={(e) => setSenhaAtual(e.target.value)} autoComplete="current-password" />
            <label style={labelStyle}>Nova senha</label>
            <input style={{ ...inputStyle, marginBottom: 12 }} type="password" value={novaSenha}
              onChange={(e) => setNovaSenha(e.target.value)} autoComplete="new-password" />
            <button style={{ ...primaryBtn, padding: '10px' }} onClick={handleChangePassword}>
              Trocar minha senha
            </button>
            {session.papel === 'admin' && (
              <div style={{ marginTop: 18, borderTop: '1px solid rgba(255,255,255,0.09)', paddingTop: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ color: '#F1F5F9', fontSize: '0.82rem' }}>Usuários</strong>
                  <button style={smallBtn} onClick={loadUsers}>Listar</button>
                </div>
                {usuarios.length > 0 && (
                  <ul style={{ color: '#CBD5E1', fontSize: '0.74rem', lineHeight: 1.8, margin: '8px 0', paddingLeft: 18 }}>
                    {usuarios.map((u) => <li key={u.login}>{u.login}{u.nome ? ` — ${u.nome}` : ''} ({u.papel})</li>)}
                  </ul>
                )}
                <input style={{ ...inputStyle, margin: '10px 0 8px' }} placeholder="Login do novo usuário"
                  value={novoLogin} onChange={(e) => setNovoLogin(e.target.value)} />
                <input style={{ ...inputStyle, marginBottom: 8 }} placeholder="Nome (opcional)"
                  value={novoNome} onChange={(e) => setNovoNome(e.target.value)} />
                <input style={{ ...inputStyle, marginBottom: 8 }} type="password" placeholder="Senha do novo usuário"
                  value={novaSenhaUser} onChange={(e) => setNovaSenhaUser(e.target.value)} autoComplete="new-password" />
                <select style={{ ...inputStyle, marginBottom: 10 }} value={novoPapel}
                  onChange={(e) => setNovoPapel(e.target.value as 'admin' | 'comum')}>
                  <option value="comum">Usuário comum</option>
                  <option value="admin">Administrador</option>
                </select>
                <button style={{ ...smallBtn, width: '100%', padding: '10px' }} onClick={handleCreateUser}>
                  Criar usuário
                </button>
              </div>
            )}
            {accountMsg && (
              <p style={{ color: '#7DD3FC', fontSize: '0.74rem', lineHeight: 1.55, margin: '12px 0 0' }}>{accountMsg}</p>
            )}
          </div>
        )}
        <div style={{ display: 'flex', gap: 8 }}>
          <button style={smallBtn} onClick={() => setShowAccount((v) => !v)}>
            👤 {session.login}
          </button>
          <button style={{ ...smallBtn, color: '#fca5a5' }} onClick={handleLogout}>Sair</button>
        </div>
      </div>
    </>
  );
}
