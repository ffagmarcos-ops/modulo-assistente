/* ==========================================================================
   REGISTRO DE ADAPTADORES DE PLATAFORMA
   --------------------------------------------------------------------------
   Interface comum de todo adaptador:
     id, nome, disponivel, status, requisitos
     explorar({url, headed, loginWaitSeconds, maxTelas, log}) -> telas[]
       telas: [{rotulo, url, title, headings[], links[], buttons[], fields[]}]
     executarPlano(session) -> executa o plano revisado e grava o vídeo
       (preenche session.arquivos/tempos/log; legenda queimada + .srt/.vtt)

   A base de conhecimento, o JSON do assistente, o manual PDF e o formato
   dos vídeos/legendas são os MESMOS para qualquer plataforma — só muda o
   adaptador que explora, executa e grava. Nesta versão, o adaptador Web
   é o funcional; os demais são stubs documentados (próxima etapa).
   ========================================================================== */
import web from './web.mjs';
import windows from './windows.mjs';
import macos from './macos.mjs';
import linux from './linux.mjs';
import android from './android.mjs';
import ios from './ios.mjs';

export const ADAPTERS = { web, windows, macos, linux, android, ios };

export function listPlatforms() {
  return Object.values(ADAPTERS).map(({ id, nome, disponivel, status, requisitos }) => ({
    id, nome, disponivel, status, requisitos,
  }));
}

export function getAdapter(id = 'web') {
  return ADAPTERS[id] || null;
}
