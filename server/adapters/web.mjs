/* Adaptador WEB — o funcional e testado nesta versão.
   Usa Playwright/Chromium: roda em Windows, Linux e macOS e captura
   qualquer sistema web (local ou na internet), independente do sistema
   operacional de quem usa o portal. */
import { crawlSystem } from '../pipeline.mjs';
import { runSession } from '../agent.mjs';

export default {
  id: 'web',
  nome: 'Web (navegador) — Windows, Linux e Mac',
  disponivel: true,
  status: 'disponivel',
  requisitos:
    'Backend local rodando (npm run server) + Chromium do Playwright (npx playwright install chromium) ' +
    'ou Google Chrome instalado. O sistema-alvo precisa ser web (URL).',
  /* explorar({url, headed, loginWaitSeconds, maxTelas, log}) -> telas[]
     Cada tela: {rotulo, url, title, headings, links, buttons, fields}. */
  explorar: (opts) => crawlSystem(opts),
  /* executarPlano(session) -> grava o vídeo do plano revisado na sessão. */
  executarPlano: (session) => runSession(session),
};
