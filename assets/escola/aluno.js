/* Escola · área do aluno: cursos com progresso, certificados, pagamentos em aberto e dados. */
(function(){
  "use strict";
  var CE = window.CE, el = CE.el, raiz = document.getElementById("aluno");
  if(!CE.configurado()){ CE.avisoNaoConfigurado(raiz); return; }

  function linhaCurso(c){
    var pct = c.total ? Math.round(100 * c.concluidas / c.total) : 0;
    var ebook = c.tipo === "ebook" || c.tipo === "kit";
    var mini = el("div", {class:"mini"}, [c.capa_url ? el("img", {src:c.capa_url, alt:"", width:"51", height:"72", loading:"lazy"}) : el("span", {text:CE.TIPOS[c.tipo] || c.tipo})]);
    var acao = c.expirado ? el("a", {class:"btn btn-laranja btn-sm", href:"../curso/?p=" + encodeURIComponent(c.slug), text:"Renovar"})
      : c.link_externo ? el("a", {class:"btn btn-contorno btn-sm", href:c.link_externo, text:"Abrir"})
      : el("a", {class:"btn " + (pct === 100 && !ebook ? "btn-contorno" : "btn-preto") + " btn-sm", href:"../aula/?a=" + encodeURIComponent(c.proxima_aula), text: ebook ? "Baixar" : pct === 0 ? "Começar" : pct === 100 ? "Rever" : "Continuar"});
    return el("article", {class:"curso-linha"}, [mini, el("div", {}, [
      el("span", {class:"rotulo", text:(CE.TIPOS[c.tipo] || c.tipo) + (c.patrocinador ? " · apresentado por " + c.patrocinador.nome : "")}),
      el("h3", {text:c.titulo}),
      ebook ? null : el("div", {class:"barra", role:"progressbar", "aria-valuemin":"0", "aria-valuemax":"100", "aria-valuenow":String(pct), "aria-label":"Progresso"}, [el("i", {style:"width:" + pct + "%"})]),
      el("p", {class:"meta"}, [ebook ? "Liberado" : c.concluidas + " de " + c.total + " aulas · " + pct + "%",
        c.certificado ? " · " : null, c.certificado ? el("a", {class:"link", href:"../certificado/?c=" + encodeURIComponent(c.certificado), text:"certificado"}) : null,
        c.expira_em ? " · " + (c.expirado ? "acesso terminou em " : "acesso até ") + CE.data(c.expira_em) : null])
    ]), acao]);
  }

  /* Pontos, indique e ganhe e diagnóstico (recursos novos: se o banco ainda não tiver, a área funciona sem eles). */
  function extras(p){
    var alvo = document.getElementById("extras-aluno");
    var pend = null; try{ pend = JSON.parse(localStorage.getItem("ce-diagnostico") || "null"); }catch(e){}
    var salvar = pend ? CE.rpc("salvar_diagnostico", {p_respostas:pend}).then(function(){ try{ localStorage.removeItem("ce-diagnostico"); }catch(e){} CE.track("diagnostico_salvo", {depois_do_login:true}); }).catch(function(){}) : Promise.resolve();
    salvar.then(function(){
      return Promise.all([
        CE.rpc("ranking", {p_escopo:"geral", p_periodo:"mes"}).catch(function(){ return null; }),
        CE.rpc("minhas_indicacoes").catch(function(){ return null; }),
        CE.rpc("meu_diagnostico").catch(function(){ return undefined; })
      ]);
    }).then(function(r){
      var rk = r[0], ind = r[1], dg = r[2];
      if(rk && rk.eu){
        alvo.appendChild(el("a", {class:"extra-card", href:"../ranking/"}, [
          el("span", {class:"rotulo", text:"Seus pontos neste mês"}),
          el("b", {class:"extra-num", text:String(rk.eu.pontos || 0)}),
          el("span", {class:"suave", text: rk.eu.posicao ? rk.eu.posicao + "º lugar entre " + rk.eu.participantes + " alunos · ver o ranking" : "Responda os testes das aulas para entrar no ranking"})]));
      }
      if(ind && ind.ativo && ind.codigo){
        var link = new URL(CE.raiz + "escola/?ref=" + ind.codigo, location.href).href;
        var copiar = el("button", {class:"btn btn-contorno btn-sm", type:"button", text:"Copiar link"});
        copiar.addEventListener("click", function(){
          (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(function(){ copiar.textContent = "Copiado"; CE.track("indicacao_copiada", {}); setTimeout(function(){ copiar.textContent = "Copiar link"; }, 2000); }, function(){ prompt("Copie o link:", link); });
        });
        var wpp = el("a", {class:"btn btn-preto btn-sm", target:"_blank", rel:"noopener", href:"https://wa.me/?text=" + encodeURIComponent("Estou estudando na Escola ConstruExpert, cursos grátis para quem trabalha com obra. Entra pelo meu link: " + link), text:"Mandar no WhatsApp"});
        wpp.addEventListener("click", function(){ CE.track("indicacao_whatsapp", {}); });
        var pct = Math.min(100, Math.round(100 * (ind.valendo || 0) / Math.max(1, ind.meta)));
        alvo.appendChild(el("div", {class:"extra-card"}, [
          el("span", {class:"rotulo", text:"Indique e ganhe"}),
          el("p", {style:"margin:6px 0 10px", text: ind.premio_texto || ("Indique " + ind.meta + " colegas.")}),
          el("div", {class:"barra", role:"progressbar", "aria-valuemin":"0", "aria-valuemax":String(ind.meta), "aria-valuenow":String(ind.valendo || 0), "aria-label":"Indicações que já valem"}, [el("i", {style:"width:" + pct + "%"})]),
          el("p", {class:"pequeno suave", style:"margin-top:6px", text:(ind.valendo || 0) + " de " + ind.meta + " já valem · " + (ind.convidados || 0) + " cadastrados pelo seu link. Vale quando o colega conclui a primeira aula."}),
          (ind.premios && ind.premios.length) ? el("p", {class:"pequeno", style:"margin-top:6px"}, [el("b", {text:"Prêmio liberado: "}), ind.premios.map(function(x){ return x.produto; }).join(", "), "."]) : null,
          el("div", {style:"display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"}, [wpp, copiar]),
          el("p", {class:"pequeno suave", style:"margin-top:8px;word-break:break-all", text:link})]));
      }
      if(dg === null){
        alvo.appendChild(el("a", {class:"extra-card extra-destaque", href:"../diagnostico/"}, [
          el("span", {class:"rotulo", text:"1 minuto"}),
          el("b", {style:"font-family:var(--titulo);font-size:1.25rem;display:block;margin:6px 0", text:"Descubra por onde começar"}),
          el("span", {text:"Responda 5 perguntas e a escola monta o seu caminho."})]));
      }
    });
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
      raiz.appendChild(el("div", {id:"extras-aluno", class:"extras-aluno"}));
      extras(p);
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
