/* Escola · painel do patrocinador: agregados da própria trilha e leads APENAS de quem autorizou contato. */
(function(){
  "use strict";
  var CE = window.CE, el = CE.el, raiz = document.getElementById("painel");
  if(!CE.configurado()){ CE.avisoNaoConfigurado(raiz); return; }

  function barras(lista, rotulos){
    var max = Math.max.apply(null, lista.map(function(x){ return x.inscritos; }).concat([1]));
    if(!lista.length) return el("p", {class:"suave", text:"Sem inscritos ainda."});
    return el("div", {class:"barras"}, lista.map(function(x){
      return el("div", {}, [el("span", {text:(rotulos && rotulos[x.chave]) || CE.PERFIS[x.chave] || x.chave}), el("i", {style:"width:" + Math.round(100 * x.inscritos / max) + "%", "aria-hidden":"true"}), el("b", {text:String(x.inscritos)})]);
    }));
  }
  function csv(leads, nome){
    var cab = ["nome","email","whatsapp","perfil","uf","inscrito_em","concluiu"];
    var esc = function(v){ v = v == null ? "" : String(v); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var linhas = [cab.join(";")].concat(leads.map(function(l){ return [l.nome, l.email, l.whatsapp, CE.PERFIS[l.perfil] || l.perfil, l.uf, (l.inscrito_em || "").slice(0, 10), l.concluiu ? "sim" : "não"].map(esc).join(";"); }));
    var blob = new Blob(["﻿" + linhas.join("\r\n")], {type:"text/csv;charset=utf-8"});
    var a = el("a", {href:URL.createObjectURL(blob), download:nome}); document.body.appendChild(a); a.click(); a.remove();
  }
  function trilha(t){
    var sec = el("section", {class:"caixa", style:"margin-top:28px"}, [
      el("p", {class:"rotulo", text:CE.TIPOS[t.tipo] || t.tipo}),
      el("h2", {class:"t-disp", style:"font-size:clamp(1.4rem,3.6vw,1.9rem);margin:8px 0 20px", text:t.titulo}),
      el("div", {class:"numeros"}, [
        el("div", {class:"numero"}, [el("b", {text:String(t.inscritos)}), el("span", {text:"inscritos"})]),
        el("div", {class:"numero"}, [el("b", {text:String(t.concluintes)}), el("span", {text:"concluíram"})]),
        el("div", {class:"numero"}, [el("b", {text:String(t.com_consentimento)}), el("span", {text:"autorizaram contato"})])
      ]),
      el("div", {style:"display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:28px;margin-top:28px"}, [
        el("div", {}, [el("h3", {style:"margin-bottom:12px", text:"Por perfil"}), barras(t.por_perfil)]),
        el("div", {}, [el("h3", {style:"margin-bottom:12px", text:"Por estado"}), barras(t.por_uf, {nao_informado:"Não informado", outros:"Outros (grupos pequenos)"})])
      ]),
      el("p", {class:"pequeno suave", style:"margin-top:12px", text:"Grupos com menos de 3 pessoas aparecem somados em \"Outros\", para ninguém ser identificado."})
    ]);
    var leadsBox = el("div", {style:"margin-top:28px"}, [el("p", {class:"carregando", text:"Carregando contatos…"})]);
    sec.appendChild(leadsBox);
    CE.rpc("patrocinador_leads", {p_produto:t.produto_id}).then(function(leads){
      leadsBox.innerHTML = "";
      var bt = el("button", {class:"btn btn-preto btn-sm", type:"button", text:"Exportar CSV", disabled: !leads.length});
      bt.addEventListener("click", function(){ csv(leads, "leads-" + t.slug + ".csv"); CE.track("patrocinador_csv", {trilha:t.slug, linhas:leads.length}); });
      leadsBox.appendChild(el("div", {style:"display:flex;justify-content:space-between;align-items:flex-end;gap:12px;flex-wrap:wrap;margin-bottom:12px"}, [
        el("div", {}, [el("h3", {text:"Contatos que autorizaram (" + leads.length + ")"}), el("p", {class:"pequeno suave", text:"Só aparecem pessoas que marcaram \"Aceito ser contatado por marcas parceiras\". Se alguém retirar a autorização, sai da lista na hora."})]), bt]));
      if(!leads.length){ leadsBox.appendChild(el("p", {class:"vazio", text:"Nenhum contato autorizado ainda."})); return; }
      var tb = el("tbody", {}, leads.map(function(l){ return el("tr", {}, [l.nome, l.email, l.whatsapp, CE.PERFIS[l.perfil] || l.perfil, l.uf, (l.inscrito_em || "").slice(0, 10).split("-").reverse().join("/"), l.concluiu ? "sim" : "não"].map(function(v){ return el("td", {text:v || "–"}); })); }));
      leadsBox.appendChild(el("div", {class:"tabela-wrap"}, [el("table", {class:"tabela"}, [el("thead", {}, [el("tr", {}, ["Nome","E-mail","WhatsApp","Perfil","UF","Inscrição","Concluiu"].map(function(h){ return el("th", {scope:"col", text:h}); }))]), tb])]));
    }).catch(function(){ leadsBox.innerHTML = ""; CE.aviso(leadsBox, "Não foi possível carregar os contatos.", "erro"); });
    return sec;
  }

  CE.sessao().then(function(s){
    if(!s){ CE.irParaLogin(location.pathname); return; }
    return CE.rpc("patrocinador_painel").then(function(d){
      raiz.innerHTML = "";
      raiz.appendChild(el("p", {class:"rotulo", text:"Painel do patrocinador"}));
      raiz.appendChild(el("h1", {class:"t-disp", id:"t-painel", style:"font-size:clamp(2rem,6vw,3rem);margin-top:10px", text:d.patrocinador.nome}));
      if(d.patrocinador.exemplo) raiz.appendChild(el("p", {style:"margin-top:10px"}, [el("span", {class:"selo selo-exemplo", text:"Exemplo"}), " Patrocinador fictício para demonstração."]));
      raiz.appendChild(el("p", {class:"lead", text:"Números das trilhas que a sua marca apresenta. O conteúdo é independente; os contatos só aparecem com autorização de cada pessoa (LGPD)."}));
      if(!d.trilhas.length) raiz.appendChild(el("p", {class:"vazio", style:"margin-top:24px", text:"Nenhuma trilha ligada à sua marca ainda."}));
      d.trilhas.forEach(function(t){ raiz.appendChild(trilha(t)); });
      CE.track("ver_painel_patrocinador", {});
    });
  }).catch(function(e){
    raiz.innerHTML = "";
    if(e && e.codigo === "sem_permissao"){
      raiz.appendChild(el("h1", {class:"t-disp", id:"t-painel", style:"font-size:2rem", text:"Painel exclusivo para marcas parceiras"}));
      raiz.appendChild(el("p", {class:"lead"}, ["Este acesso é liberado pela equipe ConstruExpert para cada marca. ", el("a", {class:"link", href:"https://wa.me/5551999713119", target:"_blank", rel:"noopener", text:"Fale com a gente no WhatsApp"}), "."]));
      return;
    }
    if(e && e.codigo === "login_necessario") return CE.irParaLogin(location.pathname);
    CE.aviso(raiz, "Não foi possível carregar o painel agora.", "erro"); console.warn(e);
  });
})();
