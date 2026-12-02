/* Área do fundador (/admin/): resumo, alunos, vendas, cadastros do Relatório, cursos e materiais, acessos e equipe.
   Só funciona para quem tem papel "admin" no banco: todas as funções (admin_*) conferem isso no servidor.
   Arquivos vão direto ao Storage do Supabase com o login do fundador (bucket privado "conteudo" e público "capas"). */
(function(){
  "use strict";
  var CE = window.CE, el = CE.el, raiz = document.getElementById("admin");
  var C = window.CE_CONFIG || {}, URL_SB = (C.SUPABASE_URL || "").replace(/\/+$/, ""), CHAVE = C.SUPABASE_ANON_KEY || "";
  if(!CE.configurado()){ CE.avisoNaoConfigurado(raiz); return; }

  var ABAS = [["resumo","Resumo"],["alunos","Alunos"],["vendas","Vendas"],["relatorio","Cadastros do Relatório"],["cursos","Cursos e materiais"],["equipe","Acessos e equipe"]];
  var STATUS = {aguardando:"Aguardando pagamento", pago:"Pago", erro:"Erro na cobrança", cancelado:"Cancelado", estornado:"Estornado", expirado:"Expirado"};
  var ERROS = {
    sem_permissao:"Sua conta não tem acesso à área do fundador.", titulo_obrigatorio:"Preencha o título.",
    video_nao_permitido:"Link de vídeo não aceito. Cole o link do vídeo no YouTube (ex.: https://youtu.be/...), ou o link de incorporação do Panda Video ou do Bunny Stream.",
    email_sem_cadastro:"Esse e-mail ainda não tem cadastro. Peça para a pessoa entrar uma vez em /entrar/ e tente de novo.",
    nao_pode_tirar_o_proprio_admin:"Você não pode tirar o seu próprio acesso de fundador.",
    produtos_preco_coerente:"Produto pago precisa de preço maior que zero.", produtos_slug_key:"Já existe um produto com esse endereço (slug)."
  };
  var painel, abaAtual = "resumo", dados = {};

  /* ---------- utilidades ---------- */
  function msgErro(e){
    var c = (e && (e.codigo || e.message)) || "";
    for(var k in ERROS) if(c.indexOf(k) >= 0) return ERROS[k];
    if(/slug/.test(c) && /check/.test(c)) return "O endereço (slug) só pode ter letras minúsculas, números e hífen.";
    return "Não deu certo: " + c;
  }
  function avisar(alvo, texto, tipo){ var a = el("div", {class:"aviso-box " + (tipo || ""), role:"status", style:"margin:12px 0", text:texto}); alvo.prepend(a); setTimeout(function(){ a.remove(); }, tipo === "erro" ? 9000 : 4000); }
  function dataCurta(iso){ return iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "–"; }
  function slugify(t){ return (t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70); }
  function centavos(txt){ var v = String(txt || "").replace(/[^\d,.]/g, ""); if(v.indexOf(",") >= 0) v = v.replace(/\./g, "").replace(",", "."); return Math.round((parseFloat(v) || 0) * 100); }
  function reaisCampo(c){ return (c / 100).toFixed(2).replace(".", ","); }
  function linhas(t){ return String(t || "").split("\n").map(function(s){ return s.trim(); }).filter(Boolean); }

  function csv(nome, cab, rows){
    var esc = function(v){ v = v == null ? "" : String(v); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var txt = [cab.join(";")].concat(rows.map(function(r){ return r.map(esc).join(";"); })).join("\r\n");
    var a = el("a", {href:URL.createObjectURL(new Blob(["﻿" + txt], {type:"text/csv;charset=utf-8"})), download:nome});
    document.body.appendChild(a); a.click(); a.remove();
  }
  function tabela(cab, rows){
    if(!rows.length) return el("p", {class:"vazio", text:"Nada por aqui ainda."});
    return el("div", {class:"tabela-wrap"}, [el("table", {class:"tabela"}, [
      el("thead", {}, [el("tr", {}, cab.map(function(h){ return el("th", {scope:"col", text:h}); }))]),
      el("tbody", {}, rows.map(function(r){ return el("tr", {}, r.map(function(v){ return el("td", {}, [v == null || v === "" ? "–" : (typeof v === "object" ? v : String(v))]); })); }))
    ])]);
  }
  function campo(rotulo, input, ajuda, cls){ return el("div", {class:"campo " + (cls || "")}, [el("label", {text:rotulo}), input, ajuda ? el("small", {text:ajuda}) : null]); }
  function inp(attrs){ return el("input", Object.assign({type:"text"}, attrs)); }
  function sel(opcoes, valor){ var s = el("select", {}); opcoes.forEach(function(o){ var op = el("option", {value:o[0], text:o[1]}); if(String(o[0]) === String(valor == null ? "" : valor)) op.selected = true; s.appendChild(op); }); return s; }
  function chk(rotulo, marcado){ var i = el("input", {type:"checkbox"}); i.checked = !!marcado; return {input:i, el:el("label", {class:"adm-check"}, [i, rotulo])}; }
  function botao(texto, cls, fn){ return el("button", {type:"button", class:"btn btn-sm " + (cls || "btn-contorno"), text:texto, onclick:fn}); }

  /* Envia um arquivo ao Storage com o login do fundador. Devolve o caminho dentro do bucket. */
  function enviarArquivo(bucket, caminho, arquivo){
    return CE.sessao().then(function(s){
      if(!s) throw Object.assign(new Error("login_necessario"), {codigo:"login_necessario"});
      return fetch(URL_SB + "/storage/v1/object/" + bucket + "/" + caminho.split("/").map(encodeURIComponent).join("/"), {
        method:"POST", body:arquivo,
        headers:{apikey:CHAVE, Authorization:"Bearer " + s.access_token, "x-upsert":"true", "Content-Type":arquivo.type || "application/octet-stream"}
      }).then(function(r){ if(!r.ok) return r.text().then(function(t){ throw new Error("upload " + r.status + " " + t.slice(0, 160)); }); return caminho; });
    });
  }
  function nomeSeguro(n){ var p = n.lastIndexOf("."); var ext = p > 0 ? n.slice(p).toLowerCase().replace(/[^.a-z0-9]/g, "") : ""; return slugify(p > 0 ? n.slice(0, p) : n) + ext; }

  /* ---------- abas ---------- */
  function montar(){
    raiz.innerHTML = "";
    raiz.appendChild(el("p", {class:"rotulo", text:"Escola ConstruExpert"}));
    raiz.appendChild(el("h1", {class:"t-disp", id:"t-admin", style:"font-size:clamp(2rem,6vw,3rem);margin-top:10px", text:"Área do fundador"}));
    var abas = el("div", {class:"adm-abas", role:"tablist"});
    ABAS.forEach(function(a){
      abas.appendChild(el("button", {type:"button", role:"tab", "aria-selected": a[0] === abaAtual ? "true" : "false", text:a[1], onclick:function(){
        abaAtual = a[0]; [].forEach.call(abas.children, function(b){ b.setAttribute("aria-selected", b.textContent === a[1] ? "true" : "false"); });
        history.replaceState(null, "", "#" + a[0]); abrir();
      }}));
    });
    raiz.appendChild(abas);
    painel = el("div", {});
    raiz.appendChild(painel);
    abrir();
  }
  function abrir(){
    painel.innerHTML = ""; painel.appendChild(el("p", {class:"carregando", text:"Carregando…"}));
    ({resumo:resumo, alunos:alunos, vendas:vendas, relatorio:relatorio, cursos:cursos, equipe:equipe})[abaAtual]()
      .catch(function(e){ painel.innerHTML = ""; CE.aviso(painel, msgErro(e), "erro"); console.warn(e); });
  }

  function resumo(){
    return CE.rpc("admin_resumo").then(function(r){
      painel.innerHTML = "";
      var n = function(v, t){ return el("div", {class:"numero"}, [el("b", {text:String(v)}), el("span", {text:t})]); };
      painel.appendChild(el("div", {class:"adm-num"}, [
        n(r.alunos, "alunos cadastrados"), n(r.alunos_7d, "alunos novos em 7 dias"),
        n(r.cadastros_relatorio, "cadastros do Relatório"), n(r.cadastros_relatorio_7d, "do Relatório em 7 dias"),
        n(r.vendas_pagas, "vendas pagas"), n(CE.reais2(r.receita_centavos), "receita"),
        n(r.aulas_concluidas, "aulas concluídas"), n(r.certificados, "certificados emitidos")
      ]));
      painel.appendChild(el("p", {class:"pequeno suave", style:"margin-top:14px", text:"Números ao vivo do banco. As vendas também aparecem no painel do Asaas."}));
    });
  }

  function alunos(){
    var busca = inp({placeholder:"Nome, e-mail ou WhatsApp", type:"search"}), lista = el("div", {});
    function carregar(){
      lista.innerHTML = ""; lista.appendChild(el("p", {class:"carregando", text:"Carregando…"}));
      return CE.rpc("admin_alunos", {p_busca: busca.value || null}).then(function(rs){
        lista.innerHTML = "";
        var bt = botao("Exportar CSV", "btn-preto", function(){
          csv("alunos-construexpert.csv", ["cadastro","nome","email","whatsapp","perfil","uf","aceita_conteudo","aceita_marcas","produtos","aulas_concluidas","certificados","papel","utm_source","utm_campaign"],
            rs.map(function(a){ return [dataCurta(a.cadastrado_em), a.nome, a.email, a.whatsapp, CE.PERFIS[a.perfil] || a.perfil, a.uf, a.consent_ce ? "sim" : "não", a.consent_parceiros ? "sim" : "não",
              a.produtos.map(function(p){ return p.produto; }).join(" | "), a.aulas_concluidas, a.certificados, a.papel, a.utm_source, a.utm_campaign]; }));
        });
        lista.appendChild(el("div", {class:"adm-barra"}, [el("p", {class:"suave", text:rs.length + " pessoa(s)"}), bt]));
        lista.appendChild(tabela(["Cadastro","Nome","E-mail","WhatsApp","Perfil","UF","Produtos","Aulas","Certif.","Aceita contato"],
          rs.map(function(a){ return [dataCurta(a.cadastrado_em), a.nome, a.email, a.whatsapp, CE.PERFIS[a.perfil] || a.perfil, a.uf,
            a.produtos.map(function(p){ return p.produto; }).join(", "), a.aulas_concluidas, a.certificados,
            (a.consent_ce ? "CE" : "") + (a.consent_ce && a.consent_parceiros ? " + " : "") + (a.consent_parceiros ? "marcas" : "")]; })));
      });
    }
    var t; busca.addEventListener("input", function(){ clearTimeout(t); t = setTimeout(carregar, 350); });
    painel.innerHTML = "";
    painel.appendChild(el("div", {class:"adm-barra"}, [campo("Buscar aluno", busca)]));
    painel.appendChild(lista);
    return carregar();
  }

  function vendas(){
    return CE.rpc("admin_vendas").then(function(vs){
      painel.innerHTML = "";
      painel.appendChild(el("div", {class:"adm-barra"}, [el("p", {class:"suave", text:vs.length + " pedido(s). Estornos e reembolsos são feitos no painel do Asaas; o acesso é retirado sozinho."}),
        botao("Exportar CSV", "btn-preto", function(){ csv("vendas-construexpert.csv", ["data","produto","valor","forma","parcelas","situacao","nota_fiscal","aluno","email","cobranca_asaas"],
          vs.map(function(v){ return [dataCurta(v.pedido_em), v.produto, reaisCampo(v.valor_centavos), v.forma, v.parcelas, STATUS[v.status] || v.status, v.nota_fiscal_status, v.aluno, v.email, v.cobranca_ref]; })); })]));
      painel.appendChild(tabela(["Data","Produto","Valor","Forma","Situação","Aluno","E-mail","Cobrança"],
        vs.map(function(v){ return [dataCurta(v.pedido_em), v.produto, CE.reais2(v.valor_centavos), v.forma === "PIX" ? "Pix" : "Cartão " + v.parcelas + "x", STATUS[v.status] || v.status, v.aluno, v.email, v.cobranca_ref]; })));
    });
  }

  function relatorio(){
    return CE.rpc("admin_cadastros_relatorio").then(function(ls){
      painel.innerHTML = "";
      painel.appendChild(el("div", {class:"adm-barra"}, [el("p", {class:"suave", text:ls.length + " cadastro(s) na página do Relatório de Mercado."}),
        botao("Exportar CSV", "btn-preto", function(){ csv("cadastros-relatorio.csv", ["data","nome","email","whatsapp","perfil","uf","edicao","aceita_contato","origem","utm_source","utm_campaign"],
          ls.map(function(l){ return [dataCurta(l.cadastrado_em), l.nome, l.email, l.whatsapp, CE.PERFIS[l.perfil] || l.perfil, l.uf, l.edicao, l.consentimento ? "sim" : "não", l.origem, l.utm_source, l.utm_campaign]; })); })]));
      painel.appendChild(tabela(["Data","Nome","E-mail","WhatsApp","Perfil","UF","Edição","Aceita contato","Origem"],
        ls.map(function(l){ return [dataCurta(l.cadastrado_em), l.nome, l.email, l.whatsapp, CE.PERFIS[l.perfil] || l.perfil, l.uf, l.edicao, l.consentimento ? "sim" : "não", l.utm_source || l.origem]; })));
    });
  }

  /* ---------- cursos e materiais ---------- */
  function cursos(){
    return CE.rpc("admin_produtos").then(function(d){
      dados = d; painel.innerHTML = "";
      painel.appendChild(el("div", {class:"adm-barra"}, [
        el("p", {class:"suave", text:"Cursos, e-books, trilhas e kits. Clique em Editar para mudar dados, enviar capa, criar aulas, subir materiais e colocar vídeos."}),
        botao("+ Novo produto", "btn-preto", function(){ editarProduto(null); })]));
      painel.appendChild(el("div", {class:"adm-lista"}, d.produtos.map(function(p){
        return el("div", {class:"adm-item"}, [
          el("div", {style:"display:flex;gap:14px;align-items:center"}, [
            p.capa_url ? el("img", {class:"adm-capa", src:p.capa_url, alt:"", style:"width:44px;height:62px"}) : null,
            el("div", {}, [el("b", {text:p.titulo}), el("div", {class:"meta", text:[CE.TIPOS[p.tipo] || p.tipo, p.gratuito ? "Grátis" : CE.reais2(p.preco_centavos), p.aulas.length + " aula(s)", p.alunos + " aluno(s)", p.publicado ? "publicado" : "rascunho"].join(" · ")})])
          ]),
          el("div", {class:"adm-acoes"}, [
            p.publicado ? el("a", {class:"btn btn-sm btn-contorno", href:"../curso/?p=" + encodeURIComponent(p.slug), target:"_blank", rel:"noopener", text:"Ver no site"}) : null,
            botao("Editar", "btn-preto", function(){ editarProduto(p); })
          ])
        ]);
      })));
    });
  }

  function editarProduto(p){
    var novo = !p; p = p || {tipo:"curso", gratuito:true, preco_centavos:0, parcelas_max:1, publicado:false, ordem:50, profissoes:[], oferta:{}, aulas:[], modulos:[]};
    var oferta = p.oferta || {};
    painel.innerHTML = "";
    painel.appendChild(botao("← Voltar para a lista", "btn-contorno", function(){ cursos(); }));
    painel.appendChild(el("h2", {class:"adm-sub", text: novo ? "Novo produto" : p.titulo}));

    var f = {
      titulo: inp({value:p.titulo || ""}), slug: inp({value:p.slug || ""}), tipo: sel(Object.keys(CE.TIPOS).map(function(k){ return [k, CE.TIPOS[k]]; }), p.tipo),
      subtitulo: inp({value:p.subtitulo || ""}), descricao: el("textarea", {}), ordem: inp({type:"number", value:p.ordem}),
      preco: inp({value: reaisCampo(p.preco_centavos || 0), inputmode:"decimal"}), parcelas: inp({type:"number", min:"1", max:"12", value:p.parcelas_max || 1}),
      carga: inp({type:"number", step:"0.5", value:p.carga_horaria_horas == null ? "" : p.carga_horaria_horas}),
      link: inp({value:p.link_externo || ""}),
      patrocinador: sel([["", "Nenhum"]].concat(dados.patrocinadores.map(function(x){ return [x.id, x.nome]; })), p.patrocinador_id || ""),
      recebe: el("textarea", {}), paraQuem: el("textarea", {}), naoE: el("textarea", {}), faq: el("textarea", {})
    };
    f.descricao.value = p.descricao || "";
    f.recebe.value = (oferta.recebe || []).join("\n"); f.paraQuem.value = (oferta.para_quem || []).join("\n"); f.naoE.value = (oferta.nao_e_para || []).join("\n");
    f.faq.value = (oferta.faq || []).map(function(x){ return x.p + " | " + x.r; }).join("\n");
    var gratis = chk("Gratuito", p.gratuito), cert = chk("Emite certificado ao concluir", p.emite_certificado), publ = chk("Publicado (aparece no site)", p.publicado);
    var slugTocado = !novo;
    f.slug.addEventListener("input", function(){ slugTocado = true; });
    f.titulo.addEventListener("input", function(){ if(!slugTocado) f.slug.value = slugify(f.titulo.value); });
    var profs = dados.profissoes.map(function(x){ return {id:x.id, c:chk(x.nome, (p.profissoes || []).indexOf(x.id) >= 0)}; });

    var capaUrl = p.capa_url || "", capaImg = el("img", {class:"adm-capa", alt:"Capa", src:capaUrl || null, style:capaUrl ? null : "display:none"});
    var capaFile = el("input", {type:"file", accept:"image/jpeg,image/png,image/webp"});
    capaFile.addEventListener("change", function(){
      var a = capaFile.files[0]; if(!a) return;
      if(!f.slug.value){ avisar(painel, "Preencha o título antes de enviar a capa.", "erro"); return; }
      var caminho = slugify(f.slug.value) + "/" + Date.now() + "-" + nomeSeguro(a.name);
      enviarArquivo("capas", caminho, a).then(function(){
        capaUrl = URL_SB + "/storage/v1/object/public/capas/" + caminho; capaImg.src = capaUrl; capaImg.style.display = "";
        avisar(painel, "Capa enviada. Clique em Salvar produto para gravar.", "ok");
      }).catch(function(e){ avisar(painel, msgErro(e), "erro"); });
    });

    var form = el("div", {class:"form-box"}, [el("div", {class:"adm-form"}, [
      campo("Título", f.titulo, null, "inteiro"),
      campo("Endereço no site (slug)", f.slug, "Vira /curso/?p=" + (p.slug || "endereco") + ". Só letras minúsculas, números e hífen."),
      campo("Tipo", f.tipo),
      campo("Subtítulo (uma linha)", f.subtitulo, null, "inteiro"),
      campo("Descrição", f.descricao, null, "inteiro"),
      el("div", {class:"campo inteiro"}, [el("span", {class:"lbl", text:"Capa (JPG, PNG ou WebP, até 5 MB; formato em pé, 3:4)"}), el("div", {style:"display:flex;gap:14px;align-items:center;flex-wrap:wrap"}, [capaImg, capaFile])]),
      el("div", {class:"campo inteiro"}, [gratis.el]),
      campo("Preço à vista no Pix (R$)", f.preco), campo("Parcelas máximas no cartão", f.parcelas),
      el("div", {class:"campo inteiro"}, [el("span", {class:"lbl", text:"Profissões (onde aparece no catálogo)"}), el("div", {class:"adm-checks"}, profs.map(function(x){ return x.c.el; }))]),
      el("div", {class:"campo"}, [cert.el]), campo("Carga horária (horas)", f.carga),
      campo("Marca parceira (trilha patrocinada)", f.patrocinador), campo("Ordem no catálogo (menor aparece antes)", f.ordem),
      campo("Link externo (opcional)", f.link, "Se preencher, o card leva para esse endereço em vez da página do curso.", "inteiro"),
      campo("O que a pessoa recebe (um item por linha)", f.recebe, null, "inteiro"),
      campo("Para quem é (um por linha)", f.paraQuem), campo("Não é para (um por linha)", f.naoE),
      campo("Perguntas frequentes (uma por linha: pergunta | resposta)", f.faq, null, "inteiro"),
      el("div", {class:"campo inteiro"}, [publ.el])
    ])]);
    var salvar = botao(novo ? "Criar produto" : "Salvar produto", "btn-preto", function(){
      salvar.disabled = true;
      var o = Object.assign({}, oferta, {recebe:linhas(f.recebe.value), para_quem:linhas(f.paraQuem.value), nao_e_para:linhas(f.naoE.value),
        faq:linhas(f.faq.value).map(function(l){ var i = l.indexOf("|"); return i < 0 ? {p:l, r:""} : {p:l.slice(0, i).trim(), r:l.slice(i + 1).trim()}; })});
      CE.rpc("admin_salvar_produto", {p:{
        id:p.id || null, titulo:f.titulo.value, slug:slugify(f.slug.value || f.titulo.value), tipo:f.tipo.value, subtitulo:f.subtitulo.value, descricao:f.descricao.value,
        capa_url:capaUrl, link_externo:f.link.value, gratuito:gratis.input.checked, preco_centavos:centavos(f.preco.value), parcelas_max:parseInt(f.parcelas.value, 10) || 1,
        patrocinador_id:f.patrocinador.value || null, emite_certificado:cert.input.checked, carga_horaria_horas:f.carga.value, oferta:o,
        publicado:publ.input.checked, ordem:parseInt(f.ordem.value, 10) || 0, profissoes:profs.filter(function(x){ return x.c.input.checked; }).map(function(x){ return x.id; })
      }}).then(function(id){
        return CE.rpc("admin_produtos").then(function(d){ dados = d; var np = d.produtos.filter(function(x){ return x.id === id; })[0]; editarProduto(np); avisar(painel, "Produto salvo.", "ok"); });
      }).catch(function(e){ salvar.disabled = false; avisar(painel, msgErro(e), "erro"); });
    });
    form.appendChild(el("div", {style:"margin-top:18px"}, [salvar]));
    painel.appendChild(form);
    if(!novo) painel.appendChild(blocoAulas(p));
  }

  function blocoAulas(p){
    var box = el("div", {});
    box.appendChild(el("h2", {class:"adm-sub", text:"Módulos e aulas"}));
    box.appendChild(el("p", {class:"suave pequeno", text:"Vídeo: suba no YouTube como \"Não listado\", copie o link (botão Compartilhar) e cole na aula. Material: escolha o arquivo e ele sobe protegido, só para quem tem acesso."}));
    // módulos
    var mods = el("div", {class:"adm-lista", style:"margin:14px 0"});
    p.modulos.forEach(function(m){
      var t = inp({value:m.titulo}), o = inp({type:"number", value:m.ordem, style:"max-width:90px"});
      mods.appendChild(el("div", {class:"adm-item"}, [el("div", {style:"display:flex;gap:10px;flex:1;flex-wrap:wrap"}, [campo("Módulo", t), campo("Ordem", o)]), el("div", {class:"adm-acoes"}, [
        botao("Salvar", "btn-contorno", function(){ CE.rpc("admin_salvar_modulo", {p:{id:m.id, titulo:t.value, ordem:parseInt(o.value, 10) || 0}}).then(recarregar(p.id, "Módulo salvo.")).catch(function(e){ avisar(painel, msgErro(e), "erro"); }); }),
        botao("Excluir", "btn-contorno", function(){ if(confirm("Excluir o módulo \"" + m.titulo + "\"? As aulas dele continuam, sem módulo.")) CE.rpc("admin_excluir_modulo", {p_id:m.id}).then(recarregar(p.id, "Módulo excluído.")).catch(function(e){ avisar(painel, msgErro(e), "erro"); }); })
      ])]));
    });
    box.appendChild(mods);
    box.appendChild(botao("+ Novo módulo", "btn-contorno", function(){
      var t = prompt("Nome do módulo"); if(!t) return;
      CE.rpc("admin_salvar_modulo", {p:{produto_id:p.id, titulo:t, ordem:(p.modulos.length + 1) * 10}}).then(recarregar(p.id, "Módulo criado.")).catch(function(e){ avisar(painel, msgErro(e), "erro"); });
    }));
    // aulas
    var lista = el("div", {style:"margin-top:18px"});
    p.aulas.forEach(function(a){ lista.appendChild(formAula(p, a, false)); });
    box.appendChild(lista);
    box.appendChild(el("div", {style:"margin-top:14px"}, [botao("+ Nova aula", "btn-preto", function(){
      lista.appendChild(formAula(p, {titulo:"", ordem:(p.aulas.length + 1) * 10, publicado:true, previa:false, modulo_id:p.modulos.length ? p.modulos[p.modulos.length - 1].id : null}, true));
    })]));
    return box;
  }

  function formAula(p, a, aberto){
    var d = el("details", {class:"adm-aula"}); if(aberto) d.open = true;
    var tipoTxt = a.video_embed_url ? "vídeo" : a.arquivo_path ? "material" : a.texto ? "texto" : "vazia";
    d.appendChild(el("summary", {}, [el("span", {text:(a.ordem != null ? a.ordem + " · " : "") + (a.titulo || "Nova aula")}), el("span", {class:"pequeno suave", text:tipoTxt + (a.publicado === false ? " · oculta" : "") + (a.previa ? " · prévia grátis" : "")})]));
    var titulo = inp({value:a.titulo || ""}), ordem = inp({type:"number", value:a.ordem == null ? "" : a.ordem}), dur = inp({type:"number", value:a.duracao_min == null ? "" : a.duracao_min});
    var modulo = sel([["", "Sem módulo"]].concat(p.modulos.map(function(m){ return [m.id, m.titulo]; })), a.modulo_id || "");
    var video = inp({value:a.video_embed_url || "", placeholder:"https://youtu.be/…"});
    var texto = el("textarea", {}); texto.value = a.texto || "";
    var aviso = inp({value:a.aviso || "", placeholder:"Ex.: vídeo em gravação, chega na semana que vem"});
    var arqPath = a.arquivo_path || "", arqNome = a.arquivo_nome || "";
    var arqInfo = el("p", {class:"pequeno", text: arqPath ? "Arquivo atual: " + arqNome + " (" + arqPath + ")" : "Nenhum arquivo."});
    var arq = el("input", {type:"file"});
    arq.addEventListener("change", function(){
      var f = arq.files[0]; if(!f) return;
      if(f.size > 50 * 1024 * 1024){ avisar(painel, "Arquivo acima de 50 MB. Para vídeos use o Panda Video; para PDFs, comprima antes.", "erro"); return; }
      arqInfo.textContent = "Enviando " + f.name + "…";
      enviarArquivo("conteudo", "materiais/" + p.slug + "/" + Date.now() + "-" + nomeSeguro(f.name), f).then(function(c){
        arqPath = c; arqNome = f.name; arqInfo.innerHTML = ""; arqInfo.appendChild(el("span", {class:"adm-ok", text:"Enviado: " + f.name + ". Clique em Salvar aula."}));
      }).catch(function(e){ arqInfo.textContent = msgErro(e); });
    });
    var tirarArq = botao("Tirar arquivo da aula", "btn-contorno", function(){ arqPath = ""; arqNome = ""; arqInfo.textContent = "Sem arquivo (salve para gravar)."; });
    var publ = chk("Publicada", a.publicado !== false), prev = chk("Prévia grátis (aberta para quem ainda não comprou)", a.previa);
    d.appendChild(el("div", {class:"adm-form"}, [
      campo("Título da aula", titulo, null, "inteiro"), campo("Módulo", modulo), campo("Ordem", ordem), campo("Duração (min)", dur),
      el("div", {class:"campo"}, [publ.el, prev.el]),
      campo("Vídeo: link do YouTube", video, "No YouTube, deixe o vídeo como Não listado, toque em Compartilhar e copie o link. Também aceita link do Panda Video ou Bunny Stream.", "inteiro"),
      el("div", {class:"campo inteiro"}, [el("span", {class:"lbl", text:"Material para baixar (PDF, planilha, modelo)"}), arq, arqInfo, arqPath ? tirarArq : null]),
      campo("Texto da aula (opcional). Use \"## \" para subtítulo e \"- \" para lista", texto, null, "inteiro"),
      campo("Aviso no topo da aula (opcional)", aviso, null, "inteiro")
    ]));
    var salvar = botao("Salvar aula", "btn-preto", function(){
      salvar.disabled = true;
      CE.rpc("admin_salvar_aula", {p:{id:a.id || null, produto_id:p.id, modulo_id:modulo.value || null, titulo:titulo.value, ordem:parseInt(ordem.value, 10) || 0,
        duracao_min:dur.value, previa:prev.input.checked, publicado:publ.input.checked,
        tipo: video.value.trim() ? "video" : arqPath ? "arquivo" : "texto",
        conteudo:{video_embed_url:video.value.trim(), texto:texto.value, arquivo_path:arqPath, arquivo_nome:arqNome, aviso:aviso.value}}})
        .then(recarregar(p.id, "Aula salva.")).catch(function(e){ salvar.disabled = false; avisar(painel, msgErro(e), "erro"); });
    });
    var acoes = el("div", {class:"adm-acoes", style:"margin-top:12px"}, [salvar]);
    if(a.id){
      acoes.appendChild(el("a", {class:"btn btn-sm btn-contorno", href:"../aula/?a=" + a.id, target:"_blank", rel:"noopener", text:"Ver aula"}));
      acoes.appendChild(botao("Excluir aula", "btn-contorno", function(){ if(confirm("Excluir a aula \"" + a.titulo + "\"? O progresso dos alunos nela também sai.")) CE.rpc("admin_excluir_aula", {p_id:a.id}).then(recarregar(p.id, "Aula excluída.")).catch(function(e){ avisar(painel, msgErro(e), "erro"); }); }));
    }
    d.appendChild(acoes);
    return d;
  }

  function recarregar(id, msg){
    return function(){ return CE.rpc("admin_produtos").then(function(d){ dados = d; editarProduto(d.produtos.filter(function(x){ return x.id === id; })[0]); if(msg) avisar(painel, msg, "ok"); }); };
  }

  /* ---------- acessos e equipe ---------- */
  function equipe(){
    return CE.rpc("admin_produtos").then(function(d){
      dados = d; painel.innerHTML = "";
      var email1 = inp({type:"email", placeholder:"email@exemplo.com"}), prod = sel(d.produtos.map(function(x){ return [x.id, x.titulo]; }));
      var b1 = botao("Liberar acesso", "btn-preto", function(){
        CE.rpc("admin_liberar_acesso", {p_email:email1.value, p_produto:prod.value}).then(function(r){
          if(!r.ok) throw Object.assign(new Error(r.erro), {codigo:r.erro}); avisar(painel, "Acesso liberado para " + email1.value + ".", "ok"); email1.value = "";
        }).catch(function(e){ avisar(painel, msgErro(e), "erro"); });
      });
      var email2 = inp({type:"email", placeholder:"email@exemplo.com"}), papel = sel([["admin","Fundador / equipe (acesso a esta área)"],["patrocinador","Marca parceira (painel da marca)"],["aluno","Aluno (tirar acessos especiais)"]]);
      var marca = sel([["", "Escolha a marca"]].concat(d.patrocinadores.map(function(x){ return [x.id, x.nome]; })));
      var b2 = botao("Salvar papel", "btn-preto", function(){
        if(papel.value === "patrocinador" && !marca.value){ avisar(painel, "Escolha a marca.", "erro"); return; }
        CE.rpc("admin_definir_papel", {p_email:email2.value, p_papel:papel.value, p_patrocinador:marca.value || null}).then(function(r){
          if(!r.ok) throw Object.assign(new Error(r.erro), {codigo:r.erro}); avisar(painel, "Papel atualizado para " + email2.value + ".", "ok"); email2.value = "";
        }).catch(function(e){ avisar(painel, msgErro(e), "erro"); });
      });
      painel.appendChild(el("div", {class:"form-box"}, [el("h3", {text:"Liberar um curso para alguém"}),
        el("p", {text:"Cortesia, aluno que comprou na Eduzz, convidado de marca. A pessoa precisa ter entrado uma vez em /entrar/."}),
        el("div", {class:"adm-form", style:"margin-top:14px"}, [campo("E-mail", email1), campo("Produto", prod)]), b1]));
      painel.appendChild(el("div", {class:"form-box", style:"margin-top:18px"}, [el("h3", {text:"Equipe e marcas parceiras"}),
        el("p", {text:"Dê acesso a esta área para alguém da equipe, ou ligue a pessoa de uma marca ao painel da trilha dela."}),
        el("div", {class:"adm-form", style:"margin-top:14px"}, [campo("E-mail", email2), campo("Papel", papel), campo("Marca (se for parceira)", marca)]), b2]));
    });
  }

  /* ---------- início ---------- */
  CE.sessao().then(function(s){
    if(!s){ CE.irParaLogin(location.pathname); return; }
    return CE.rpc("e_admin").then(function(ok){
      if(!ok){
        raiz.innerHTML = "";
        raiz.appendChild(el("h1", {class:"t-disp", id:"t-admin", style:"font-size:2rem", text:"Área restrita"}));
        raiz.appendChild(el("p", {class:"lead", text:"Esta área é só da equipe ConstruExpert. Você entrou como " + (s.user && s.user.email) + "."}));
        return;
      }
      var h = location.hash.replace("#", ""); if(ABAS.some(function(a){ return a[0] === h; })) abaAtual = h;
      montar();
    });
  }).catch(function(e){
    if(e && e.codigo === "login_necessario") return CE.irParaLogin(location.pathname);
    raiz.innerHTML = ""; CE.aviso(raiz, "Não foi possível abrir a área do fundador agora.", "erro"); console.warn(e);
  });
})();
