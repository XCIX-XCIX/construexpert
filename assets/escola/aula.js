/* Escola · aula: player (Panda Video ou Bunny Stream), texto, arquivo privado, marcar como concluída, próxima aula. */
(function(){
  "use strict";
  var CE = window.CE, el = CE.el, raiz = document.getElementById("aula");
  if(!CE.configurado()){ CE.avisoNaoConfigurado(raiz); return; }
  var id = new URLSearchParams(location.search).get("a");
  if(!id){ location.replace("../aluno/"); return; }
  var D = null;

  function baixar(a, bt){
    bt.disabled = true; var t = bt.textContent; bt.textContent = "Preparando…";
    CE.assinarArquivo(a.arquivo_path, a.arquivo_nome).then(function(u){
      CE.track("arquivo_baixado", {produto:D.produto.slug, aula:a.id});
      // e-book: registra como concluído antes de baixar (o download pode interromper chamadas em andamento)
      var antes = (D.produto.tipo === "ebook" && !a.concluida && D.temAcesso) ? concluir(true) : Promise.resolve();
      return antes.then(function(){ location.href = u; setTimeout(function(){ bt.disabled = false; bt.textContent = t; }, 1500); });
    }).catch(function(e){ bt.disabled = false; bt.textContent = t; alert(e.codigo === "login_necessario" ? "Entre de novo para baixar." : "Arquivo indisponível no momento. Avise a gente pelo WhatsApp."); });
  }

  function concluir(silencioso){
    return CE.rpc("concluir_aula", {p_aula:id}).then(function(r){
      CE.track("aula_concluida", {produto:D.produto.slug, concluidas:r.concluidas, total:r.total});
      D.aula.concluida = true;
      D.aulas.forEach(function(x){ if(x.id === id) x.concluida = true; });
      if(r.certificado && r.certificado.codigo) D.certificado = r.certificado.codigo;
      D.precisaNome = r.certificado && r.certificado.motivo === "precisa_nome";
      if(!silencioso) render();
      return r;
    }).catch(function(e){ if(!silencioso) alert(e.codigo === "login_necessario" ? "Entre para registrar o seu progresso." : "Não foi possível registrar agora."); });
  }

  function render(){
    var a = D.aula, p = D.produto, idx = D.aulas.map(function(x){ return x.id; }).indexOf(a.id);
    var prox = D.aulas[idx + 1], ant = D.aulas[idx - 1];
    var feitas = D.aulas.filter(function(x){ return x.concluida; }).length;
    document.title = a.titulo + " · " + p.titulo;
    raiz.innerHTML = "";
    var lado = el("aside", {class:"aula-lado", "aria-label":"Aulas"}, [
      el("header", {}, [el("a", {href:"../curso/?p=" + encodeURIComponent(p.slug), text:p.titulo}),
        el("div", {class:"barra"}, [el("i", {style:"width:" + Math.round(100 * feitas / Math.max(1, D.aulas.length)) + "%"})]),
        el("p", {class:"pequeno suave", style:"margin-top:6px", text:feitas + " de " + D.aulas.length + " concluídas"})]),
      el("ol", {}, D.aulas.map(function(x, i){
        return el("li", {}, [el("a", {href:"?a=" + encodeURIComponent(x.id), "aria-current": x.id === a.id ? "page" : null}, [el("span", {class:"ck" + (x.concluida ? " ok" : ""), "aria-hidden":"true", text: x.concluida ? "✓" : String(i + 1)}), el("span", {}, [x.titulo, x.concluida ? el("span", {class:"sr", text:" (concluída)"}) : null])])]);
      }))
    ]);
    var corpo = el("article", {}, [
      el("p", {class:"rotulo", text:"Aula " + (idx + 1) + " de " + D.aulas.length + (p.patrocinador ? " · apresentado por " + p.patrocinador.nome : "")}),
      el("h1", {class:"t-disp", style:"font-size:clamp(1.7rem,4.6vw,2.5rem);margin:10px 0 18px", text:a.titulo})
    ]);
    if(a.aviso) corpo.appendChild(el("div", {class:"aviso-box", style:"margin-bottom:20px", text:a.aviso}));
    if(a.tipo === "video" || a.video_embed_url){
      if(a.video_embed_url && CE.videoPermitido(a.video_embed_url)){
        corpo.appendChild(el("div", {class:"player"}, [el("iframe", {src:a.video_embed_url, title:a.titulo, allow:"accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture; fullscreen", allowfullscreen:true, loading:"lazy", referrerpolicy:"strict-origin-when-cross-origin"})]));
      } else {
        corpo.appendChild(el("div", {class:"player player-vazio"}, [el("p", {text:"Vídeo em breve."})]));
      }
    }
    if(a.texto){ var tx = el("div", {class:"texto-aula", style:"margin-top:22px"}); tx.appendChild(CE.textoAula(a.texto)); corpo.appendChild(tx); }
    if(a.arquivo_path){
      var bt = el("button", {class:"btn btn-laranja", type:"button", text:"Baixar"});
      bt.addEventListener("click", function(){ baixar(a, bt); });
      corpo.appendChild(el("div", {class:"arquivo", style:"margin-top:22px"}, [el("span", {class:"ic", "aria-hidden":"true", text:(a.arquivo_path.split(".").pop() || "").toUpperCase()}), el("div", {style:"flex:1"}, [el("b", {text:a.arquivo_nome || "Arquivo"}), el("p", {class:"pequeno suave", text:"O link de download vale por 1 minuto."})]), bt]));
    }
    if(D.certificado) corpo.appendChild(el("div", {class:"aviso-box ok", style:"margin-top:24px"}, [el("b", {text:"Parabéns, você concluiu! "}), "Seu certificado está pronto: ", el("a", {class:"link", href:"../certificado/?c=" + encodeURIComponent(D.certificado), text:"ver o certificado"}), "."]));
    else if(D.precisaNome) corpo.appendChild(el("div", {class:"aviso-box", style:"margin-top:24px"}, ["Você concluiu todas as aulas. Para emitir o certificado, ", el("a", {class:"link", href:"../entrar/?completar=1&volta=" + encodeURIComponent(location.pathname + location.search), text:"preencha o seu nome"}), " e volte aqui."]));
    var acoes = el("div", {class:"aula-acoes"});
    if(D.temAcesso && p.tipo !== "ebook"){
      if(a.concluida) acoes.appendChild(el("span", {class:"selo", style:"align-self:center", text:"✓ Concluída"}));
      else { var c = el("button", {class:"btn btn-preto", type:"button", text:"Marcar como concluída"}); c.addEventListener("click", function(){ c.disabled = true; concluir(false); }); acoes.appendChild(c); }
    }
    if(!D.temAcesso) acoes.appendChild(el("a", {class:"btn btn-laranja", href:"../curso/?p=" + encodeURIComponent(p.slug), text:"Esta é uma prévia. Ver o curso completo"}));
    if(ant) acoes.appendChild(el("a", {class:"btn btn-contorno", href:"?a=" + encodeURIComponent(ant.id), text:"← Anterior"}));
    if(prox) acoes.appendChild(el("a", {class:"btn btn-laranja", href:"?a=" + encodeURIComponent(prox.id), text:"Próxima aula →"}));
    corpo.appendChild(acoes);
    raiz.appendChild(el("div", {class:"aula-wrap"}, [corpo, lado]));
    var h = corpo.querySelector("h1"); if(h){ h.tabIndex = -1; }
  }

  Promise.all([CE.rpc("aula_detalhe", {p_aula:id}), CE.sessao()]).then(function(r){
    D = r[0];
    if(D.erro === "login_necessario") return CE.irParaLogin(location.pathname + location.search);
    if(D.erro === "sem_acesso") return location.replace("../curso/?p=" + encodeURIComponent(D.produto_slug));
    if(D.erro){ CE.aviso(raiz, "Aula não encontrada.", "erro"); return; }
    D.logado = !!r[1];
    // aula fechada só chega aqui com acesso ativo; na prévia, confere se a pessoa está inscrita
    D.temAcesso = !!r[1];
    if(D.aula.previa && r[1]){
      return CE.rpc("produto_detalhe", {p_slug:D.produto.slug}).then(function(pd){ D.temAcesso = !!(pd.meu_acesso && pd.meu_acesso.status === "ativo"); render(); });
    }
    if(D.aula.previa) D.temAcesso = false;
    render();
    CE.track("ver_aula", {produto:D.produto.slug, aula:id});
  }).catch(function(e){ CE.aviso(raiz, "Não foi possível carregar a aula agora.", "erro"); console.warn(e); });
})();
