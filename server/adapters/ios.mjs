/* Adaptador iOS (app) — PLANEJADO, ainda não implementado.
   Caminho técnico: WebDriverAgent/XCTest via Appium para automação; gravação via ReplayKit (app) ou simulator. Exige um Mac e assinatura de desenvolvedor Apple.
   Quando implementado, deve cumprir a mesma interface do adaptador Web
   (ver index.mjs): explorar(), executarPlano() e gerar os mesmos formatos
   de saída (base JSON, manual PDF, vídeos por módulo com .srt/.vtt). */
export default {
  id: 'ios',
  nome: 'iOS (app)',
  disponivel: false,
  status: 'proxima-etapa',
  requisitos: 'WebDriverAgent/XCTest via Appium para automação; gravação via ReplayKit (app) ou simulator. Exige um Mac e assinatura de desenvolvedor Apple.',
  async explorar() { throw new Error('Adaptador iOS (app) ainda não disponível nesta versão. Use o adaptador Web.'); },
  async executarPlano() { throw new Error('Adaptador iOS (app) ainda não disponível nesta versão. Use o adaptador Web.'); },
};
