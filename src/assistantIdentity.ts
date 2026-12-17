/* Identidade do assistente (nome + foto do avatar).
   A foto vai EMBUTIDA em base64 (data URI) no JSON/widget, para o chat
   incorporável funcionar sozinho em outro sistema, sem arquivo solto. */
import { avatarHomemDataUri, avatarMulherDataUri } from './assets/avatarData';

export type AssistantGender = 'masculino' | 'feminino';

export const AVATAR_OPTIONS: { genero: AssistantGender; rotulo: string; arquivo: string; foto: string }[] = [
  { genero: 'feminino', rotulo: 'Mulher', arquivo: 'avatars/avatar-mulher.jpg', foto: avatarMulherDataUri },
  { genero: 'masculino', rotulo: 'Homem', arquivo: 'avatars/avatar-homem.jpg', foto: avatarHomemDataUri },
];

export const DEFAULT_ASSISTANT_NAME = 'Sofia';
export const DEFAULT_ASSISTANT_GENDER: AssistantGender = 'feminino';

export function avatarFoto(genero: AssistantGender): string {
  return genero === 'masculino' ? avatarHomemDataUri : avatarMulherDataUri;
}
export function avatarArquivo(genero: AssistantGender): string {
  return genero === 'masculino' ? 'avatars/avatar-homem.jpg' : 'avatars/avatar-mulher.jpg';
}

/** Bloco `assistente` completo que vai dentro do JSON exportado. */
export function assistantIdentityBlock(nome: string, genero: AssistantGender, sistema?: string) {
  const nomeFinal = (nome || '').trim() || DEFAULT_ASSISTANT_NAME;
  return {
    nome: nomeFinal,
    genero,
    avatar: {
      tipo: genero === 'masculino' ? 'homem' : 'mulher',
      arquivo: avatarArquivo(genero),
      fotoDataUri: avatarFoto(genero), // foto embutida: chat funciona sozinho
    },
    personalidade: sistema ? `Especialista no sistema ${sistema}` : 'Especialista no sistema',
    idioma: 'pt-BR',
    saudacao: `Olá! Eu sou ${nomeFinal}, seu guia neste sistema. Como posso ajudar?`,
  };
}

/** Aplica nome+avatar escolhidos a um guide JSON (sem mutar o original). */
export function applyAssistantIdentity<T extends Record<string, any>>(guide: T, nome: string, genero: AssistantGender): T {
  if (!guide) return guide;
  return {
    ...guide,
    assistente: {
      ...(guide.assistente || {}),
      ...assistantIdentityBlock(nome, genero, guide.sistema),
    },
  };
}

/** Lê nome/gênero de um guide importado (com fallback para os padrões). */
export function identityFromGuide(guide: any): { nome: string; genero: AssistantGender } {
  const a = guide?.assistente || {};
  const genero: AssistantGender =
    a.genero === 'masculino' || a.avatar?.tipo === 'homem' ? 'masculino' : 'feminino';
  return { nome: a.nome || DEFAULT_ASSISTANT_NAME, genero };
}
