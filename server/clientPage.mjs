/* ==========================================================================
   PÁGINA PUBLICADA DO CLIENTE
   --------------------------------------------------------------------------
   Gera pagina-cliente/index.html: página estática na identidade Guia com
   nome/foto do assistente, vídeos em partes, manual e o chat incorporável
   funcionando na própria página (base embutida no HTML).
   Abre com duplo clique (file://) — vídeos referenciados por caminho
   relativo ../video-... — e pode ser hospedada como está, junto da pasta
   do pacote.
   ========================================================================== */
const esc = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* Chat incorporável autossuficiente (mesma ideia do widget do portal):
   foto+nome do assistente, responde por FAQ/módulos/passos da base. */
export function buildChatWidgetHtml(guide) {
  const base = {
    sistema: guide.sistema,
    assistente: {
      nome: guide.assistente?.nome || 'Assistente',
      saudacao: guide.assistente?.saudacao || 'Olá! Como posso ajudar?',
      foto: guide.assistente?.avatar?.fotoDataUri || '',
    },
    faq: guide.faq || [],
    modulos: (guide.modulos || []).map((m) => ({
      nome: m.nome, descricao: m.descricao,
      passos: m.telas?.[0]?.passos || [],
      campos: (m.telas?.[0]?.campos || []).map((c) => c.nome),
      botoes: (m.telas?.[0]?.botoes || []).map((b) => b.nome),
    })),
    gatilhos: guide.gatilhos || [],
  };
  return `
<style>
.agy-fab{position:fixed;right:22px;bottom:22px;width:68px;height:68px;border-radius:50%;border:3px solid #38BDF8;overflow:hidden;cursor:pointer;box-shadow:0 10px 30px rgba(0,0,0,.5);z-index:99999;background:#101D33;padding:0}
.agy-fab img{width:100%;height:100%;object-fit:cover;display:block}
.agy-box{position:fixed;right:22px;bottom:102px;width:min(380px,92vw);height:min(540px,76vh);background:#060C18;color:#F1F5F9;border:1px solid #1E3A5F;border-radius:18px;box-shadow:0 24px 60px rgba(0,0,0,.6);z-index:99999;display:none;flex-direction:column;overflow:hidden;font-family:Arial,Helvetica,sans-serif}
.agy-box.aberto{display:flex}
.agy-head{display:flex;gap:12px;align-items:center;background:linear-gradient(135deg,#101D33,#2563EB);padding:14px 16px}
.agy-head img{width:48px;height:48px;border-radius:50%;object-fit:cover;border:2px solid #38BDF8}
.agy-head strong{font-size:17px;display:block}.agy-head span{font-size:12px;color:#BAE6FD}
.agy-msgs{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px}
.agy-msg{max-width:86%;padding:10px 13px;border-radius:14px;line-height:1.45;font-size:14px;white-space:pre-wrap}
.agy-bot{background:#101D33;border:1px solid #1E3A5F;align-self:flex-start;border-bottom-left-radius:4px}
.agy-user{background:#2563EB;align-self:flex-end;border-bottom-right-radius:4px}
.agy-form{display:flex;gap:8px;padding:12px;border-top:1px solid #1E3A5F}
.agy-form input{flex:1;background:#101D33;border:1px solid #1E3A5F;border-radius:10px;color:#F1F5F9;padding:11px 12px;font-size:14px;outline:none}
.agy-form button{background:#2563EB;color:#fff;border:0;border-radius:10px;padding:0 18px;font-weight:700;cursor:pointer}
</style>
<button class="agy-fab" id="agyFab" title="Falar com o assistente"><img id="agyFabImg" alt="Assistente"/></button>
<div class="agy-box" id="agyBox">
  <div class="agy-head"><img id="agyHeadImg" alt=""/><div><strong id="agyNome"></strong><span id="agySistema"></span></div></div>
  <div class="agy-msgs" id="agyMsgs"></div>
  <form class="agy-form" id="agyForm"><input id="agyInput" placeholder="Pergunte como usar o sistema..." autocomplete="off"/><button type="submit">Enviar</button></form>
</div>
<script>
(function(){
  var BASE = ${JSON.stringify(base).replace(/</g, '\\u003c')};
  var fab=document.getElementById('agyFab'), box=document.getElementById('agyBox'),
      msgs=document.getElementById('agyMsgs'), form=document.getElementById('agyForm'),
      input=document.getElementById('agyInput');
  document.getElementById('agyFabImg').src=BASE.assistente.foto;
  document.getElementById('agyHeadImg').src=BASE.assistente.foto;
  document.getElementById('agyNome').textContent=BASE.assistente.nome;
  document.getElementById('agySistema').textContent='Guia do sistema '+BASE.sistema;
  function norm(s){return String(s||'').toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g,'');}
  function add(texto,quem){var d=document.createElement('div');d.className='agy-msg '+(quem==='user'?'agy-user':'agy-bot');d.textContent=texto;msgs.appendChild(d);msgs.scrollTop=msgs.scrollHeight;}
  function responder(pergunta){
    var q=norm(pergunta), melhor=null, pontos=0;
    function avaliar(texto,resposta){
      var palavras=norm(texto).split(/\\W+/).filter(function(w){return w.length>3;});
      var p=palavras.filter(function(w){return q.indexOf(w)>=0;}).length;
      if(p>pontos){pontos=p;melhor=resposta;}
    }
    BASE.gatilhos.forEach(function(g){avaliar(g.frase,g.resposta);});
    BASE.faq.forEach(function(f){avaliar(f.pergunta,f.resposta);});
    BASE.modulos.forEach(function(m){
      avaliar('como usar '+m.nome+' '+m.campos.join(' ')+' '+m.botoes.join(' '),
        m.descricao+'\\n\\nPasso a passo:\\n'+m.passos.map(function(p,i){return (i+1)+'. '+p;}).join('\\n'));
    });
    if(melhor&&pontos>0)return melhor;
    return 'Ainda não sei responder isso. Posso ajudar com: '+BASE.modulos.map(function(m){return m.nome;}).join(', ')+'. Pergunte, por exemplo: "como usar '+(BASE.modulos[0]?BASE.modulos[0].nome:'o sistema')+'?"';
  }
  var saudou=false;
  fab.addEventListener('click',function(){
    box.classList.toggle('aberto');
    if(box.classList.contains('aberto')&&!saudou){saudou=true;add(BASE.assistente.saudacao,'bot');}
    if(box.classList.contains('aberto'))input.focus();
  });
  form.addEventListener('submit',function(ev){
    ev.preventDefault();
    var texto=input.value.trim(); if(!texto)return;
    add(texto,'user'); input.value='';
    setTimeout(function(){add(responder(texto),'bot');},350);
  });
})();
</script>`;
}

