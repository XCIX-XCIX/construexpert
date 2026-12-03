/* Escola · ranking (/ranking/): geral, da minha profissão ou do meu estado; este mês ou desde sempre.
   Pontos: 10 por acerto na primeira tentativa de cada teste + 5 por aula concluída. */
(function(){
  "use strict";
  var CE = window.CE, el = CE.el, raiz = document.getElementById("ranking");
  if(!CE.configurado()){ CE.avisoNaoConfigurado(raiz); return; }
  var q = new URLSearchParams(location.search);
  var estado = {escopo: q.get("escopo") || "geral", periodo: q.get("periodo") || "mes"};

  function abas(opcoes, chave, rotulo){
    var g = el("div", {class:"abas", role:"tablist", "aria-label":rotulo});
    opcoes.forEach(function(o){
      var b = el("button", {class:"aba", type:"button", role:"tab", "aria-selected":String(estado[chave] === o[0]), text:o[1]});
      b.addEventListener("click", function(){ estado[chave] = o[0]; carregar(); });
      g.appendChild(b);
    });
    return g;
  }

  function render(d){
    raiz.innerHTML = "";
    raiz.appendChild(el("p", {class:"rotulo", text:"Escola ConstruExpert"}));
    raiz.appendChild(el("h1", {class:"t-disp", id:"t-ranking", style:"font-size:clamp(2rem,6vw,3rem);margin-top:10px", text:"Ranking"}));
    raiz.appendChild(el("p", {class:"suave", style:"margin:8px 0 22px", text:"10 pontos por acerto na primeira tentativa de cada teste e 5 pontos por aula concluída."}));
    raiz.appendChild(abas([["geral", "Geral"], ["perfil", "Minha profissão"], ["uf", "Meu estado"]], "escopo", "Quem entra no ranking"));
    raiz.appendChild(abas([["mes", "Este mês"], ["sempre", "Desde o início"]], "periodo", "Período"));
    if((estado.escopo === "perfil" && !d.meu_perfil) || (estado.escopo === "uf" && !d.minha_uf)){
      raiz.appendChild(el("div", {class:"aviso-box", style:"margin-top:14px"}, ["Para ver este ranking, informe a sua " + (estado.escopo === "uf" ? "UF" : "profissão") + " em ", el("a", {class:"link", href:"../entrar/?completar=1&volta=" + encodeURIComponent(location.pathname), text:"Meus dados"}), "."]));
      return;
    }
    var eu = d.eu || {};
    raiz.appendChild(el("div", {class:"numeros", style:"margin:14px 0 22px"}, [
      el("div", {class:"numero"}, [el("b", {text:String(eu.pontos || 0)}), el("span", {text:"seus pontos"})]),
      el("div", {class:"numero"}, [el("b", {text: eu.posicao ? eu.posicao + "º" : "–"}), el("span", {text:"sua posição"})]),
      el("div", {class:"numero"}, [el("b", {text:String(eu.participantes || 0)}), el("span", {text:"alunos pontuando"})])]));
    var lista = d.lista || [];
    if(!lista.length) raiz.appendChild(el("div", {class:"vazio"}, ["Ninguém pontuou ainda neste período. Faça o teste de uma aula e seja o primeiro. ", el("a", {class:"link", href:"../aluno/", text:"Ir para os meus cursos"})]));
    else {
      var tb = el("tbody");
      lista.forEach(function(x){
        tb.appendChild(el("tr", {class: x.eu ? "eu" : null}, [
          el("td", {text:x.posicao + "º"}), el("td", {}, [x.nome, x.eu ? el("b", {text:" (você)"}) : null]),
          el("td", {text:CE.PERFIS[x.perfil] || "–"}), el("td", {text:x.uf || "–"}), el("td", {style:"text-align:right;font-weight:700", text:String(x.pontos)})]));
      });
      raiz.appendChild(el("div", {class:"tabela-wrap"}, [el("table", {class:"tabela ranking-tabela"}, [
        el("thead", {}, [el("tr", {}, [el("th", {text:"#"}), el("th", {text:"Aluno"}), el("th", {text:"Profissão"}), el("th", {text:"UF"}), el("th", {style:"text-align:right", text:"Pontos"})])]), tb])]));
    }
    var pub = el("input", {type:"checkbox"}); pub.checked = d.ranking_publico !== false;
    pub.addEventListener("change", function(){
      pub.disabled = true;
      CE.rpc("definir_ranking_publico", {p_publico:pub.checked}).then(function(){ pub.disabled = false; CE.track("ranking_publico", {publico:pub.checked}); })
        .catch(function(){ pub.disabled = false; pub.checked = !pub.checked; alert("Não foi possível salvar agora."); });
    });
    raiz.appendChild(el("label", {class:"check", style:"margin-top:22px"}, [pub, el("span", {}, [el("b", {text:"Aparecer no ranking para os outros alunos"}), " (só o primeiro nome e a inicial do sobrenome). Desmarcado, só você vê a sua posição."])]));
  }

  function carregar(){
    history.replaceState(null, "", "?escopo=" + estado.escopo + "&periodo=" + estado.periodo);
    CE.rpc("ranking", {p_escopo:estado.escopo, p_periodo:estado.periodo}).then(function(d){ render(d); CE.track("ver_ranking", estado); })
      .catch(function(e){
        if(e && e.codigo === "login_necessario") return CE.irParaLogin(location.pathname + location.search);
        CE.aviso(raiz, "Não foi possível carregar o ranking agora.", "erro"); console.warn(e);
      });
  }

  CE.sessao().then(function(s){ if(!s) return CE.irParaLogin(location.pathname + location.search); carregar(); });
})();
