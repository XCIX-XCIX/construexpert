/* Escola · diagnóstico de entrada (/diagnostico/): 5 perguntas, uma por tela, e o caminho recomendado.
   Funciona sem login (recomendação pública); com login, salva o diagnóstico e completa o perfil.
   Sem login, guarda as respostas e salva depois do primeiro acesso (área do aluno).
   Se CE_CONFIG.DIAGNOSTICO_IA estiver ligado, pede à função do servidor um plano escrito para a pessoa. */
(function(){
  "use strict";
  var CE = window.CE, el = CE.el, raiz = document.getElementById("diag");
  if(!CE.configurado()){ CE.avisoNaoConfigurado(raiz); return; }

  var UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
  var PERGUNTAS = [
    {id:"perfil", t:"O que você faz na obra?", op:[
      ["pedreiro-pintor", "Pedreiro ou pintor", "Alvenaria, reboco, piso, pintura"],
      ["eletricista-encanador", "Eletricista ou encanador", "Instalações elétricas e hidráulicas"],
      ["mestre-obras", "Mestre de obras ou empreiteiro", "Toco a obra e a equipe"],
      ["engenheiro-arquiteto", "Engenheiro ou arquiteto", "Projeto, cálculo e acompanhamento"],
      ["loja-industria", "Loja ou indústria", "Vendo material ou atendo profissionais"],
      ["outro", "Outra atividade", "Estou começando ou faço outra coisa"]]},
    {id:"objetivo", t:"O que você mais quer melhorar agora?", op:[
      ["cobrar-melhor", "Cobrar melhor", "Orçar sem prejuízo e receber o combinado"],
      ["mais-clientes", "Conseguir mais clientes", "Ser encontrado e fechar mais serviço"],
      ["seguranca", "Trabalhar com segurança", "NRs, EPI, altura e canteiro"],
      ["ler-projeto", "Ler planta e projeto", "Entender o desenho antes de executar"],
      ["gestao-obra", "Organizar a obra", "Prazo, equipe, material e cliente"],
      ["tecnica", "Melhorar a técnica", "Executar melhor e evitar retrabalho"]]},
    {id:"experiencia", t:"Há quanto tempo você trabalha na área?", op:[
      ["ate-2", "Até 2 anos", ""], ["2-10", "De 2 a 10 anos", ""], ["10+", "Mais de 10 anos", ""]]},
    {id:"trabalho", t:"Como você trabalha hoje?", op:[
      ["autonomo", "Por conta própria", "Pego serviço direto com o cliente"],
      ["empregado", "Empregado", "Trabalho para uma empresa ou construtora"],
      ["empresa", "Tenho empresa ou equipe", "Contrato e coordeno outras pessoas"]]},
    {id:"uf", t:"Em que estado você trabalha?", uf:true}
  ];
  var R = {}, passo = 0;

  function cabecalho(){
    return el("div", {}, [
      el("p", {class:"rotulo", text:"Diagnóstico · " + (passo + 1) + " de " + PERGUNTAS.length}),
      el("div", {class:"barra", style:"margin:10px 0 22px", role:"progressbar", "aria-valuemin":"1", "aria-valuemax":String(PERGUNTAS.length), "aria-valuenow":String(passo + 1), "aria-label":"Progresso do diagnóstico"},
        [el("i", {style:"width:" + Math.round(100 * (passo + 1) / PERGUNTAS.length) + "%"})])]);
  }

  function tela(){
    var q = PERGUNTAS[passo];
    raiz.innerHTML = "";
    raiz.appendChild(cabecalho());
    var h = el("h1", {class:"t-disp", id:"t-diag", tabindex:"-1", style:"font-size:clamp(1.7rem,5vw,2.4rem)", text:q.t});
    raiz.appendChild(h);
    var f = el("form", {class:"form", style:"margin-top:20px", novalidate:true});
    if(q.uf){
      var s = el("select", {id:"d-uf", name:"uf"}, [el("option", {value:"", text:"Escolha o estado"})].concat(UFS.map(function(u){ var o = el("option", {value:u, text:u}); if(R.uf === u) o.selected = true; return o; })));
      f.appendChild(el("div", {class:"campo"}, [el("label", {for:"d-uf", text:"Estado"}), s]));
      var bt = el("button", {class:"btn btn-laranja btn-grande btn-bloco", type:"submit", text:"Ver o meu caminho"});
      f.appendChild(bt);
      f.addEventListener("submit", function(ev){ ev.preventDefault(); R.uf = s.value || null; concluir(); });
    } else {
      var grade = el("div", {class:"opcoes diag-opcoes", role:"radiogroup", "aria-labelledby":"t-diag"});
      q.op.forEach(function(o){
        var inp = el("input", {type:"radio", name:q.id, value:o[0]}); if(R[q.id] === o[0]) inp.checked = true;
        inp.addEventListener("change", function(){ R[q.id] = o[0]; setTimeout(function(){ passo++; tela(); }, 180); });
        grade.appendChild(el("label", {class:"opcao"}, [inp, el("b", {text:o[1]}), o[2] ? el("span", {text:o[2]}) : null]));
      });
      f.appendChild(grade);
    }
    if(passo > 0){
      var volta = el("button", {class:"trocar", type:"button", style:"background:none;border:0;padding:0;margin-top:6px;font:inherit;text-decoration:underline;cursor:pointer;color:var(--texto-fraco)", text:"← Voltar"});
      volta.addEventListener("click", function(){ passo--; tela(); });
      f.appendChild(volta);
    }
    raiz.appendChild(f);
    h.focus();
    if(passo === 0) CE.track("diagnostico_inicio", {});
  }

  function cartao(p){
    var preco = CE.preco(p);
    return el("a", {class:"diag-rec", href: p.link_externo || ("../curso/?p=" + encodeURIComponent(p.slug))}, [
      el("span", {class:"rotulo", text:(CE.TIPOS[p.tipo] || p.tipo) + " · " + preco.principal}),
      el("b", {text:p.titulo}),
      p.subtitulo ? el("span", {class:"suave", text:p.subtitulo}) : null,
      el("span", {class:"diag-motivo", text:"✓ " + p.motivo})]);
  }

  function concluir(){
    raiz.innerHTML = ""; raiz.appendChild(el("p", {class:"carregando", text:"Montando o seu caminho…"}));
    CE.track("diagnostico_fim", {perfil:R.perfil, objetivo:R.objetivo, experiencia:R.experiencia, trabalho:R.trabalho});
    CE.sessao().then(function(s){
      var rec = s ? CE.rpc("salvar_diagnostico", {p_respostas:R}).then(function(x){ return x.recomendados; })
                  : CE.rpc("recomendar_trilhas", {p_perfil:R.perfil, p_objetivo:R.objetivo});
      if(!s){ try{ localStorage.setItem("ce-diagnostico", JSON.stringify(R)); }catch(e){} }
      return rec.then(function(lista){ mostrar(lista || [], !!s); });
    }).catch(function(e){ console.warn(e); CE.aviso(raiz, "Não foi possível montar o caminho agora. Tente de novo em instantes.", "erro"); });
  }

  /* Para onde a pessoa volta depois de entrar (sempre um caminho do próprio site). */
  function destino(p){
    var u = new URL(p ? (p.link_externo || ("../curso/?p=" + encodeURIComponent(p.slug))) : "../aluno/", location.href);
    if(u.origin !== location.origin) u = new URL("../aluno/", location.href);
    return u.pathname + u.search;
  }

  function mostrar(lista, logado){
    raiz.innerHTML = "";
    raiz.appendChild(el("p", {class:"rotulo", text:"Seu caminho"}));
    var h = el("h1", {class:"t-disp", id:"t-diag", tabindex:"-1", style:"font-size:clamp(1.8rem,5vw,2.6rem);margin-top:10px", text: lista.length ? "Comece por aqui." : "Estamos preparando cursos para o seu perfil."});
    raiz.appendChild(h);
    if(lista.length){
      raiz.appendChild(el("p", {class:"suave", style:"margin-top:8px", text:"Escolhemos pela sua profissão e pelo que você quer melhorar. A ordem é a sugerida para começar."}));
      raiz.appendChild(el("ol", {class:"diag-lista"}, lista.map(function(p){ return el("li", {}, [cartao(p)]); })));
    }
    var plano = el("div", {id:"diag-plano"});
    raiz.appendChild(plano);
    if(window.CE_CONFIG && CE_CONFIG.DIAGNOSTICO_IA && lista.length) planoIA(plano, lista);
    if(!logado){
      raiz.appendChild(el("div", {class:"form-box", style:"margin-top:26px"}, [
        el("h2", {text:"Salve o seu caminho"}),
        el("p", {text:"Entre com o seu e-mail (sem senha) para guardar o caminho, marcar o progresso e receber o certificado."}),
        el("a", {class:"btn btn-laranja btn-grande btn-bloco", style:"margin-top:16px", href:"../entrar/?volta=" + encodeURIComponent(destino(lista[0])), text:"Entrar e começar"})]));
    } else {
      raiz.appendChild(el("p", {style:"margin-top:22px"}, [el("a", {class:"link", href:"../aluno/", text:"Ir para a minha área"})]));
    }
    var refazer = el("button", {class:"btn btn-contorno", type:"button", style:"margin-top:14px", text:"Refazer o diagnóstico"});
    refazer.addEventListener("click", function(){ R = {}; passo = 0; tela(); });
    raiz.appendChild(refazer);
    h.focus();
  }

  /* Plano escrito pela IA (opcional): a função recebe as respostas e os cursos escolhidos pelas regras. */
  function planoIA(alvo, lista){
    var url = (CE_CONFIG.FUNCOES_URL || (CE_CONFIG.SUPABASE_URL + "/functions/v1")).replace(/\/+$/, "") + "/diagnostico-ia";
    alvo.appendChild(el("p", {class:"carregando", text:"Escrevendo um plano para você…"}));
    fetch(url, {method:"POST", headers:{"Content-Type":"application/json", "apikey":CE_CONFIG.SUPABASE_ANON_KEY, "Authorization":"Bearer " + CE_CONFIG.SUPABASE_ANON_KEY},
      body:JSON.stringify({respostas:R, cursos:lista.map(function(p){ return {slug:p.slug, titulo:p.titulo, tipo:p.tipo}; })})})
      .then(function(r){ return r.ok ? r.json() : null; })
      .then(function(j){
        alvo.innerHTML = "";
        if(!j || !j.plano) return;
        var box = el("div", {class:"caixa", style:"margin-top:22px"}, [el("b", {text:"Seu plano"})]);
        box.appendChild(CE.textoAula(j.plano));
        alvo.appendChild(box);
      }).catch(function(){ alvo.innerHTML = ""; });
  }

  tela();
})();
