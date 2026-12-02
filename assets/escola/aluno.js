/* Escola · área do aluno: cursos com progresso, certificados, pagamentos em aberto e dados. */
(function(){
  "use strict";
  var CE = window.CE, el = CE.el, raiz = document.getElementById("aluno");
  if(!CE.configurado()){ CE.avisoNaoConfigurado(raiz); return; }

  function linhaCurso(c){
    var pct = c.total ? Math.round(100 * c.concluidas / c.total) : 0;
    var ebook = c.tipo === "ebook" || c.tipo === "kit";
    var mini = el("div", {class:"mini"}, [c.capa_url ? el("img", {src:c.capa_url, alt:"", width:"51", height:"72", loading:"lazy"}) : el("span", {text:CE.TIPOS[c.tipo] || c.tipo})]);
    var acao = c.link_externo ? el("a", {class:"btn btn-contorno btn-sm", href:c.link_externo, text:"Abrir"})
      : el("a", {class:"btn " + (pct === 100 && !ebook ? "btn-contorno" : "btn-preto") + " btn-sm", href:"../aula/?a=" + encodeURIComponent(c.proxima_aula), text: ebook ? "Baixar" : pct === 0 ? "Começar" : pct === 100 ? "Rever" : "Continuar"});
    return el("article", {class:"curso-linha"}, [mini, el("div", {}, [
      el("span", {class:"rotulo", text:(CE.TIPOS[c.tipo] || c.tipo) + (c.patrocinador ? " · apresentado por " + c.patrocinador.nome : "")}),
      el("h3", {text:c.titulo}),
      ebook ? null : el("div", {class:"barra", role:"progressbar", "aria-valuemin":"0", "aria-valuemax":"100", "aria-valuenow":String(pct), "aria-label":"Progresso"}, [el("i", {style:"width:" + pct + "%"})]),
      el("p", {class:"meta"}, [ebook ? "Liberado" : c.concluidas + " de " + c.total + " aulas · " + pct + "%",
        c.certificado ? " · " : null, c.certificado ? el("a", {class:"link", href:"../certificado/?c=" + encodeURIComponent(c.certificado), text:"certificado"}) : null])
    ]), acao]);
  }

  CE.sessao().then(function(s){
    if(!s){ CE.irParaLogin(location.pathname); return; }
    return CE.rpc("minha_area").then(function(d){
      var p = d.perfil || {};
      raiz.innerHTML = "";
      var sair = el("button", {class:"btn btn-contorno btn-sm", type:"button", text:"Sair"});
      sair.addEventListener("click", function(){ CE.sair(); location.href = "../escola/"; });
      raiz.appendChild(el("div", {style:"display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap"}, [
        el("div", {}, [el("p", {class:"rotulo", text:"Minha área"}), el("h1", {class:"t-disp", id:"t-aluno", style:"font-size:clamp(2rem,6vw,3rem);margin-top:10px", text:"Olá" + (p.nome ? ", " + p.nome.split(" ")[0] : "") + "."})]),
        el("div", {style:"display:flex;gap:8px;flex-wrap:wrap"}, [p.papel === "patrocinador" ? el("a", {class:"btn btn-preto btn-sm", href:"../patrocinador/", text:"Painel da marca"}) : null, p.papel === "admin" ? el("a", {class:"btn btn-preto btn-sm", href:"../admin/", text:"Área do fundador"}) : null, el("a", {class:"btn btn-contorno btn-sm", href:"../entrar/?completar=1&volta=" + encodeURIComponent(location.pathname), text:"Meus dados"}), sair])
      ]));
      if(!p.completo) raiz.appendChild(el("div", {class:"aviso-box", style:"margin-top:22px"}, ["Complete o seu cadastro (nome e perfil) para receber os certificados. ", el("a", {class:"link", href:"../entrar/?completar=1&volta=" + encodeURIComponent(location.pathname), text:"Completar agora"})]));
      (d.pedidos_abertos || []).forEach(function(pe){
        raiz.appendChild(el("div", {class:"aviso-box", style:"margin-top:14px"}, ["Pagamento em aberto: ", el("b", {text:pe.produto}), ". O acesso é liberado assim que o pagamento for confirmado. ",
          pe.link ? el("a", {class:"link", href:pe.link, target:"_blank", rel:"noopener", text:"Abrir o pagamento"}) : el("a", {class:"link", href:"../curso/?p=" + encodeURIComponent(pe.slug), text:"Ver"})]));
      });
      var cursos = d.cursos || [];
      var sec = el("section", {style:"margin-top:40px"}, [el("h2", {class:"t-disp", style:"font-size:1.6rem;margin-bottom:16px", text:"Meus cursos e materiais"})]);
      if(!cursos.length) sec.appendChild(el("div", {class:"vazio"}, ["Você ainda não começou nada. ", el("a", {class:"link", href:"../escola/", text:"Ver o catálogo da escola"})]));
      else sec.appendChild(el("div", {class:"cursos"}, cursos.map(linhaCurso)));
      raiz.appendChild(sec);
      var certs = d.certificados || [];
      var sc = el("section", {style:"margin-top:44px"}, [el("h2", {class:"t-disp", style:"font-size:1.6rem;margin-bottom:16px", text:"Certificados"})]);
      if(!certs.length) sc.appendChild(el("p", {class:"suave", text:"Conclua todas as aulas de um minicurso, curso ou trilha e o certificado aparece aqui."}));
      else sc.appendChild(el("div", {class:"certs"}, certs.map(function(c){ return el("a", {class:"cert-card", href:"../certificado/?c=" + encodeURIComponent(c.codigo)}, [el("b", {text:c.produto}), el("span", {text:"Código " + c.codigo + " · " + CE.data(c.emitido_em)})]); })));
      raiz.appendChild(sc);
      raiz.appendChild(el("section", {style:"margin-top:44px", class:"caixa"}, [el("h2", {style:"font-family:var(--titulo);font-size:1.2rem", text:"Seus dados e permissões"}),
        el("p", {class:"suave", style:"margin-top:8px"}, ["E-mail: ", el("b", {text:p.email || ""}), " · Conteúdos do ConstruExpert: ", el("b", {text:p.consent_ce ? "sim" : "não"}), " · Contato de marcas parceiras: ", el("b", {text:p.consent_parceiros ? "sim" : "não"}), ". ",
          el("a", {class:"link", href:"../entrar/?completar=1&volta=" + encodeURIComponent(location.pathname), text:"Alterar"})])]));
      CE.track("ver_area_aluno", {cursos:cursos.length});
    });
  }).catch(function(e){
    if(e && e.codigo === "login_necessario") return CE.irParaLogin(location.pathname);
    CE.aviso(raiz, "Não foi possível carregar a sua área agora. Tente de novo em instantes.", "erro"); console.warn(e);
  });
})();
