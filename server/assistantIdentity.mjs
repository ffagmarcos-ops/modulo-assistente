/* Identidade do assistente no backend: nome + foto do avatar embutida
   (base64) no JSON/manual/vídeos, para o chat incorporável funcionar
   sozinho no sistema do cliente. Fotos em public/avatars/*.jpg. */
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AVATAR_FILES = {
  masculino: path.join(__dirname, '..', 'public', 'avatars', 'avatar-homem.jpg'),
  feminino: path.join(__dirname, '..', 'public', 'avatars', 'avatar-mulher.jpg'),
};
const cache = {};

export function avatarDataUri(genero) {
  const g = genero === 'masculino' ? 'masculino' : 'feminino';
  if (!cache[g]) {
    const file = AVATAR_FILES[g];
    if (existsSync(file)) {
      cache[g] = `data:image/jpeg;base64,${readFileSync(file).toString('base64')}`;
    } else {
      // Fallback: foto embutida em texto em src/assets/avatarData.ts
      try {
        const ts = readFileSync(path.join(__dirname, '..', 'src', 'assets', 'avatarData.ts'), 'utf8');
        const key = g === 'masculino' ? 'avatarHomemDataUri' : 'avatarMulherDataUri';
        const m = ts.match(new RegExp(key + " = '([^']+)'"));
        cache[g] = m ? m[1] : '';
      } catch { cache[g] = ''; }
    }
  }
  return cache[g];
}

/** Normaliza o que veio da UI: { nome, genero } com padrões seguros. */
export function normalizeAssistantIdentity(input, sistema) {
  const genero = input?.genero === 'masculino' || input?.avatar === 'homem' ? 'masculino' : 'feminino';
  const nome = String(input?.nome || '').trim().slice(0, 40) || (genero === 'masculino' ? 'Lucas' : 'Sofia');
  return {
    nome,
    genero,
    avatar: {
      tipo: genero === 'masculino' ? 'homem' : 'mulher',
      arquivo: genero === 'masculino' ? 'avatars/avatar-homem.jpg' : 'avatars/avatar-mulher.jpg',
      fotoDataUri: avatarDataUri(genero),
    },
    personalidade: sistema ? `Especialista no sistema ${sistema}` : 'Especialista no sistema',
    idioma: 'pt-BR',
    saudacao: `Olá! Eu sou ${nome}, seu guia neste sistema. Como posso ajudar?`,
  };
}

/** Aplica a identidade a um guide (muta e devolve o guide). */
export function applyAssistantIdentity(guide, input) {
  if (!guide) return guide;
  guide.assistente = { ...(guide.assistente || {}), ...normalizeAssistantIdentity(input, guide.sistema) };
  return guide;
}
