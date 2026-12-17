/* Adaptador Android (app) — PLANEJADO, ainda não implementado.
   Caminho técnico: ADB + UIAutomator/Appium para ler a árvore de elementos e tocar; gravação via screenrecord/scrcpy. Exige aparelho/emulador com depuração USB.
   Quando implementado, deve cumprir a mesma interface do adaptador Web
   (ver index.mjs): explorar(), executarPlano() e gerar os mesmos formatos
   de saída (base JSON, manual PDF, vídeos por módulo com .srt/.vtt). */
export default {
  id: 'android',
  nome: 'Android (app)',
  disponivel: false,
  status: 'proxima-etapa',
  requisitos: 'ADB + UIAutomator/Appium para ler a árvore de elementos e tocar; gravação via screenrecord/scrcpy. Exige aparelho/emulador com depuração USB.',
  async explorar() { throw new Error('Adaptador Android (app) ainda não disponível nesta versão. Use o adaptador Web.'); },
  async executarPlano() { throw new Error('Adaptador Android (app) ainda não disponível nesta versão. Use o adaptador Web.'); },
};
