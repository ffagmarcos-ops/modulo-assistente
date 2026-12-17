/* Adaptador macOS (app desktop) — PLANEJADO, ainda não implementado.
   Caminho técnico: Accessibility API (AXUIElement) para ler elementos e clicar; captura de tela via ScreenCaptureKit. Exige permissão de Acessibilidade/Gravação de Tela no Mac.
   Quando implementado, deve cumprir a mesma interface do adaptador Web
   (ver index.mjs): explorar(), executarPlano() e gerar os mesmos formatos
   de saída (base JSON, manual PDF, vídeos por módulo com .srt/.vtt). */
export default {
  id: 'macos',
  nome: 'macOS (app desktop)',
  disponivel: false,
  status: 'proxima-etapa',
  requisitos: 'Accessibility API (AXUIElement) para ler elementos e clicar; captura de tela via ScreenCaptureKit. Exige permissão de Acessibilidade/Gravação de Tela no Mac.',
  async explorar() { throw new Error('Adaptador macOS (app desktop) ainda não disponível nesta versão. Use o adaptador Web.'); },
  async executarPlano() { throw new Error('Adaptador macOS (app desktop) ainda não disponível nesta versão. Use o adaptador Web.'); },
};
