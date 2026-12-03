/* Escola · entrar com link mágico. Também completa o cadastro (nome, perfil, consentimentos) depois do 1º acesso
   e serve para editar os dados (?completar=1). ?volta=/caminho leva de volta para onde a pessoa estava. */
(function(){
  "use strict";
  var CE = window.CE, el = CE.el;
  var box = document.getElementById("entrar-box");
  var q = new URLSearchParams(location.search);
  if(!CE.configurado()){ CE.avisoNaoConfigurado(box); return; }

  /* só caminhos do próprio site (evita redirecionar para fora) */
  function destino(){
    var v = q.get("volta") || "";
    if(/^\/(?!\/)/.test(v) && v.indexOf("\\") < 0) return v;
    return CE.raiz + "aluno/";
  }
  function seguir(){ location.href = destino(); }

  function telaEmail(msgErro){
    box.innerHTML = "";
    var erro = el("p", {class:"erro-form", role:"alert", text: msgErro || ""});
    var input = el("input", {id:"e-email", type:"email", name:"email", autocomplete:"email", inputmode:"email", required:true});
    var bt = el("button", {class:"btn btn-laranja btn-grande btn-bloco", type:"submit", text:"Receber o link de acesso"});
    var f = el("form", {class:"form", novalidate:true}, [el("div", {class:"campo"}, [el("label", {for:"e-email", text:"Seu e-mail"}), input]), erro, bt]);
    f.addEventListener("submit", function(ev){
      ev.preventDefault();
      var email = input.value.trim().toLowerCase();
      if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){ erro.textContent = "Confira o e-mail."; input.focus(); return; }
      bt.disabled = true; bt.textContent = "Enviando…";
      CE.enviarLink(email, destino()).then(function(){ CE.track("link_enviado", {}); telaEnviado(email); })
        .catch(function(e){
          bt.disabled = false; bt.textContent = "Receber o link de acesso";
          erro.textContent = e.status === 429 ? "Muitas tentativas. Espere um minuto e tente de novo." : "Não foi possível enviar agora. Tente de novo.";
        });
    });
    box.appendChild(el("h1", {class:"t-disp", id:"t-entrar", style:"font-size:clamp(1.8rem,5vw,2.4rem)", text:"Entrar na escola"}));
    box.appendChild(el("p", {text:"Sem senha: digite o seu e-mail e enviamos um link de acesso. Vale para o primeiro acesso e para quem já tem cadastro."}));
    box.appendChild(el("div", {style:"margin-top:20px"}, [f]));
    input.focus();
  }

  function telaEnviado(email){
    box.innerHTML = "";
    var espera = 60, bt = el("button", {class:"btn btn-contorno btn-bloco", type:"button", disabled:true, text:"Reenviar em 60 s"});
    var t = setInterval(function(){ espera--; bt.textContent = espera > 0 ? "Reenviar em " + espera + " s" : "Reenviar o link"; if(espera <= 0){ bt.disabled = false; clearInterval(t); } }, 1000);
    bt.addEventListener("click", function(){ bt.disabled = true; CE.enviarLink(email, destino()).then(function(){ bt.textContent = "Enviado de novo"; }).catch(function(){ bt.disabled = false; bt.textContent = "Tentar de novo"; }); });
    var outro = el("button", {class:"trocar", type:"button", style:"background:none;border:0;padding:0;margin-top:14px;font:inherit;font-size:.9rem;text-decoration:underline;cursor:pointer;color:var(--texto-fraco)", text:"Usar outro e-mail"});
    outro.addEventListener("click", function(){ clearInterval(t); telaEmail(); });
    box.appendChild(el("h1", {class:"t-disp", id:"t-entrar", style:"font-size:clamp(1.8rem,5vw,2.4rem)", tabindex:"-1", text:"Confira o seu e-mail"}));
    box.appendChild(el("p", {}, ["Enviamos um link de acesso para ", el("b", {text:email}), ". Abra o e-mail neste mesmo aparelho e toque em entrar."]));
    box.appendChild(el("p", {class:"pequeno suave", style:"margin-top:10px", text:"Não chegou em 2 minutos? Olhe no spam ou em Promoções."}));
    box.appendChild(el("div", {style:"margin-top:18px"}, [bt]));
    box.appendChild(outro);
    box.querySelector("h1").focus();
  }

  function telaCompletar(p, editar){
    box.innerHTML = "";
    var perfis = [["", "Escolha"], ["pedreiro-pintor", "Pedreiro e pintor"], ["eletricista-encanador", "Eletricista e encanador"], ["mestre-obras", "Mestre de obras"], ["engenheiro-arquiteto", "Engenheiro e arquiteto"], ["loja-industria", "Loja e indústria"], ["outro", "Outro"]];
    var ufs = ["", "AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
    var sel = function(id, nome, ops, val){ var s = el("select", {id:id, name:nome}); ops.forEach(function(o){ var v = Array.isArray(o) ? o[0] : o, t = Array.isArray(o) ? o[1] : (o || "–"); var op = el("option", {value:v, text:t}); if(v === (val || "")) op.selected = true; s.appendChild(op); }); return s; };
    var erro = el("p", {class:"erro-form", role:"alert"});
    var ce = el("input", {type:"checkbox", name:"consent_ce"}); ce.checked = !!p.consent_ce;
    var cp = el("input", {type:"checkbox", name:"consent_parceiros"}); cp.checked = !!p.consent_parceiros;
    var bt = el("button", {class:"btn btn-laranja btn-grande btn-bloco", type:"submit", text: editar ? "Salvar" : "Salvar e continuar"});
    var f = el("form", {class:"form", novalidate:true}, [
      el("div", {class:"campo"}, [el("label", {for:"c-nome", text:"Nome completo"}), el("input", {id:"c-nome", name:"nome", autocomplete:"name", required:true, maxlength:"120", value:p.nome || ""}), el("small", {text:"É o nome que sai no certificado."})]),
      el("div", {class:"campo"}, [el("label", {for:"c-perfil", text:"Você é"}), sel("c-perfil", "perfil", perfis, p.perfil)]),
      el("div", {class:"duas-col"}, [
        el("div", {class:"campo"}, [el("label", {for:"c-wpp"}, ["WhatsApp ", el("span", {class:"opc", text:"(opcional)"})]), el("input", {id:"c-wpp", name:"whatsapp", type:"tel", inputmode:"tel", autocomplete:"tel", maxlength:"20", value:p.whatsapp || "", placeholder:"(51) 99999-9999"})]),
        el("div", {class:"campo"}, [el("label", {for:"c-uf"}, ["UF ", el("span", {class:"opc", text:"(opcional)"})]), sel("c-uf", "uf", ufs, p.uf)])
      ]),
      el("label", {class:"check"}, [ce, el("span", {}, [el("b", {text:"Quero receber conteúdos do ConstruExpert"}), " (aviso de aulas novas e do Relatório de Mercado)."])]),
      el("label", {class:"check"}, [cp, el("span", {}, [el("b", {text:"Aceito ser contatado por marcas parceiras"}), " das trilhas em que eu me inscrever. Sem isso, as marcas veem só números gerais, sem o seu nome."])]),
      erro, bt,
      el("p", {class:"pequeno suave", style:"margin-top:10px"}, ["Ao continuar, você concorda com os ", el("a", {href:"../termos/", target:"_blank", rel:"noopener", text:"Termos de uso"}), " e a ", el("a", {href:"../privacidade/", target:"_blank", rel:"noopener", text:"Política de Privacidade"}), "."])
    ]);
    f.addEventListener("submit", function(ev){
      ev.preventDefault();
      if(!f.nome.value.trim()){ erro.textContent = "Preencha o seu nome."; f.nome.focus(); return; }
      if(!f.perfil.value){ erro.textContent = "Escolha o seu perfil."; f.perfil.focus(); return; }
      bt.disabled = true;
      CE.rpc("atualizar_perfil", {p_nome:f.nome.value.trim(), p_perfil:f.perfil.value, p_whatsapp:f.whatsapp.value.trim() || null, p_uf:f.uf.value || null, p_consent_ce:ce.checked, p_consent_parceiros:cp.checked})
        .then(function(){ CE.track(editar ? "perfil_editado" : "cadastro_completo", {perfil:f.perfil.value, consent_ce:ce.checked, consent_parceiros:cp.checked}); seguir(); })
        .catch(function(){ bt.disabled = false; erro.textContent = "Não foi possível salvar agora. Tente de novo."; });
    });
    box.appendChild(el("h1", {class:"t-disp", id:"t-entrar", style:"font-size:clamp(1.8rem,5vw,2.4rem)", text: editar ? "Meus dados" : "Falta pouco"}));
    box.appendChild(el("p", {}, [editar ? "Você entrou como " : "Conte um pouco sobre você para personalizar a escola. Você entrou como ", el("b", {text:p.email}), "."]));
    box.appendChild(el("div", {style:"margin-top:20px"}, [f]));
  }

  function telaLogado(p){
    box.innerHTML = "";
    var sair = el("button", {class:"btn btn-contorno btn-bloco", type:"button", text:"Sair"});
    sair.addEventListener("click", function(){ CE.sair(); location.replace(location.pathname); });
    box.appendChild(el("h1", {class:"t-disp", id:"t-entrar", style:"font-size:clamp(1.8rem,5vw,2.4rem)", text:"Você já entrou"}));
    box.appendChild(el("p", {}, ["Conectado como ", el("b", {text:p.email}), "."]));
    box.appendChild(el("a", {class:"btn btn-laranja btn-grande btn-bloco", style:"margin-top:20px", href:destino(), text:"Continuar"}));
    box.appendChild(el("div", {style:"margin-top:10px"}, [sair]));
  }

  CE.processarRetorno().then(function(ret){
    if(ret && ret.erro){ telaEmail(/expired|invalid/i.test(ret.erro) ? "O link expirou ou já foi usado. Peça um novo." : "Não foi possível entrar com esse link. Peça um novo."); return null; }
    return CE.sessao().then(function(s){
      if(!s){ telaEmail(); return null; }
      return CE.rpc("meu_perfil").then(function(p){
        if(!p){ CE.sair(); telaEmail(); return; }
        if(!p.completo || q.get("completar")) telaCompletar(p, !!q.get("completar") && p.completo);
        else if(ret && ret.ok) seguir();
        else telaLogado(p);
      });
    });
  }).catch(function(e){ console.warn(e); telaEmail("Não foi possível entrar agora. Tente de novo."); });
})();
