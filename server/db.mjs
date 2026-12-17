/* ==========================================================================
   CAMADA DE BANCO DE DADOS — MariaDB (opcional) com fallback local
   --------------------------------------------------------------------------
   - Se DB_HOST/DB_USER/DB_NAME estiverem configurados (variáveis de
     ambiente ou arquivo .env na raiz do projeto) e o MariaDB responder,
     o backend usa o banco: usuários, assistentes, tutoriais e perguntas
     sem resposta ficam persistidos nele. As tabelas são criadas
     automaticamente na primeira conexão (mesmo schema de server/schema.sql).
   - Se não estiver configurado/acessível, o backend funciona em MODO
     LOCAL: usuários ficam em server/data-local.json (só hashes de senha)
     e o restante segue no navegador (localStorage), como antes.
   - Usuário padrão: admin / admin (senha hasheada com scrypt do Node).
     TROQUE a senha após o primeiro login.
   ========================================================================== */
import crypto from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const LOCAL_FILE = path.join(__dirname, 'data-local.json');

/* Carrega .env simples da raiz (sem dependência), sem sobrescrever o
   ambiente real. Formato: CHAVE=valor por linha, # é comentário. */
async function loadDotEnv() {
  try {
    const txt = await readFile(path.join(ROOT, '.env'), 'utf8');
    for (const line of txt.split('\n')) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (m && process.env[m[1]] === undefined) {
        process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
      }
    }
  } catch { /* sem .env: usa só o ambiente */ }
}

/* --------------------------------------------------------------------------
   Senhas: scrypt (nativo do Node), formato scrypt$sal$hash em hex.
   Nunca guardamos senha em texto puro.
   -------------------------------------------------------------------------- */
export function hashPassword(senha) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(senha), salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(senha, armazenado) {
  try {
    const [alg, salt, hash] = String(armazenado || '').split('$');
    if (alg !== 'scrypt' || !salt || !hash) return false;
    const calculado = crypto.scryptSync(String(senha), salt, 64);
    const esperado = Buffer.from(hash, 'hex');
    return calculado.length === esperado.length && crypto.timingSafeEqual(calculado, esperado);
  } catch {
    return false;
  }
}

