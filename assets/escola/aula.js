/* Escola · aula: player (YouTube, Panda ou Bunny Stream protegido), áudio em até 3 vozes, texto, arquivo privado,
   quiz com pontos, marcar como concluída e próxima aula. */
(function(){
  "use strict";
  var CE = window.CE, el = CE.el, raiz = document.getElementById("aula");
  if(!CE.configurado()){ CE.avisoNaoConfigurado(raiz); return; }
  var id = new URLSearchParams(location.search).get("a");
  if(!id){ location.replace("../aluno/"); return; }
  var D = null, CFG = {}, EMAIL = null, timerMarca = null;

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

  /* ---------- Vídeo ---------- */
  function marcaDagua(alvo, texto){
    if(!texto) return;
    var m = el("div", {class:"marca-dagua", "aria-hidden":"true", text:texto});
    alvo.appendChild(m);
    function mover(){ m.style.left = (5 + Math.random() * 55) + "%"; m.style.top = (8 + Math.random() * 74) + "%"; }
    mover(); clearInterval(timerMarca); timerMarca = setInterval(mover, 5000);
  }
  function blocoVideo(a){
    var prot = a.protecao;
    if(prot && prot.erro){
      var msg = prot.erro === "limite_aparelhos"
        ? ["Esta conta já assistiu aulas em " + prot.limite + " aparelhos, o máximo permitido. Para liberar este aparelho, ", el("a", {class:"link", href:"https://wa.me/5551999713119?text=" + encodeURIComponent("Olá! Preciso liberar um aparelho na Escola ConstruExpert."), target:"_blank", rel:"noopener", text:"fale com a gente no WhatsApp"}), "."]
        : ["Não foi possível identificar este aparelho. Atualize a página ou use outro navegador."];
      return el("div", {class:"player player-vazio"}, [el("p", {}, msg)]);
    }
    if(!(a.video_embed_url && CE.videoPermitido(a.video_embed_url))) return el("div", {class:"player player-vazio"}, [el("p", {text:"Vídeo em breve."})]);
    var protegido = !!(prot && prot.ativa);
    var comMarca = protegido ? (prot.marca || EMAIL) : (CFG.marca_dagua === "todos" ? EMAIL : null);
    if(CFG.marca_dagua === "nenhum") comMarca = null;
    var ifr = el("iframe", {src:a.video_embed_url, title:a.titulo, allow:"accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture" + (comMarca ? "" : "; fullscreen"), allowfullscreen: comMarca ? null : true, loading:"lazy", referrerpolicy:"strict-origin-when-cross-origin"});
    var pl = el("div", {class:"player"}, [ifr]);
    if(!comMarca) return pl;
    // Com marca d'água: a tela cheia é do quadro inteiro, para o e-mail continuar por cima do vídeo.
    marcaDagua(pl, comMarca);
    var tela = el("button", {class:"btn btn-contorno btn-sm", type:"button", text:"Tela cheia"});
    tela.addEventListener("click", function(){ var f = pl.requestFullscreen || pl.webkitRequestFullscreen; if(f) f.call(pl); });
    return el("div", {}, [pl, el("div", {class:"player-barra"}, [protegido ? el("span", {class:"pequeno suave", text:"Vídeo protegido: o link vale só para a sua conta."}) : el("span"), tela])]);
  }

  /* ---------- Áudio ---------- */
  function blocoAudio(a){
    if(!a.audios || !a.audios.length || !D.logado) return null;
    var player = el("audio", {controls:true, preload:"none", style:"width:100%"});
    var nota = el("p", {class:"pequeno suave", style:"margin-top:6px"});
    var vozes = el("div", {class:"vozes", role:"radiogroup", "aria-label":"Voz"});
    var salva = null; try{ salva = localStorage.getItem("ce-voz"); }catch(e){}
    var escolhida = a.audios.filter(function(x){ return x.voz === salva; })[0] || a.audios[0];
    function carregar(v, tocar){
      escolhida = v;
      Array.prototype.forEach.call(vozes.children, function(b){ b.setAttribute("aria-checked", String(b.dataset.voz === v.voz)); });
      try{ localStorage.setItem("ce-voz", v.voz); }catch(e){}
      nota.textContent = "Preparando o áudio…";
      return CE.assinarArquivo(v.path, null, 3600).then(function(u){
        var t = player.currentTime || 0; player.src = u; nota.textContent = "";
        if(t) player.currentTime = t;
        if(tocar) player.play().catch(function(){});
      }).catch(function(){ nota.textContent = "Áudio indisponível agora."; });
    }
    a.audios.forEach(function(v){
      var b = el("button", {type:"button", class:"voz", role:"radio", "aria-checked":"false", "data-voz":v.voz, text:v.nome || ("Voz " + v.voz)});
      b.addEventListener("click", function(){ carregar(v, !player.paused); CE.track("audio_voz", {voz:v.voz}); });
      vozes.appendChild(b);
    });
    var vel = el("select", {"aria-label":"Velocidade", class:"vel"});
    ["1", "1.25", "1.5", "1.75"].forEach(function(x){ vel.appendChild(el("option", {value:x, text:x.replace(".", ",") + "x"})); });
    vel.addEventListener("change", function(){ player.playbackRate = Number(vel.value); });
    player.addEventListener("play", function once(){ CE.track("audio_play", {produto:D.produto.slug, aula:a.id, voz:escolhida.voz}); player.removeEventListener("play", once); });
    player.addEventListener("ratechange", function(){ if(String(player.playbackRate) !== vel.value) player.playbackRate = Number(vel.value); });
    var caixa = el("section", {class:"caixa-audio", "aria-label":"Ouvir esta aula"}, [
      el("div", {class:"caixa-audio-topo"}, [el("b", {text:"Ouça esta aula"}), el("span", {class:"pequeno suave", text:"no carro ou na obra"})]),
      el("div", {class:"caixa-audio-ctrl"}, [vozes, vel]), player, nota]);
    carregar(escolhida, false);
    return caixa;
  }

  /* ---------- Quiz ---------- */
  function blocoQuiz(a){
    if(!a.quiz || !D.logado) return null;
    var caixa = el("section", {class:"quiz", "aria-labelledby":"t-quiz"});
    var bt = el("button", {class:"btn btn-laranja", type:"button", text:"Fazer o teste (" + a.quiz + " pergunta" + (a.quiz > 1 ? "s" : "") + ")"});
    caixa.appendChild(el("h2", {id:"t-quiz", text:"Teste o que você aprendeu"}));
    caixa.appendChild(el("p", {class:"suave", text:"Cada acerto vale 10 pontos no ranking na primeira tentativa. Você pode refazer quantas vezes quiser para treinar."}));
    caixa.appendChild(bt);
    bt.addEventListener("click", function(){ bt.disabled = true; bt.textContent = "Carregando…"; abrirQuiz(caixa); });
    return caixa;
  }
  function abrirQuiz(caixa){
    CE.rpc("quiz_da_aula", {p_aula:id}).then(function(q){
      if(q.erro || !q.perguntas || !q.perguntas.length){ CE.aviso(caixa, "O teste desta aula não está disponível agora."); return; }
      caixa.innerHTML = "";
      caixa.appendChild(el("h2", {id:"t-quiz", tabindex:"-1", text:"Teste o que você aprendeu"}));
      if(q.ultima) caixa.appendChild(el("p", {class:"pequeno suave", text:"Sua última tentativa: " + q.ultima.acertos + " de " + q.ultima.total + "." + (q.ja_pontuou ? " Os pontos já foram somados; refazer serve para treinar." : "")}));
      var f = el("form", {class:"quiz-form", novalidate:true});
      q.perguntas.forEach(function(p, i){
        var fs = el("fieldset", {class:"quiz-p", "data-p":p.id}, [el("legend", {}, [el("span", {class:"quiz-n", text:String(i + 1)}), p.enunciado])]);
        p.opcoes.forEach(function(o, j){
          fs.appendChild(el("label", {class:"quiz-op"}, [el("input", {type:"radio", name:"p" + i, value:String(j)}), el("span", {text:o})]));
        });
        f.appendChild(fs);
      });
      var erro = el("p", {class:"erro-form", role:"alert"});
      var enviar = el("button", {class:"btn btn-preto", type:"submit", text:"Ver o resultado"});
      f.appendChild(erro); f.appendChild(enviar);
      f.addEventListener("submit", function(ev){
        ev.preventDefault();
        var resp = [], falta = 0;
        q.perguntas.forEach(function(p, i){ var m = f.querySelector('input[name="p' + i + '"]:checked'); if(m) resp.push({pergunta:p.id, escolha:Number(m.value)}); else falta++; });
        if(falta){ erro.textContent = falta === 1 ? "Falta responder 1 pergunta." : "Faltam " + falta + " perguntas."; return; }
        erro.textContent = ""; enviar.disabled = true; enviar.textContent = "Corrigindo…";
        CE.rpc("responder_quiz", {p_aula:id, p_respostas:resp}).then(function(r){ resultado(caixa, f, q, r); })
          .catch(function(){ enviar.disabled = false; enviar.textContent = "Ver o resultado"; erro.textContent = "Não foi possível corrigir agora. Tente de novo."; });
      });
      caixa.appendChild(f);
      caixa.querySelector("h2").focus();
      CE.track("quiz_aberto", {produto:D.produto.slug, aula:id});
    }).catch(function(){ CE.aviso(caixa, "O teste desta aula não está disponível agora."); });
  }
  function resultado(caixa, f, q, r){
    CE.track("quiz_respondido", {produto:D.produto.slug, aula:id, acertos:r.acertos, total:r.total, primeira:r.primeira});
    (r.correcao || []).forEach(function(c){
      var fs = f.querySelector('[data-p="' + c.pergunta + '"]'); if(!fs) return;
      fs.classList.add(c.acertou ? "certa" : "errada");
      fs.querySelectorAll("input").forEach(function(inp){
        inp.disabled = true;
        var lab = inp.parentNode, v = Number(inp.value);
        if(v === c.correta) lab.classList.add("op-certa");
        else if(v === c.escolha) lab.classList.add("op-errada");
      });
      fs.appendChild(el("p", {class:"quiz-exp"}, [el("b", {text: c.acertou ? "Certo. " : "Não foi dessa vez. "}), c.explicacao || ""]));
    });
    var bt = f.querySelector("button[type=submit]"); if(bt) bt.remove();
    var pct = r.total ? Math.round(100 * r.acertos / r.total) : 0;
    var placar = el("div", {class:"quiz-placar", role:"status", tabindex:"-1"}, [
      el("b", {text:r.acertos + " de " + r.total + " (" + pct + "%)"}),
      el("span", {text: r.primeira ? "+" + r.pontos + " pontos no ranking · você tem " + r.meus_pontos + " pontos" : "Treino: refazer não soma pontos · você tem " + r.meus_pontos + " pontos"})]);
    var de_novo = el("button", {class:"btn btn-contorno", type:"button", text:"Refazer"});
    de_novo.addEventListener("click", function(){ abrirQuiz(caixa); });
    caixa.insertBefore(placar, f);
    caixa.appendChild(el("div", {class:"aula-acoes", style:"border-top:0;margin-top:12px;padding-top:0"}, [de_novo, el("a", {class:"btn btn-contorno", href:"../ranking/", text:"Ver o ranking"})]));
    placar.focus();
    if(D.temAcesso && !D.aula.concluida && r.acertos > 0) concluir(true).then(function(){ var sel = document.querySelector('.aula-lado [aria-current] .ck'); if(sel){ sel.classList.add("ok"); sel.textContent = "✓"; } });
  }

  /* ---------- Tela ---------- */
  function render(){
    var a = D.aula, p = D.produto, idx = D.aulas.map(function(x){ return x.id; }).indexOf(a.id);
    var prox = D.aulas[idx + 1], ant = D.aulas[idx - 1];
    var feitas = D.aulas.filter(function(x){ return x.concluida; }).length;
    document.title = a.titulo + " · " + p.titulo;
    clearInterval(timerMarca);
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
    if(a.tipo === "video" || a.video_embed_url || a.protecao) corpo.appendChild(blocoVideo(a));
    var au = blocoAudio(a); if(au) corpo.appendChild(au);
    if(a.texto){ var tx = el("div", {class:"texto-aula", style:"margin-top:22px"}); tx.appendChild(CE.textoAula(a.texto)); corpo.appendChild(tx); }
    if(a.arquivo_path){
      var bt = el("button", {class:"btn btn-laranja", type:"button", text:"Baixar"});
      bt.addEventListener("click", function(){ baixar(a, bt); });
      corpo.appendChild(el("div", {class:"arquivo", style:"margin-top:22px"}, [el("span", {class:"ic", "aria-hidden":"true", text:(a.arquivo_path.split(".").pop() || "").toUpperCase()}), el("div", {style:"flex:1"}, [el("b", {text:a.arquivo_nome || "Arquivo"}), el("p", {class:"pequeno suave", text:"O link de download vale por 1 minuto."})]), bt]));
    }
    var qz = blocoQuiz(a); if(qz) corpo.appendChild(qz);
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

  var cfg = CE.rpc("config_publica").catch(function(){ return {}; });
  Promise.all([CE.rpc("aula_detalhe", {p_aula:id, p_aparelho:CE.aparelho(), p_aparelho_desc:CE.descricaoAparelho()}), CE.sessao(), cfg]).then(function(r){
    D = r[0]; CFG = r[2] || {};
    if(D.erro === "login_necessario") return CE.irParaLogin(location.pathname + location.search);
    if(D.erro === "sem_acesso") return location.replace("../curso/?p=" + encodeURIComponent(D.produto_slug));
    if(D.erro){ CE.aviso(raiz, "Aula não encontrada.", "erro"); return; }
    D.logado = !!r[1];
    EMAIL = r[1] && r[1].user ? r[1].user.email : null;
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
