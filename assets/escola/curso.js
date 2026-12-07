/* Escola · página de oferta (/curso/?p=slug). Grátis: login e acesso na hora. Pago: login e checkout (Pix ou cartão).
   ?acao=inscrever|comprar volta do login e continua de onde parou. */
(function(){
  "use strict";
  var CE = window.CE, el = CE.el;
  var raizOferta = document.getElementById("oferta");
  var modal = document.getElementById("modal-checkout"), box = document.getElementById("checkout-box");
  var q = new URLSearchParams(location.search), slug = q.get("p") || "";
  var P = null, perfil = null, poll = null;

  if(!CE.configurado()){ var d0 = el("div", {class:"larga", style:"padding:48px 0"}); raizOferta.innerHTML = ""; raizOferta.appendChild(d0); CE.avisoNaoConfigurado(d0); return; }
  if(!slug){ location.replace("../escola/"); return; }

  function volta(acao){ return location.pathname + "?p=" + encodeURIComponent(slug) + (acao ? "&acao=" + acao : ""); }
  function irAula(id){ location.href = "../aula/?a=" + encodeURIComponent(id); }

  /* ---------- Ações ---------- */
  function acaoPrincipal(origem){
    CE.track("oferta_cta", {produto:slug, origem:origem});
    if(P.meu_acesso && P.meu_acesso.status === "ativo"){ irAula(P.primeira_aula); return; }
    if(!P.logado){ CE.irParaLogin(volta(P.gratuito ? "inscrever" : "comprar")); return; }
    if(P.gratuito) inscrever(); else abrirCheckout();
  }
  function inscrever(){
    document.querySelectorAll("[data-cta]").forEach(function(b){ b.setAttribute("aria-busy","true"); b.textContent = "Liberando…"; });
    CE.rpc("inscrever_gratis", {p_produto: P.id}).then(function(r){
      CE.track("inscricao_gratis", {produto:slug});
      irAula(r.primeira_aula);
    }).catch(function(e){
      if(e.codigo === "login_necessario") return CE.irParaLogin(volta("inscrever"));
      alert("Não foi possível liberar agora. Tente de novo."); console.warn(e); render();
    });
  }

  /* ---------- Checkout ---------- */
  function abrirCheckout(){
    CE.track("abrir_checkout", {produto:slug});
    box.innerHTML = "";
    var pr = CE.preco(P);
    var form = el("form", {class:"form", novalidate:true});
    var opcParc = [];
    for(var i = 1; i <= P.parcelas_max; i++) opcParc.push(el("option", {value:String(i), text: i === 1 ? "1x de " + CE.reais2(P.preco_centavos) : i + "x de " + CE.reais2(Math.ceil(P.preco_centavos / i))}));
    var parcelas = el("div", {class:"campo", hidden:true}, [el("label", {for:"ck-parc", text:"Parcelas"}), el("select", {id:"ck-parc", name:"parcelas"}, opcParc)]);
    var erro = el("p", {class:"erro-form", role:"alert"});
    form.appendChild(el("div", {class:"campo"}, [el("label", {for:"ck-nome", text:"Nome completo"}), el("input", {id:"ck-nome", name:"nome", autocomplete:"name", required:true, value:(perfil && perfil.nome) || ""})]));
    form.appendChild(el("div", {class:"campo"}, [el("label", {for:"ck-doc", text:"CPF ou CNPJ"}), el("input", {id:"ck-doc", name:"doc", inputmode:"numeric", autocomplete:"off", required:true, placeholder:"000.000.000-00"}), el("small", {text:"Exigido pelo meio de pagamento. Fica só com o Asaas, não no nosso banco."})]));
    form.appendChild(el("fieldset", {style:"border:0;padding:0;margin:0"}, [
      el("legend", {class:"lbl", style:"font-weight:600;font-size:.92rem;margin-bottom:6px", text:"Forma de pagamento"}),
      el("div", {class:"opcoes"}, [
        el("label", {class:"opcao"}, [el("input", {type:"radio", name:"forma", value:"PIX", checked:true}), el("b", {text:"Pix"}), el("span", {text:CE.reais2(P.preco_centavos) + " à vista, liberação na hora"})]),
        el("label", {class:"opcao"}, [el("input", {type:"radio", name:"forma", value:"CREDIT_CARD"}), el("b", {text:"Cartão de crédito"}), el("span", {text: P.parcelas_max > 1 ? "em até " + P.parcelas_max + "x" : "à vista"})])
      ])
    ]));
    form.appendChild(parcelas);
    var aceite = el("input", {type:"checkbox", name:"aceite", required:true});
    form.appendChild(el("label", {class:"check aceite-termos"}, [aceite, el("span", {}, ["Li e aceito os ", el("a", {href:"../termos/", target:"_blank", rel:"noopener", text:"Termos de uso e compra"}), " e a ", el("a", {href:"../privacidade/", target:"_blank", rel:"noopener", text:"Política de Privacidade"}), ". Você tem 7 dias para desistir e receber o dinheiro de volta."])]));
    form.appendChild(erro);
    var bt = el("button", {class:"btn btn-laranja btn-grande btn-bloco", type:"submit", text:"Gerar Pix"});
    form.appendChild(bt);
    form.appendChild(el("p", {class:"pequeno suave", style:"text-align:center", text:"Pagamento processado pelo Asaas. Os dados do cartão são digitados na página segura do Asaas, nunca neste site."}));
    form.addEventListener("change", function(){
      var cartao = form.forma.value === "CREDIT_CARD";
      parcelas.hidden = !(cartao && P.parcelas_max > 1);
      bt.textContent = cartao ? "Ir para o pagamento" : "Gerar Pix";
    });
    form.addEventListener("submit", function(ev){
      ev.preventDefault(); erro.textContent = "";
      var nome = form.nome.value.trim(), doc = form.doc.value.replace(/\D/g, "");
      if(!nome){ erro.textContent = "Preencha o nome."; form.nome.focus(); return; }
      if(doc.length !== 11 && doc.length !== 14){ erro.textContent = "Confira o CPF ou CNPJ."; form.doc.focus(); return; }
      if(!aceite.checked){ erro.textContent = "Para continuar, marque que leu e aceita os Termos."; aceite.focus(); return; }
      CE.track("aceite_termos", {produto:slug});
      bt.disabled = true; bt.textContent = "Gerando…";
      var forma = form.forma.value;
      var janela = forma === "CREDIT_CARD" ? window.open("", "_blank") : null;   // abre já no clique (evita bloqueio de pop-up)
      CE.checkout({produto_id:P.id, forma:forma, parcelas:Number(form.parcelas.value) || 1, cpf_cnpj:doc, nome:nome}).then(function(r){
        CE.track("checkout_criado", {produto:slug, forma:forma, parcelas:r.parcelas});
        if(r.ja_tem_acesso){ if(janela) janela.close(); modal.close(); return carregar(); }
        if(forma === "CREDIT_CARD"){
          if(janela && r.link){ janela.location = r.link; } else if(r.link){ location.href = r.link; return; }
          mostrarAguardando(r, "Conclua o pagamento na página do Asaas que abriu em outra aba. Esta tela atualiza sozinha quando o pagamento for aprovado.");
        } else mostrarPix(r);
      }).catch(function(e){
        if(janela) janela.close();
        bt.disabled = false; bt.textContent = form.forma.value === "CREDIT_CARD" ? "Ir para o pagamento" : "Gerar Pix";
        erro.textContent = e.codigo === "cpf_cnpj_invalido" ? "CPF ou CNPJ inválido. Confira os números." :
                           e.codigo === "login_necessario" ? "Sua sessão expirou. Entre de novo." :
                           "Não foi possível gerar o pagamento agora. Tente de novo em instantes.";
      });
    });
    box.appendChild(el("h2", {id:"ck-titulo", text:P.titulo}));
    box.appendChild(el("p", {text: pr.principal + " · " + pr.detalhe}));
    box.appendChild(el("div", {style:"margin-top:18px"}, [form]));
    modal.showModal();
    form.nome.value ? form.doc.focus() : form.nome.focus();
  }

  function mostrarPix(r){
    box.innerHTML = "";
    var input = el("input", {readonly:true, value:r.pix.payload, "aria-label":"Código Pix copia e cola"});
    var copiar = el("button", {class:"btn btn-preto btn-sm", type:"button", text:"Copiar"});
    copiar.addEventListener("click", function(){
      input.select();
      (navigator.clipboard && window.isSecureContext ? navigator.clipboard.writeText(r.pix.payload) : Promise.reject()).catch(function(){ try{ document.execCommand("copy"); }catch(e){} })
        .then(function(){ copiar.textContent = "Copiado"; setTimeout(function(){ copiar.textContent = "Copiar"; }, 2000); });
      CE.track("pix_copiado", {produto:slug});
    });
    box.appendChild(el("h2", {id:"ck-titulo", text:"Pague com Pix"}));
    box.appendChild(el("p", {text: CE.reais2(r.valor_centavos) + " · " + P.titulo}));
    box.appendChild(el("div", {class:"pix"}, [
      el("img", {src:"data:image/png;base64," + r.pix.imagem_base64, alt:"QR Code do Pix", width:"180", height:"180"}),
      el("div", {}, [el("p", {class:"pequeno suave", text:"Abra o app do seu banco, escolha Pix e leia o QR Code, ou use o copia e cola:"}), el("div", {class:"copia"}, [input, copiar]),
        r.pix.expira_em ? el("p", {class:"pequeno suave", style:"margin-top:8px", text:"Vale até " + r.pix.expira_em.slice(0, 10).split("-").reverse().join("/") + "."}) : null])
    ]));
    aguardar(box);
  }
  function mostrarAguardando(r, texto){
    box.innerHTML = "";
    box.appendChild(el("h2", {id:"ck-titulo", text:"Aguardando o pagamento"}));
    box.appendChild(el("p", {text:texto}));
    if(r.link) box.appendChild(el("a", {class:"btn btn-contorno btn-bloco", style:"margin-top:16px", href:r.link, target:"_blank", rel:"noopener", text:"Abrir a página de pagamento"}));
    aguardar(box);
  }
  /* Consulta o acesso a cada 5 s: o webhook libera assim que o Asaas confirmar. */
  function aguardar(alvo){
    var st = el("p", {class:"carregando", style:"padding:16px 0 0", role:"status", text:"Aguardando a confirmação do pagamento…"});
    alvo.appendChild(st);
    clearInterval(poll);
    var n = 0;
    poll = setInterval(function(){
      if(++n > 180){ clearInterval(poll); st.className = "pequeno suave"; st.textContent = "Ainda não recebemos a confirmação. Quando o pagamento for aprovado, o acesso aparece na sua área do aluno."; return; }
      CE.rpc("produto_detalhe", {p_slug:slug}).then(function(d){
        if(d.meu_acesso && d.meu_acesso.status === "ativo"){
          clearInterval(poll); P = d; CE.track("compra_confirmada", {produto:slug});
          alvo.innerHTML = "";
          alvo.appendChild(el("div", {class:"aviso-box ok", role:"status"}, [el("b", {text:"Pagamento confirmado!"}), " O acesso já está liberado."]));
          var b = el("button", {class:"btn btn-laranja btn-grande btn-bloco", style:"margin-top:16px", type:"button", text:"Começar agora"});
          b.addEventListener("click", function(){ irAula(d.primeira_aula); });
          alvo.appendChild(b); render();
        }
      }).catch(function(){});
    }, 5000);
  }
  if(modal){
    modal.querySelector(".fechar").addEventListener("click", function(){ modal.close(); });
    modal.addEventListener("click", function(ev){ if(ev.target === modal) modal.close(); });
    modal.addEventListener("close", function(){ clearInterval(poll); });
  }

  /* ---------- Página ---------- */
  function prazoLegivel(){
    var d = P.prazo_acesso_dias || 365;
    return d === 365 ? "1 ano" : d === 730 ? "2 anos" : d + " dias";
  }
  function textoPrazo(){
    if(P.gratuito) return null;
    return P.acesso_vitalicio ? "acesso vitalício" : "acesso por " + prazoLegivel();
  }
  function textoCta(){
    if(P.meu_acesso && P.meu_acesso.status === "ativo") return P.tipo === "ebook" ? "Baixar o e-book" : "Continuar";
    if(P.meu_acesso && P.meu_acesso.status === "expirado") return "Renovar o acesso por " + CE.reais(P.preco_centavos);
    if(P.gratuito) return P.tipo === "ebook" ? "Baixar grátis" : "Começar grátis";
    return "Comprar por " + CE.reais(P.preco_centavos);
  }
  function cta(origem, classe){
    var b = el("button", {class:"btn " + (classe || "btn-laranja btn-grande"), type:"button", "data-cta":origem, text:textoCta()});
    b.addEventListener("click", function(){ acaoPrincipal(origem); });
    return b;
  }
  function caixaPreco(origem){
    var pr = CE.preco(P), of = P.oferta || {};
    var itens = (of.prova || []).slice(0, 4);
    return el("aside", {class:"caixa-preco", "aria-label":"Preço"}, [
      el("div", {class:"valor", text:pr.principal}),
      el("p", {class:"det", text: P.gratuito ? (P.patrocinador ? "Acesso gratuito, apresentado por " + P.patrocinador.nome : "Acesso liberado na hora") : pr.detalhe}),
      P.gratuito ? null : el("p", {class:"pequeno suave", style:"margin:4px 0 8px"}, [P.acesso_vitalicio ? "Acesso vitalício, enquanto a escola estiver no ar." : "Acesso por " + prazoLegivel() + " a partir da compra.", " 7 dias para desistir com o dinheiro de volta."]),
      P.meu_acesso && P.meu_acesso.status === "expirado" && P.meu_acesso.expira_em ? el("p", {class:"pequeno", style:"margin:0 0 8px"}, ["Seu acesso terminou em " + CE.data(P.meu_acesso.expira_em) + "."]) : null,
      itens.length ? el("ul", {}, itens.map(function(t){ return el("li", {text:t}); })) : null,
      (function(){ var b = cta(origem, "btn-laranja btn-grande btn-bloco"); return b; })(),
      P.pedido_aberto ? el("p", {class:"pequeno suave", style:"margin-top:10px"}, ["Você tem um pagamento em aberto. ", P.pedido_aberto.link ? el("a", {class:"link", href:P.pedido_aberto.link, target:"_blank", rel:"noopener", text:"Abrir"}) : null]) : null,
      P.patrocinador ? el("p", {class:"patro"}, ["Apresentado por ", el("b", {text:P.patrocinador.nome}), ". O conteúdo é independente."]) : null
    ]);
  }
  function lista(itens, ic, classe){
    return el("ul", {class:"lista " + (classe || "")}, itens.map(function(t){ return el("li", {}, [el("span", {class:"ic", "aria-hidden":"true", text:ic}), el("div", {}, [el("b", {text:t})])]); }));
  }
  function secao(n, titulo, filhos, fundo){
    return el("section", {class:"sec" + (fundo ? " sec-fundo" : "")}, [el("div", {class:"larga"}, [el("div", {class:"sec-cab"}, [n ? el("span", {class:"n", text:n}) : null, el("h2", {class:"t-disp", text:titulo})])].concat(filhos))]);
  }
  function linhaAula(a, i){
    return el("li", {}, [el("span", {class:"nn", text:String(i).padStart(2, "0")}),
      el("span", {}, [a.titulo, a.previa ? " " : null, a.previa ? el("span", {class:"selo selo-claro", text:"Prévia grátis"}) : null]),
      el("small", {text: (a.tipo === "arquivo" ? "arquivo" : a.tipo === "texto" ? "leitura" : "vídeo") + (a.duracao_min ? " · " + a.duracao_min + " min" : "")})]);
  }

  function render(){
    var of = P.oferta || {}, pr = CE.preco(P);
    document.title = P.titulo + " · Escola ConstruExpert";
    var m = document.querySelector('meta[name="description"]'); if(m && P.subtitulo) m.setAttribute("content", P.subtitulo);
    raizOferta.innerHTML = "";
    var selos = el("p", {style:"display:flex;gap:8px;flex-wrap:wrap;align-items:center"}, [
      el("span", {class:"rotulo", text:CE.TIPOS[P.tipo] || P.tipo}),
      P.gratuito ? el("span", {class:"selo selo-gratis", text:"Grátis"}) : null,
      P.exemplo ? el("span", {class:"selo selo-exemplo", text:"Exemplo"}) : null,
      P.meu_acesso && P.meu_acesso.status === "ativo" ? el("span", {class:"selo", text:"Você tem acesso"}) : null
    ]);
    var hero = el("section", {class:"oferta-hero"}, [el("div", {class:"larga oferta-grid"}, [
      el("div", {}, [
        el("p", {}, [el("a", {class:"link pequeno", href:"../escola/", text:"← Escola"})]),
        el("div", {style:"margin-top:18px"}, [selos]),
        el("h1", {class:"t-disp", text:P.titulo}),
        P.subtitulo ? el("p", {class:"sub", text:P.subtitulo}) : null,
        P.descricao ? el("p", {class:"suave", style:"margin-top:14px;max-width:36em", text:P.descricao}) : null,
        el("div", {class:"acoes"}, [cta("hero"), (P.aulas > 1 ? el("a", {class:"btn btn-contorno btn-grande", href:"#aulas", text: P.tipo === "kit" ? "Ver o que vem" : "Ver as aulas"}) : null)])
      ]),
      caixaPreco("caixa")
    ])]);
    raizOferta.appendChild(hero);
    var prova = [];
    if(P.aulas > 1) prova.push(P.aulas + (P.tipo === "kit" ? " itens" : " aulas"));
    if(P.carga_horaria_horas) prova.push(String(P.carga_horaria_horas).replace(".", ",") + " horas");
    if(P.emite_certificado) prova.push("certificado com código" + (P.entidade_chanceladora ? " · " + P.entidade_chanceladora : ""));
    prova.push(P.gratuito ? "acesso imediato" : "Pix ou cartão em até " + P.parcelas_max + "x");
    if(textoPrazo()) prova.push(textoPrazo());
    raizOferta.appendChild(el("div", {class:"faixa-prova"}, [el("div", {class:"larga prova"}, prova.map(function(t){ return el("span", {text:t}); }))]));
    var n = 0, num = function(){ n++; return String(n).padStart(2, "0"); };
    if(of.recebe && of.recebe.length) raizOferta.appendChild(secao(num(), "O que você recebe", [lista(of.recebe, "✓")]));
    if((of.para_quem && of.para_quem.length) || (of.nao_e_para && of.nao_e_para.length)){
      raizOferta.appendChild(secao(num(), "Para quem é", [el("div", {class:"quem-grid", style:"display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:32px"}, [
        of.para_quem ? el("div", {}, [el("h3", {style:"margin-bottom:10px", text:"É para você se"}), lista(of.para_quem, "✓")]) : null,
        of.nao_e_para ? el("div", {}, [el("h3", {style:"margin-bottom:10px", text:"Não é para você se"}), lista(of.nao_e_para, "×", "lista-nao")]) : null
      ])], true));
    }
    var mods = (P.modulos || []).filter(function(mm){ return mm.aulas.length; });
    if(mods.length || (P.aulas_sem_modulo || []).length){
      var i = 0, bloco = el("div", {id:"aulas"});
      mods.forEach(function(mm){ bloco.appendChild(el("div", {class:"modulo"}, [el("h3", {text:mm.titulo}), el("ol", {class:"aulas-lista"}, mm.aulas.map(function(a){ return linhaAula(a, ++i); }))])); });
      if((P.aulas_sem_modulo || []).length) bloco.appendChild(el("ol", {class:"aulas-lista"}, P.aulas_sem_modulo.map(function(a){ return linhaAula(a, ++i); })));
      raizOferta.appendChild(secao(num(), P.tipo === "kit" || P.tipo === "ebook" ? "O que vem no pacote" : "Aulas", [bloco]));
    }
    raizOferta.appendChild(secao(num(), "Preço", [el("div", {style:"max-width:420px"}, [caixaPreco("preco")])], true));
    if(of.faq && of.faq.length){
      raizOferta.appendChild(el("section", {class:"sec"}, [el("div", {class:"col"}, [el("h2", {class:"t-disp", style:"margin-bottom:24px", text:"Perguntas"}),
        el("div", {class:"faq"}, of.faq.map(function(f){ return el("details", {}, [el("summary", {text:f.p}), el("p", {text:f.r})]); }))])]));
    }
    raizOferta.appendChild(el("section", {class:"sec final", style:"background:#0B0B0B;color:#fff"}, [el("div", {class:"larga", style:"display:flex;justify-content:space-between;align-items:center;gap:24px;flex-wrap:wrap"}, [
      el("div", {}, [el("h2", {class:"t-disp", text:P.gratuito ? "Comece agora, de graça." : "Comece hoje."}), el("p", {style:"color:#cfcfcf;margin-top:8px", text:pr.principal + " · " + (P.gratuito ? "acesso na hora" : pr.detalhe)})]),
      cta("final")
    ])]));
  }

  function carregar(){
    return Promise.all([CE.rpc("produto_detalhe", {p_slug:slug}), CE.sessao().then(function(s){ return s ? CE.rpc("meu_perfil").catch(function(){ return null; }) : null; })])
      .then(function(r){
        P = r[0]; perfil = r[1];
        if(!P || P.erro){ raizOferta.innerHTML = ""; var d = el("div", {class:"larga", style:"padding:56px 0"}); raizOferta.appendChild(d); CE.aviso(d, "Não encontramos este conteúdo. Veja o catálogo da escola.", "erro"); return; }
        if(P.link_externo){ location.replace(P.link_externo); return; }
        render();
        CE.track("ver_oferta", {produto:slug, gratuito:P.gratuito});
        var acao = q.get("acao");
        if(acao && P.logado && !(P.meu_acesso && P.meu_acesso.status === "ativo")){
          history.replaceState(null, "", location.pathname + "?p=" + encodeURIComponent(slug));
          if(acao === "inscrever" && P.gratuito) inscrever();
          if(acao === "comprar" && !P.gratuito) abrirCheckout();
        }
      }).catch(function(e){ var d = el("div", {class:"larga", style:"padding:56px 0"}); raizOferta.innerHTML = ""; raizOferta.appendChild(d); CE.aviso(d, "Não foi possível carregar agora. Tente de novo em instantes.", "erro"); console.warn(e); });
  }
  carregar();
})();