/* Schema — idêntico a server/schema.sql (criação automática na conexão). */
const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS usuarios (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    login VARCHAR(80) NOT NULL UNIQUE,
    nome VARCHAR(160) NOT NULL DEFAULT '',
    senha_hash VARCHAR(255) NOT NULL,
    papel ENUM('admin','comum') NOT NULL DEFAULT 'comum',
    ativo TINYINT(1) NOT NULL DEFAULT 1,
    trocar_senha TINYINT(1) NOT NULL DEFAULT 0,
    criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS assistentes (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    sistema VARCHAR(190) NOT NULL,
    url_origem VARCHAR(500) NOT NULL DEFAULT '',
    nome_assistente VARCHAR(190) NOT NULL DEFAULT '',
    base_json LONGTEXT NOT NULL,
    criado_por VARCHAR(80) NOT NULL DEFAULT '',
    criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_assistentes_sistema (sistema)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS tutoriais (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    assistente_id INT UNSIGNED NULL,
    titulo VARCHAR(255) NOT NULL,
    modulo VARCHAR(190) NOT NULL DEFAULT '',
    tipo ENUM('automatico','manual') NOT NULL DEFAULT 'automatico',
    duracao_segundos INT UNSIGNED NOT NULL DEFAULT 0,
    arquivo_video VARCHAR(500) NOT NULL DEFAULT '',
    arquivo_srt VARCHAR(500) NOT NULL DEFAULT '',
    arquivo_vtt VARCHAR(500) NOT NULL DEFAULT '',
    roteiro_json LONGTEXT NULL,
    tempos_json LONGTEXT NULL,
    criado_por VARCHAR(80) NOT NULL DEFAULT '',
    criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_tutoriais_assistente (assistente_id),
    CONSTRAINT fk_tutoriais_assistente FOREIGN KEY (assistente_id)
      REFERENCES assistentes(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS perguntas_sem_resposta (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    assistente_id INT UNSIGNED NULL,
    sistema VARCHAR(190) NOT NULL DEFAULT '',
    pergunta TEXT NOT NULL,
    respondida TINYINT(1) NOT NULL DEFAULT 0,
    resposta TEXT NULL,
    criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_perguntas_sistema (sistema),
    CONSTRAINT fk_perguntas_assistente FOREIGN KEY (assistente_id)
      REFERENCES assistentes(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
];

let pool = null;
let status = { modo: 'local', conectado: false, detalhe: 'Banco não inicializado ainda.' };
let localData = null; // { usuarios: [{login,nome,senha_hash,papel,ativo}] }

async function loadLocal() {
  if (localData) return localData;
  try {
    localData = JSON.parse(await readFile(LOCAL_FILE, 'utf8'));
    if (!Array.isArray(localData.usuarios)) localData.usuarios = [];
  } catch {
    localData = { usuarios: [] };
  }
  const adminLocal = localData.usuarios.find((u) => u.login === 'admin');
  if (adminLocal && adminLocal.trocar_senha === undefined && verifyPassword('admin', adminLocal.senha_hash)) {
    adminLocal.trocar_senha = 1; // senha ainda é a padrão: troca obrigatória
    await saveLocal();
  }
  if (!adminLocal) {
    localData.usuarios.push({
      login: 'admin', nome: 'Administrador',
      senha_hash: hashPassword('admin'), papel: 'admin', ativo: 1, trocar_senha: 1,
    });
    await saveLocal();
  }
  return localData;
}

async function saveLocal() {
  await mkdir(__dirname, { recursive: true });
  await writeFile(LOCAL_FILE, JSON.stringify(localData, null, 2), 'utf8');
}

/* Inicializa: tenta MariaDB se configurado; senão, modo local. Nunca lança. */
export async function initDb() {
  await loadDotEnv();
  const { DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME } = process.env;
  if (!DB_HOST || !DB_USER || !DB_NAME) {
    await loadLocal();
    status = {
      modo: 'local', conectado: false,
      detalhe: 'MariaDB não configurado (defina DB_HOST, DB_USER e DB_NAME no .env). Usando modo local/demo.',
    };
    console.log('[banco] Modo local/demo (MariaDB não configurado).');
    return status;
  }
  try {
    const mysql = (await import('mysql2/promise')).default;
    pool = mysql.createPool({
      host: DB_HOST,
      port: Number(DB_PORT || 3306),
      user: DB_USER,
      password: DB_PASSWORD || '',
      database: DB_NAME,
      waitForConnections: true,
      connectionLimit: 5,
      connectTimeout: 5000,
      charset: 'utf8mb4',
    });
    const conn = await pool.getConnection();
    try {
      for (const stmt of SCHEMA_STATEMENTS) await conn.query(stmt);
      await conn.query('ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS trocar_senha TINYINT(1) NOT NULL DEFAULT 0').catch(() => {});
      const [rows] = await conn.query('SELECT id FROM usuarios WHERE login = ?', ['admin']);
      if (!rows.length) {
        await conn.query(
          'INSERT INTO usuarios (login, nome, senha_hash, papel, trocar_senha) VALUES (?, ?, ?, ?, 1)',
          ['admin', 'Administrador', hashPassword('admin'), 'admin'],
        );
        console.log('[banco] Usuário padrão admin criado (senha: admin — troque após o login).');
      }
    } finally {
      conn.release();
    }
    status = { modo: 'mariadb', conectado: true, detalhe: `MariaDB conectado (${DB_HOST}:${DB_PORT || 3306}/${DB_NAME}).` };
    console.log(`[banco] ${status.detalhe}`);
  } catch (e) {
    pool = null;
    await loadLocal();
    status = {
      modo: 'local', conectado: false,
      detalhe: `MariaDB configurado mas inacessível (${e.code || e.message}). Usando modo local/demo.`,
    };
    console.warn(`[banco] ${status.detalhe}`);
  }
  return status;
}

export const getDbStatus = () => ({ ...status });
export const isDbConnected = () => Boolean(pool);

/* --------------------------------------------------------------------------
   Usuários / autenticação (MariaDB ou arquivo local, mesma interface)
   -------------------------------------------------------------------------- */
const publicUser = (u) => ({ login: u.login, nome: u.nome || '', papel: u.papel || 'comum', deveTrocarSenha: Boolean(u.trocar_senha) });

export async function authenticate(login, senha) {
  const loginNorm = String(login || '').trim().toLowerCase();
  if (!loginNorm || !senha) return null;
  let user = null;
  if (pool) {
    const [rows] = await pool.query(
      'SELECT login, nome, senha_hash, papel, trocar_senha FROM usuarios WHERE login = ? AND ativo = 1',
      [loginNorm],
    );
    user = rows[0] || null;
  } else {
    const data = await loadLocal();
    user = data.usuarios.find((u) => u.login === loginNorm && u.ativo !== 0) || null;
  }
  if (!user || !verifyPassword(senha, user.senha_hash)) return null;
  return publicUser(user);
}

export async function changePassword(login, senhaAtual, novaSenha) {
  if (!novaSenha || String(novaSenha).length < 4) {
    return { ok: false, erro: 'A nova senha precisa ter pelo menos 4 caracteres.' };
  }
  if (String(novaSenha) === 'admin') {
    return { ok: false, erro: 'Escolha uma senha diferente da padrão (admin).' };
  }
  const user = await authenticate(login, senhaAtual);
  if (!user) return { ok: false, erro: 'Senha atual incorreta.' };
  const hash = hashPassword(novaSenha);
  if (pool) {
    await pool.query('UPDATE usuarios SET senha_hash = ?, trocar_senha = 0 WHERE login = ?', [hash, user.login]);
  } else {
    const data = await loadLocal();
    const u = data.usuarios.find((x) => x.login === user.login);
    if (u) { u.senha_hash = hash; u.trocar_senha = 0; await saveLocal(); }
  }
  return { ok: true };
}

export async function listUsers() {
  if (pool) {
    const [rows] = await pool.query(
      'SELECT login, nome, papel, ativo, criado_em FROM usuarios ORDER BY login',
    );
    return rows;
  }
  const data = await loadLocal();
  return data.usuarios.map((u) => ({ login: u.login, nome: u.nome, papel: u.papel, ativo: u.ativo ?? 1 }));
}

export async function createUser({ login, nome, senha, papel }) {
  const loginNorm = String(login || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,80}$/.test(loginNorm)) {
    return { ok: false, erro: 'Login inválido (mín. 3 caracteres: letras, números, ponto, hífen ou underline).' };
  }
  if (!senha || String(senha).length < 4) return { ok: false, erro: 'A senha precisa ter pelo menos 4 caracteres.' };
  const papelNorm = papel === 'admin' ? 'admin' : 'comum';
  const hash = hashPassword(senha);
  try {
    if (pool) {
      await pool.query(
        'INSERT INTO usuarios (login, nome, senha_hash, papel) VALUES (?, ?, ?, ?)',
        [loginNorm, String(nome || ''), hash, papelNorm],
      );
    } else {
      const data = await loadLocal();
      if (data.usuarios.some((u) => u.login === loginNorm)) {
        return { ok: false, erro: 'Já existe um usuário com esse login.' };
      }
      data.usuarios.push({ login: loginNorm, nome: String(nome || ''), senha_hash: hash, papel: papelNorm, ativo: 1 });
      await saveLocal();
    }
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return { ok: false, erro: 'Já existe um usuário com esse login.' };
    throw e;
  }
  return { ok: true, usuario: { login: loginNorm, nome: String(nome || ''), papel: papelNorm } };
}

/* --------------------------------------------------------------------------
   Persistência principal (só grava quando o MariaDB está conectado;
   em modo local retorna { salvo: false } sem erro — o portal segue
   guardando no navegador).
   -------------------------------------------------------------------------- */
export async function saveAssistant({ sistema, urlOrigem, nomeAssistente, baseJson, criadoPor }) {
  if (!pool) return { salvo: false, modo: 'local' };
  const [res] = await pool.query(
    'INSERT INTO assistentes (sistema, url_origem, nome_assistente, base_json, criado_por) VALUES (?, ?, ?, ?, ?)',
    [String(sistema || 'Sistema'), String(urlOrigem || ''), String(nomeAssistente || ''),
     typeof baseJson === 'string' ? baseJson : JSON.stringify(baseJson || {}), String(criadoPor || '')],
  );
  return { salvo: true, id: res.insertId };
}

export async function saveTutorialMeta(t) {
  if (!pool) return { salvo: false, modo: 'local' };
  const [res] = await pool.query(
    `INSERT INTO tutoriais (assistente_id, titulo, modulo, tipo, duracao_segundos,
       arquivo_video, arquivo_srt, arquivo_vtt, roteiro_json, tempos_json, criado_por)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [t.assistenteId || null, String(t.titulo || 'Tutorial'), String(t.modulo || ''),
     t.tipo === 'manual' ? 'manual' : 'automatico', Number(t.duracaoSegundos) || 0,
     String(t.arquivoVideo || ''), String(t.arquivoSrt || ''), String(t.arquivoVtt || ''),
     t.roteiro ? JSON.stringify(t.roteiro) : null,
     t.tempos ? JSON.stringify(t.tempos) : null, String(t.criadoPor || '')],
  );
  return { salvo: true, id: res.insertId };
}

export async function saveUnanswered({ sistema, pergunta, assistenteId }) {
  if (!pool) return { salvo: false, modo: 'local' };
  const [res] = await pool.query(
    'INSERT INTO perguntas_sem_resposta (assistente_id, sistema, pergunta) VALUES (?, ?, ?)',
    [assistenteId || null, String(sistema || ''), String(pergunta || '')],
  );
  return { salvo: true, id: res.insertId };
}

/* Sessões de login do backend (memória; token aleatório, 12h). */
const sessions = new Map();
export function createSession(user) {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { ...user, expiraEm: Date.now() + 12 * 60 * 60 * 1000 });
  return token;
}
export function getSession(token) {
  const s = sessions.get(String(token || ''));
  if (!s) return null;
  if (Date.now() > s.expiraEm) { sessions.delete(token); return null; }
  return { login: s.login, nome: s.nome, papel: s.papel };
}
export function destroySession(token) {
  sessions.delete(String(token || ''));
}
