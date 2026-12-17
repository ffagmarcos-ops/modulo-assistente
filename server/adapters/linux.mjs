/* Adaptador Linux (app desktop) — PLANEJADO, ainda não implementado.
   Caminho técnico: AT-SPI (acessibilidade) + xdotool para ações; captura via PipeWire/ffmpeg x11grab. Varia conforme ambiente gráfico (X11/Wayland).
   Quando implementado, deve cumprir a mesma interface do adaptador Web
   (ver index.mjs): explorar(), executarPlano() e gerar os mesmos formatos
   de saída (base JSON, manual PDF, vídeos por módulo com .srt/.vtt). */
export default {
  id: 'linux',
  nome: 'Linux (app desktop)',
  disponivel: false,
  status: 'proxima-etapa',
  requisitos: 'AT-SPI (acessibilidade) + xdotool para ações; captura via PipeWire/ffmpeg x11grab. Varia conforme ambiente gráfico (X11/Wayland).',
  async explorar() { throw new Error('Adaptador Linux (app desktop) ainda não disponível nesta versão. Use o adaptador Web.'); },
  async executarPlano() { throw new Error('Adaptador Linux (app desktop) ainda não disponível nesta versão. Use o adaptador Web.'); },
};