export function buildClientPageHtml(guide, videos = []) {
  const nome = guide.assistente?.nome || 'Assistente';
  const foto = guide.assistente?.avatar?.fotoDataUri || '';
  const data = new Date().toLocaleDateString('pt-BR');
  const vids = videos.map((v, i) => {
    const mp4 = v.arquivo ? v.arquivo.replace(/\.webm$/, '.mp4') : '';
    const webm = v.arquivo || '';
    return `<article class="video-card">
      <h3>Parte ${i + 1} — ${esc(v.titulo.replace(/^Tutorial — /, ''))}</h3>
      <video controls preload="metadata" playsinline>
        ${mp4 ? `<source src="../${esc(mp4)}" type="video/mp4"/>` : ''}
        ${webm ? `<source src="../${esc(webm)}" type="video/webm"/>` : ''}
        Seu navegador não reproduz vídeo HTML5.
      </video>
      <p class="meta">${v.duracaoSegundos ? `${v.duracaoSegundos}s • ` : ''}${v.narracaoMp3 ? 'com narração por voz • ' : ''}legenda queimada + arquivo .srt no pacote</p>
    </article>`;
  }).join('');
  const mods = (guide.modulos || []).map((m) => `
    <article class="modulo"><h3>${esc(m.nome)}</h3><p>${esc(m.descricao)}</p>
    <ol>${(m.telas?.[0]?.passos || []).map((p) => `<li>${esc(p)}</li>`).join('')}</ol></article>`).join('');
  const faqs = (guide.faq || []).slice(0, 12).map((f) =>
    `<details><summary>${esc(f.pergunta)}</summary><p>${esc(f.resposta)}</p></details>`).join('');

  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>Tutoriais — ${esc(guide.sistema)} | Guia</title>
<style>
  *{box-sizing:border-box} body{margin:0;font-family:Arial,Helvetica,sans-serif;background:#060C18;color:#F1F5F9;line-height:1.55}
  header{background:linear-gradient(135deg,#060C18,#101D33 55%,#2563EB);padding:56px 24px 44px;text-align:center}
  .marca{font-size:20px;font-weight:800;letter-spacing:3px;color:#38BDF8;margin:0}
  h1{font-size:clamp(30px,5vw,48px);margin:10px 0 6px}
  .sub{color:#CBD5E1;max-width:640px;margin:0 auto}
  .assistente{display:inline-flex;align-items:center;gap:16px;margin-top:28px;background:rgba(255,255,255,.07);border:1px solid rgba(56,189,248,.5);border-radius:18px;padding:14px 22px 14px 14px;text-align:left}
  .assistente img{width:76px;height:76px;border-radius:50%;object-fit:cover;border:3px solid #38BDF8}
  .assistente strong{font-size:22px;display:block}.assistente span{color:#CBD5E1;font-size:14px}
  main{max-width:980px;margin:0 auto;padding:36px 20px 90px}
  h2{color:#38BDF8;border-bottom:2px solid #1E3A5F;padding-bottom:8px;margin-top:44px}
  .videos{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:20px}
  .video-card,.modulo{background:#101D33;border:1px solid #1E3A5F;border-radius:16px;padding:18px}
  .video-card video{width:100%;border-radius:10px;background:#000}
  .meta{color:#94A3B8;font-size:13px;margin:8px 0 0}
  .botoes{display:flex;gap:12px;flex-wrap:wrap;margin-top:18px}
  .btn{background:#2563EB;color:#fff;text-decoration:none;font-weight:700;padding:13px 22px;border-radius:12px}
  .btn.sec{background:transparent;border:1px solid #38BDF8;color:#38BDF8}
  details{background:#101D33;border:1px solid #1E3A5F;border-radius:12px;padding:14px 18px;margin:10px 0}
  summary{cursor:pointer;font-weight:700}
  footer{text-align:center;color:#64748B;font-size:13px;padding:26px}
</style></head><body>
<header>
  <p class="marca">GUIA</p>
  <h1>Tutoriais do ${esc(guide.sistema)}</h1>
  <p class="sub">Vídeos em partes, manual completo e um assistente para tirar dúvidas — tudo num lugar só.</p>
  <div class="assistente">${foto ? `<img src="${foto}" alt="${esc(nome)}"/>` : ''}<div>
    <strong>${esc(nome)}</strong><span>${esc(guide.assistente?.saudacao || 'Seu guia neste sistema.')} Clique na foto no canto da tela para conversar.</span>
  </div></div>
  <div class="botoes" style="justify-content:center">
    <a class="btn" href="../manual.pdf">Baixar o manual (PDF)</a>
    <a class="btn sec" href="#videos">Assistir aos vídeos</a>
  </div>
</header>
<main>
  <h2 id="videos">Vídeos tutoriais</h2>
  <div class="videos">${vids || '<p>Nenhum vídeo neste pacote.</p>'}</div>
  <h2>Módulos do sistema</h2>
  ${mods}
  <h2>Perguntas frequentes</h2>
  ${faqs}
</main>
<footer>Página gerada pelo Guia em ${data} — crie e leia tutoriais passo a passo.</footer>
${buildChatWidgetHtml(guide)}
</body></html>`;
}
