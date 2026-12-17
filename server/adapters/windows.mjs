/* Adaptador Windows (app desktop) — PLANEJADO, ainda não implementado.
   Caminho técnico: UI Automation / WinAppDriver para ler elementos e clicar; captura de janela (Windows Graphics Capture) para o vídeo. Roda no próprio PC Windows do cliente/desenvolvedor.
   Quando implementado, deve cumprir a mesma interface do adaptador Web
   (ver index.mjs): explorar(), executarPlano() e gerar os mesmos formatos
   de saída (base JSON, manual PDF, vídeos por módulo com .srt/.vtt). */
export default {
  id: 'windows',
  nome: 'Windows (app desktop)',
  disponivel: false,
  status: 'proxima-etapa',
  requisitos: 'UI Automation / WinAppDriver para ler elementos e clicar; captura de janela (Windows Graphics Capture) para o vídeo. Roda no próprio PC Windows do cliente/desenvolvedor.',
  async explorar() { throw new Error('Adaptador Windows (app desktop) ainda não disponível nesta versão. Use o adaptador Web.'); },
  async executarPlano() { throw new Error('Adaptador Windows (app desktop) ainda não disponível nesta versão. Use o adaptador Web.'); },
};
