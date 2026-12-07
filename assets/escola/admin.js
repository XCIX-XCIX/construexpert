/* Área do fundador (/admin/): resumo, alunos, vendas, cadastros do Relatório, cursos e materiais, acessos e equipe.
   Só funciona para quem tem papel "admin" no banco: todas as funções (admin_*) conferem isso no servidor.
   Arquivos vão direto ao Storage do Supabase com o login do fundador (bucket privado "conteudo" e público "capas"). */
(function(){
  "use strict";
  var CE = window.CE, el = CE.el, raiz = document.getElementById("admin");
  var C = window.CE_CONFIG || {}, URL_SB = (C.SUPABASE_URL || "").replace(/\/+$/, ""), CHAVE = C.SUPABASE_ANON_KEY || "";
  if(!CE.configurado()){ CE.avisoNaoConfigurado(raiz); return; }

  var ABAS = [["resumo","Resumo"],["alunos","Alunos"],["vendas","Vendas"],["relatorio","Cadastros do Relatório"],["cursos","Cursos e materiais"],["patrocinadores","Patrocinadores"],["equipe","Acessos e equipe"],["escola","Proteção e indicação"]];
  var FUNCOES = (C.FUNCOES_URL || (URL_SB ? URL_SB + "/functions/v1" : "")).replace(/\/+$/, "");
  var OBJETIVOS = [["cobrar-melhor","Cobrar melhor"],["mais-clientes","Conseguir mais clientes"],["seguranca","Segurança"],["ler-projeto","Ler planta e projeto"],["gestao-obra","Organizar a obra"],["tecnica","Técnica de execução"]];
  var VOZES = [["a","Ana"],["b","Bruno"],["c","Carla"]];
  var STATUS = {aguardando:"Aguardando pagamento", pago:"Pago", erro:"Erro na cobrança", cancelado:"Cancelado", estornado:"Estornado", expirado:"Expirado"};
  var ERROS = {
    sem_permissao:"Sua conta não tem acesso à área do fundador.", titulo_obrigatorio:"Preencha o título.",
    video_nao_permitido:"Link de vídeo não aceito. Cole o link do vídeo no YouTube (ex.: https://youtu.be/...), ou o link de incorporação do Panda Video ou do Bunny Stream.",
    email_sem_cadastro:"Esse e-mail ainda não tem cadastro. Peça para a pessoa entrar uma vez em /entrar/ e tente de novo.",
    nao_pode_tirar_o_proprio_admin:"Você não pode tirar o seu próprio acesso de fundador.",
    marca_obrigatoria:"Escolha a marca.", papel_invalido:"Papel inválido.",
    produtos_preco_coerente:"Produto pago precisa de preço maior que zero.", produtos_slug_key:"Já existe um produto com esse endereço (slug).",
    caminho_invalido:"Arquivo de áudio inválido (use MP3, M4A ou OGG).", audios_invalidos:"No máximo 3 vozes por aula.",
    produto_invalido:"Produto do prêmio não encontrado.", quiz_correta_dentro:"Marque qual alternativa é a certa.",
    sem_chave_voz:"O gerador de voz ainda não foi ligado: falta a chave do serviço de voz no Supabase (veja a aba Proteção e indicação).",
    nome_obrigatorio:"Preencha o nome da marca.", slug_invalido:"O endereço (slug) só pode ter letras minúsculas, números e hífen.",
    patrocinadores_slug_key:"Já existe uma marca com esse endereço (slug).", logo_invalido:"O logo precisa ser um link https (ou envie o arquivo).",
    aula_sem_texto:"Esta aula não tem texto para virar áudio. Escreva o texto (ou o roteiro) da aula e salve antes."
  };
  var painel, abaAtual = "resumo", dados = {}, PAPEL = null;
  var ABAS_MARKETING = ["resumo", "relatorio", "cursos", "patrocinadores"];
  function fundador(){ return PAPEL === "admin"; }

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
    raiz.appendChild(el("h1", {class:"t-disp", id:"t-admin", style:"font-size:clamp(2rem,6vw,3rem);margin-top:10px", text: fundador() ? "Área do fundador" : "Área da equipe"}));
    if(!fundador()) raiz.appendChild(el("p", {class:"suave", style:"margin-top:6px", text:"Acesso de marketing: conteúdo, marcas e cadastros. Vendas, alunos, preços e acessos ficam com o fundador."}));
    var abas = el("div", {class:"adm-abas", role:"tablist"});
    ABAS.filter(function(a){ return fundador() || ABAS_MARKETING.indexOf(a[0]) >= 0; }).forEach(function(a){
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
    ({resumo:resumo, alunos:alunos, vendas:vendas, relatorio:relatorio, cursos:cursos, patrocinadores:patrocinadores, equipe:equipe, escola:escola})[abaAtual]()
      .catch(function(e){ painel.innerHTML = ""; CE.aviso(painel, msgErro(e), "erro"); console.warn(e); });
  }

  function resumo(){
    return CE.rpc("admin_resumo").then(function(r){
      painel.innerHTML = "";
      var n = function(v, t){ return el("div", {class:"numero"}, [el("b", {text:String(v)}), el("span", {text:t})]); };
      painel.appendChild(el("div", {class:"adm-num"}, [
        n(r.alunos, "alunos cadastrados"), n(r.alunos_7d, "alunos novos em 7 dias"),
        n(r.cadastros_relatorio, "cadastros do Relatório"), n(r.cadastros_relatorio_7d, "do Relatório em 7 dias"),
      ].concat(r.receita_centavos == null ? [] : [n(r.vendas_pagas, "vendas pagas"), n(CE.reais2(r.receita_centavos), "receita")]).concat([
        n(r.aulas_concluidas, "aulas concluídas"), n(r.certificados, "certificados emitidos")
      ]).concat(r.quiz_respondidos == null ? [] : [
        n(r.quiz_respondidos, "testes respondidos"), n(r.quiz_acerto_pct == null ? "–" : r.quiz_acerto_pct + "%", "de acerto na 1ª tentativa"),
        n(r.diagnosticos, "diagnósticos feitos"), n(r.indicacoes_valendo + " de " + r.indicacoes, "indicações que já valem")
      ])));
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
      painel.appendChild(el("div", {class:"adm-barra"}, [el("p", {class:"suave", text:ls.length + " cadastro(s) na página do Relatório de Mercado" + (fundador() ? "." : ", só de quem aceitou receber conteúdo do ConstruExpert.")}),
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
      prazo: inp({type:"number", min:"1", max:"3650", placeholder:"vazio = vitalício", value: novo ? 365 : (p.prazo_acesso_dias == null ? "" : p.prazo_acesso_dias)}),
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
    var objs = OBJETIVOS.map(function(x){ return {id:x[0], c:chk(x[1], (p.objetivos || []).indexOf(x[0]) >= 0)}; });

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

    if(!fundador()){
      [gratis.input, f.preco, f.parcelas, f.prazo, f.patrocinador].forEach(function(x){ x.disabled = true; });
      if(!p.gratuito) publ.input.disabled = true;
    }
    var form = el("div", {class:"form-box"}, [fundador() ? null : el("p", {class:"aviso-box", style:"margin-bottom:14px", text:"Preço, parcelas, gratuidade, prazo de acesso, marca parceira e publicação de curso pago só o fundador muda. Produto novo criado aqui nasce gratuito."}), el("div", {class:"adm-form"}, [
      campo("Título", f.titulo, null, "inteiro"),
      campo("Endereço no site (slug)", f.slug, "Vira /curso/?p=" + (p.slug || "endereco") + ". Só letras minúsculas, números e hífen."),
      campo("Tipo", f.tipo),
      campo("Subtítulo (uma linha)", f.subtitulo, null, "inteiro"),
      campo("Descrição", f.descricao, null, "inteiro"),
      el("div", {class:"campo inteiro"}, [el("span", {class:"lbl", text:"Capa (JPG, PNG ou WebP, até 5 MB; formato em pé, 3:4)"}), el("div", {style:"display:flex;gap:14px;align-items:center;flex-wrap:wrap"}, [capaImg, capaFile])]),
      el("div", {class:"campo inteiro"}, [gratis.el]),
      campo("Preço à vista no Pix (R$)", f.preco), campo("Parcelas máximas no cartão", f.parcelas),
      el("div", {class:"campo inteiro"}, [el("span", {class:"lbl", text:"Profissões (onde aparece no catálogo)"}), el("div", {class:"adm-checks"}, profs.map(function(x){ return x.c.el; }))]),
      el("div", {class:"campo inteiro"}, [el("span", {class:"lbl", text:"Objetivos que atende (o diagnóstico usa para recomendar)"}), el("div", {class:"adm-checks"}, objs.map(function(x){ return x.c.el; }))]),
      el("div", {class:"campo"}, [cert.el]), campo("Carga horária (horas)", f.carga), campo("Dias de acesso após a compra (vazio = vitalício)", f.prazo),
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
        patrocinador_id:f.patrocinador.value || null, emite_certificado:cert.input.checked, carga_horaria_horas:f.carga.value, prazo_acesso_dias:f.prazo.value, oferta:o,
        publicado:publ.input.checked, ordem:parseInt(f.ordem.value, 10) || 0, profissoes:profs.filter(function(x){ return x.c.input.checked; }).map(function(x){ return x.id; }),
        objetivos:objs.filter(function(x){ return x.c.input.checked; }).map(function(x){ return x.id; })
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
    d.appendChild(el("summary", {}, [el("span", {text:(a.ordem != null ? a.ordem + " · " : "") + (a.titulo || "Nova aula")}), el("span", {class:"pequeno suave", text:tipoTxt + (a.publicado === false ? " · oculta" : "") + (a.previa ? " · prévia grátis" : "") + (a.quiz ? " · teste com " + a.quiz : "") + (a.audios && a.audios.length ? " · áudio" : "")})]));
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
    if(a.id){ d.appendChild(blocoAudio(p, a)); d.appendChild(blocoQuiz(p, a)); }
    return d;
  }

  /* ---------- áudio da aula (até 3 vozes) ---------- */
  function blocoAudio(p, a){
    var box = el("div", {class:"adm-sub-bloco"});
    var lista = (a.audios || []).slice();
    box.appendChild(el("h4", {text:"Áudio da aula"}));
    box.appendChild(el("p", {class:"pequeno suave", text:"O aluno escolhe a voz e ouve no carro ou na obra. Gere a partir do texto da aula ou envie um MP3 gravado."}));
    var ul = el("ul", {class:"adm-mini-lista"});
    function desenhar(){
      ul.innerHTML = "";
      if(!lista.length) ul.appendChild(el("li", {class:"suave", text:"Nenhum áudio ainda."}));
      lista.forEach(function(v, i){
        ul.appendChild(el("li", {}, [el("b", {text:v.nome || v.voz}), " · " + v.path + (v.duracao_s ? " · " + Math.round(v.duracao_s / 60) + " min" : "") + " ",
          botao("Tirar", "btn-contorno", function(){ lista.splice(i, 1); gravar("Áudio retirado."); })]));
      });
    }
    function gravar(msg){
      return CE.rpc("admin_salvar_audios", {p_aula:a.id, p_audios:lista}).then(function(){ a.audios = lista.slice(); desenhar(); avisar(painel, msg, "ok"); })
        .catch(function(e){ avisar(painel, msgErro(e), "erro"); });
    }
    desenhar(); box.appendChild(ul);
    var gerar = botao("Gerar as 3 vozes a partir do texto", "btn-preto", function(){
      gerar.disabled = true; gerar.textContent = "Gerando (pode levar 1 minuto)…";
      CE.sessao().then(function(s){
        return fetch(FUNCOES + "/gerar-audio", {method:"POST", headers:{"Content-Type":"application/json", apikey:CHAVE, Authorization:"Bearer " + s.access_token}, body:JSON.stringify({aula_id:a.id})});
      }).then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){ if(!r.ok) throw Object.assign(new Error(j.erro || ("HTTP " + r.status)), {codigo:j.erro}); return j; }); })
        .then(function(j){ lista = j.audios || []; a.audios = lista.slice(); desenhar(); avisar(painel, "Áudio gerado em " + lista.length + " vozes.", "ok"); })
        .catch(function(e){ avisar(painel, msgErro(e), "erro"); })
        .then(function(){ gerar.disabled = false; gerar.textContent = "Gerar as 3 vozes a partir do texto"; });
    });
    var voz = sel(VOZES.map(function(v){ return [v[0], "Voz " + v[1]]; })), arq = el("input", {type:"file", accept:"audio/mpeg,audio/mp4,audio/ogg,.mp3,.m4a,.ogg"});
    var enviar = botao("Enviar MP3", "btn-contorno", function(){
      var f = arq.files[0]; if(!f){ avisar(painel, "Escolha o arquivo de áudio.", "erro"); return; }
      if(f.size > 50 * 1024 * 1024){ avisar(painel, "Áudio acima de 50 MB.", "erro"); return; }
      var ext = (f.name.split(".").pop() || "mp3").toLowerCase().replace(/[^a-z0-9]/g, "");
      if(["mp3","m4a","ogg"].indexOf(ext) < 0){ avisar(painel, "Use MP3, M4A ou OGG.", "erro"); return; }
      enviar.disabled = true;
      enviarArquivo("conteudo", "audios/" + a.id + "/" + voz.value + "-" + Date.now() + "." + ext, f).then(function(caminho){
        var nome = VOZES.filter(function(v){ return v[0] === voz.value; })[0][1];
        lista = lista.filter(function(x){ return x.voz !== voz.value; }).concat([{voz:voz.value, nome:nome, path:caminho}]);
        lista.sort(function(x, y){ return x.voz < y.voz ? -1 : 1; });
        return gravar("Áudio enviado.");
      }).catch(function(e){ avisar(painel, msgErro(e), "erro"); }).then(function(){ enviar.disabled = false; });
    });
    box.appendChild(el("div", {class:"adm-acoes", style:"margin-top:8px;flex-wrap:wrap"}, [gerar, voz, arq, enviar]));
    return box;
  }

  /* ---------- teste (quiz) da aula ---------- */
  function blocoQuiz(p, a){
    var box = el("div", {class:"adm-sub-bloco"});
    box.appendChild(el("h4", {text:"Teste da aula"}));
    box.appendChild(el("p", {class:"pequeno suave", text:"3 a 5 perguntas de múltipla escolha. Cada acerto na primeira tentativa vale 10 pontos no ranking. A resposta certa nunca vai para o navegador do aluno."}));
    var area = el("div", {});
    var abrir = botao("Abrir o teste (" + (a.quiz || 0) + " pergunta" + (a.quiz === 1 ? "" : "s") + ")", "btn-contorno", function(){ abrir.remove(); carregar(); });
    box.appendChild(abrir); box.appendChild(area);
    function carregar(){
      area.innerHTML = ""; area.appendChild(el("p", {class:"carregando", text:"Carregando…"}));
      CE.rpc("admin_quiz", {p_aula:a.id}).then(function(qs){
        area.innerHTML = "";
        qs.forEach(function(q, i){ area.appendChild(formPergunta(q, i)); });
        area.appendChild(botao("+ Nova pergunta", "btn-preto", function(){ this.remove(); area.appendChild(formPergunta({ordem:(qs.length + 1) * 10, opcoes:["", "", ""], correta:0, publicado:true}, qs.length)); }));
      }).catch(function(e){ area.innerHTML = ""; avisar(painel, msgErro(e), "erro"); });
    }
    function formPergunta(q, i){
      var en = el("textarea", {rows:"2"}); en.value = q.enunciado || "";
      var ops = el("textarea", {rows:"4", placeholder:"Uma alternativa por linha (2 a 5)"}); ops.value = (q.opcoes || []).join("\n");
      var cer = el("select", {});
      function opcoesCerta(){
        var ls = linhas(ops.value), v = cer.value === "" ? String(q.correta || 0) : cer.value; cer.innerHTML = "";
        ls.forEach(function(t, j){ var o = el("option", {value:String(j), text:(j + 1) + ". " + t.slice(0, 60)}); if(String(j) === v) o.selected = true; cer.appendChild(o); });
      }
      ops.addEventListener("input", opcoesCerta); opcoesCerta();
      var exp = el("textarea", {rows:"2", placeholder:"Por que essa é a certa (aparece depois que o aluno responde)"}); exp.value = q.explicacao || "";
      var ord = inp({type:"number", value:q.ordem == null ? (i + 1) * 10 : q.ordem});
      var pub = chk("Publicada", q.publicado !== false);
      var salvar = botao("Salvar pergunta", "btn-preto", function(){
        var ls = linhas(ops.value);
        if(en.value.trim().length < 5){ avisar(painel, "Escreva a pergunta.", "erro"); return; }
        if(ls.length < 2 || ls.length > 5){ avisar(painel, "Use de 2 a 5 alternativas, uma por linha.", "erro"); return; }
        salvar.disabled = true;
        CE.rpc("admin_salvar_pergunta", {p:{id:q.id || null, aula_id:a.id, ordem:parseInt(ord.value, 10) || 0, enunciado:en.value, opcoes:ls, correta:parseInt(cer.value, 10) || 0, explicacao:exp.value, publicado:pub.input.checked}})
          .then(function(){ avisar(painel, "Pergunta salva.", "ok"); carregar(); })
          .catch(function(e){ salvar.disabled = false; avisar(painel, msgErro(e), "erro"); });
      });
      var acoes = el("div", {class:"adm-acoes"}, [salvar]);
      if(q.id) acoes.appendChild(botao("Excluir", "btn-contorno", function(){ if(confirm("Excluir esta pergunta?")) CE.rpc("admin_excluir_pergunta", {p_id:q.id}).then(function(){ avisar(painel, "Pergunta excluída.", "ok"); carregar(); }).catch(function(e){ avisar(painel, msgErro(e), "erro"); }); }));
      return el("div", {class:"adm-item", style:"display:block"}, [
        el("p", {class:"pequeno suave", text:"Pergunta " + (i + 1) + (q.respostas ? " · respondida " + q.respostas + " vez(es)" : "")}),
        el("div", {class:"adm-form"}, [campo("Pergunta", en, null, "inteiro"), campo("Alternativas", ops, null, "inteiro"), campo("Alternativa certa", cer), campo("Ordem", ord),
          campo("Explicação", exp, null, "inteiro"), el("div", {class:"campo"}, [pub.el])]), acoes]);
    }
    return box;
  }

  function recarregar(id, msg){
    return function(){ return CE.rpc("admin_produtos").then(function(d){ dados = d; editarProduto(d.produtos.filter(function(x){ return x.id === id; })[0]); if(msg) avisar(painel, msg, "ok"); }); };
  }

  /* ---------- patrocinadores: cadastro e relatório ---------- */
  function patrocinadores(){
    return CE.rpc("admin_patrocinadores").then(function(lista){
      painel.innerHTML = "";
      painel.appendChild(el("div", {class:"adm-barra"}, [
        el("p", {class:"suave", text:"Marcas que apresentam trilhas. Gere o relatório do período (PDF ou planilha) para enviar à marca. Para ligar uma trilha à marca, use Cursos e materiais > Editar > Marca parceira."}),
        botao("+ Nova marca", "btn-preto", function(){ editarMarca(null); })]));
      if(!lista.length){ painel.appendChild(el("p", {class:"vazio", text:"Nenhuma marca cadastrada ainda."})); return; }
      var h = new Date(), y = h.getFullYear(), m = h.getMonth();
      var iso = function(d){ return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
      var mesPassado = "&de=" + iso(new Date(y, m - 1, 1)) + "&ate=" + iso(new Date(y, m, 0));
      var esteMes = "&de=" + iso(new Date(y, m, 1)) + "&ate=" + iso(h);
      painel.appendChild(el("div", {class:"adm-lista"}, lista.map(function(p){
        var base = "patrocinador/?p=" + encodeURIComponent(p.id);
        return el("div", {class:"adm-item"}, [
          el("div", {style:"display:flex;gap:14px;align-items:center"}, [
            p.logo_url ? el("img", {src:p.logo_url, alt:"", style:"width:56px;height:40px;object-fit:contain"}) : null,
            el("div", {}, [el("b", {text:p.nome}), el("div", {class:"meta", text:[
              p.exemplo ? "exemplo" : (p.ativo ? "ativa" : "inativa"),
              p.produtos.length + " trilha(s)" + (p.produtos.length ? ": " + p.produtos.map(function(x){ return x.titulo; }).join(", ") : ""),
              p.inscritos + " inscrição(ões)"].join(" · ")})])
          ]),
          el("div", {class:"adm-acoes"}, [
            el("a", {class:"btn btn-sm btn-preto", href:base + mesPassado, text:"Relatório do mês passado"}),
            el("a", {class:"btn btn-sm btn-contorno", href:base + esteMes, text:"Este mês"}),
            el("a", {class:"btn btn-sm btn-contorno", href:base, text:"Outro período"}),
            p.exemplo ? null : botao("Editar", "btn-contorno", function(){ editarMarca(p); })
          ])
        ]);
      })));
    });
  }

  function editarMarca(p){
    var novo = !p; p = p || {ativo:true};
    painel.innerHTML = "";
    painel.appendChild(botao("← Voltar para a lista", "btn-contorno", function(){ patrocinadores(); }));
    painel.appendChild(el("h2", {class:"adm-sub", text: novo ? "Nova marca" : p.nome}));
    var nome = inp({value:p.nome || "", placeholder:"Ex.: Vedacit"}), slug = inp({value:p.slug || "", placeholder:"vedacit"});
    var site = inp({value:p.site || "", placeholder:"https://www.marca.com.br"}), logo = inp({value:p.logo_url || "", placeholder:"https://…"});
    var ativo = chk("Marca ativa (aparece nas trilhas que ela apresenta)", p.ativo !== false);
    nome.addEventListener("input", function(){ if(novo) slug.value = slugify(nome.value); });
    var arq = el("input", {type:"file", accept:"image/png,image/jpeg,image/svg+xml,image/webp"});
    var prev = el("img", {alt:"", src:p.logo_url || "", style:"max-width:160px;max-height:70px;margin-top:8px;" + (p.logo_url ? "" : "display:none")});
    arq.addEventListener("change", function(){
      var a = arq.files[0]; if(!a) return;
      if(!slug.value){ avisar(painel, "Preencha o nome antes de enviar o logo.", "erro"); return; }
      var caminho = "marcas/" + slug.value + "/" + Date.now() + "-" + nomeSeguro(a.name);
      enviarArquivo("capas", caminho, a).then(function(){ logo.value = URL_SB + "/storage/v1/object/public/capas/" + caminho; prev.src = logo.value; prev.style.display = ""; avisar(painel, "Logo enviado. Clique em Salvar.", "ok"); })
        .catch(function(e){ avisar(painel, msgErro(e), "erro"); });
    });
    painel.appendChild(el("div", {class:"adm-form"}, [
      campo("Nome da marca", nome), campo("Endereço (slug)", slug, "Letras minúsculas, números e hífen."),
      campo("Site", site), campo("Logo (link)", logo, "Ou envie o arquivo abaixo (PNG ou SVG, fundo transparente)."),
      campo("Enviar logo", el("div", {}, [arq, prev])), el("div", {class:"campo"}, [ativo.el])
    ]));
    painel.appendChild(el("div", {style:"margin-top:18px"}, [botao("Salvar", "btn-preto", function(){
      CE.rpc("admin_salvar_patrocinador", {p:{id:p.id || null, nome:nome.value, slug:slug.value, site:site.value, logo_url:logo.value, ativo:ativo.input.checked}})
        .then(function(){ patrocinadores().then(function(){ avisar(painel, "Marca salva.", "ok"); }); })
        .catch(function(e){ avisar(painel, msgErro(e), "erro"); });
    })]));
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
      var email2 = inp({type:"email", placeholder:"email@exemplo.com"}), papel = sel([["marketing","Marketing (sem vendas, alunos e preços)"],["admin","Fundador (acesso total)"],["patrocinador","Marca parceira (painel da marca)"],["aluno","Aluno (tirar acessos especiais)"]]);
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
        el("p", {text:"Dê acesso a esta área para alguém da equipe, ou ligue a pessoa de uma marca ao painel da trilha dela. A pessoa precisa ter entrado uma vez em /entrar/ com o e-mail dela."}),
        el("div", {class:"adm-form", style:"margin-top:14px"}, [campo("E-mail", email2), campo("Papel", papel), campo("Marca (se for parceira)", marca)]), b2]));
      var quem = el("div", {style:"margin-top:18px"}, [el("p", {class:"carregando", text:"Carregando acessos…"})]);
      painel.appendChild(quem);
      var NOMES = {admin:"Fundador", marketing:"Marketing", patrocinador:"Marca parceira"};
      function listar(){
        return CE.rpc("admin_equipe").then(function(ls){
          quem.innerHTML = "";
          quem.appendChild(el("h3", {style:"margin-bottom:10px", text:"Quem tem acesso especial hoje"}));
          quem.appendChild(tabela(["E-mail", "Nome", "Papel", "Marca", ""], ls.map(function(x){
            return [x.email, x.nome, NOMES[x.papel] || x.papel, x.marca, x.voce ? "você" : botao("Tirar acesso", "btn-contorno", function(){
              if(!confirm("Tirar o acesso especial de " + x.email + "? A conta volta a ser de aluno.")) return;
              CE.rpc("admin_definir_papel", {p_email:x.email, p_papel:"aluno", p_patrocinador:null}).then(function(){ avisar(painel, "Acesso retirado de " + x.email + ".", "ok"); listar(); })
                .catch(function(e){ avisar(painel, msgErro(e), "erro"); });
            })];
          })));
        });
      }
      b2.addEventListener("click", function(){ setTimeout(listar, 1200); });
      return listar();
    });
  }

  /* ---------- proteção e indicação ---------- */
  function escola(){
    return Promise.all([CE.rpc("admin_config"), CE.rpc("admin_produtos")]).then(function(r){
      var cfg = r[0], d = r[1]; dados = d; painel.innerHTML = "";
      var pr = cfg.protecao || {}, ind = cfg.indicacao || {};
      // Proteção
      var lim = inp({type:"number", min:"1", max:"10", value:pr.limite_aparelhos || 2});
      var marca = sel([["protegidos","Só nos vídeos protegidos (Bunny)"],["todos","Em todos os vídeos"],["nenhum","Não mostrar"]], pr.marca_dagua || "protegidos");
      var b1 = botao("Salvar proteção", "btn-preto", function(){
        CE.rpc("admin_salvar_config", {p_chave:"protecao", p_valor:{limite_aparelhos:parseInt(lim.value, 10) || 2, marca_dagua:marca.value}})
          .then(function(){ avisar(painel, "Proteção salva.", "ok"); }).catch(function(e){ avisar(painel, msgErro(e), "erro"); });
      });
      painel.appendChild(el("div", {class:"form-box"}, [el("h3", {text:"Vídeo protegido"}),
        el("p", {text:"Para cursos pagos: o vídeo fica no Bunny Stream, o link expira em 5 minutos, o e-mail do aluno aparece por cima e cada conta abre em poucos aparelhos. Os vídeos do YouTube seguem como estão."}),
        el("p", {class:"pequeno", style:"margin-top:8px"}, [el("b", {text:"Assinatura do Bunny: "}), cfg.bunny_assinatura ? "ligada." : "ainda não ligada. No Bunny, em Stream > sua biblioteca > Security, ative Embed view token authentication e copie a chave. No Supabase, em Project Settings > Vault, crie um segredo com o nome bunny_token_key e cole a chave."]),
        el("div", {class:"adm-form", style:"margin-top:14px"}, [campo("Aparelhos por conta", lim, "Recomendado: 2."), campo("Marca d'água com o e-mail do aluno", marca)]), b1]));
      // Aparelhos de um aluno
      var em = inp({type:"email", placeholder:"email@exemplo.com"}), saida = el("div", {});
      var ver = botao("Ver aparelhos", "btn-contorno", function(){
        CE.rpc("admin_aparelhos", {p_email:em.value}).then(function(x){
          if(!x.ok) throw Object.assign(new Error(x.erro), {codigo:x.erro});
          saida.innerHTML = "";
          saida.appendChild(x.aparelhos.length ? tabela(["Aparelho","Primeiro uso","Último uso"], x.aparelhos.map(function(a){ return [a.descricao || "–", dataCurta(a.criado_em), dataCurta(a.ultimo_uso)]; })) : el("p", {class:"suave", text:"Nenhum aparelho registrado."}));
        }).catch(function(e){ avisar(painel, msgErro(e), "erro"); });
      });
      var liberar = botao("Liberar todos os aparelhos", "btn-preto", function(){
        if(!confirm("Liberar os aparelhos de " + em.value + "? No próximo acesso, os aparelhos usados entram de novo na conta.")) return;
        CE.rpc("admin_liberar_aparelhos", {p_email:em.value}).then(function(x){
          if(!x.ok) throw Object.assign(new Error(x.erro), {codigo:x.erro}); saida.innerHTML = ""; avisar(painel, x.removidos + " aparelho(s) liberado(s).", "ok");
        }).catch(function(e){ avisar(painel, msgErro(e), "erro"); });
      });
      painel.appendChild(el("div", {class:"form-box", style:"margin-top:18px"}, [el("h3", {text:"Aparelhos de um aluno"}),
        el("p", {text:"Quando o aluno trocar de celular e pedir no WhatsApp, libere aqui."}),
        el("div", {class:"adm-form", style:"margin-top:14px"}, [campo("E-mail do aluno", em, null, "inteiro")]), el("div", {class:"adm-acoes"}, [ver, liberar]), saida]));
      // Indicação
      var ativo = chk("Indique e ganhe ligado", ind.ativo !== false);
      var meta = inp({type:"number", min:"1", max:"50", value:ind.meta || 3}), aulas = inp({type:"number", min:"1", max:"20", value:ind.aulas_para_valer || 1});
      var premio = sel([["", "Sem prêmio automático (só o texto)"]].concat(d.produtos.filter(function(x){ return !/^teste-/.test(x.slug); }).map(function(x){ return [x.id, x.titulo + (x.publicado ? "" : " (não publicado)")]; })), ind.premio_produto_id || "");
      var texto = el("textarea", {rows:"2"}); texto.value = ind.premio_texto || "";
      var b2 = botao("Salvar indicação", "btn-preto", function(){
        CE.rpc("admin_salvar_config", {p_chave:"indicacao", p_valor:{ativo:ativo.input.checked, meta:parseInt(meta.value, 10) || 3, aulas_para_valer:parseInt(aulas.value, 10) || 1, premio_produto_id:premio.value, premio_texto:texto.value}})
          .then(function(){ avisar(painel, "Indicação salva.", "ok"); }).catch(function(e){ avisar(painel, msgErro(e), "erro"); });
      });
      painel.appendChild(el("div", {class:"form-box", style:"margin-top:18px"}, [el("h3", {text:"Indique e ganhe"}),
        el("p", {text:"Cada aluno tem um link próprio. A indicação vale quando o colega conclui as aulas abaixo; ao bater a meta, o prêmio é liberado sozinho na conta de quem indicou."}),
        el("div", {class:"adm-form", style:"margin-top:14px"}, [el("div", {class:"campo inteiro"}, [ativo.el]), campo("Meta (colegas)", meta), campo("Aulas para a indicação valer", aulas),
          campo("Prêmio", premio, "Ex.: o Kit de gestão. Pode ser um produto ainda não publicado.", "inteiro"), campo("Texto que o aluno vê", texto, null, "inteiro")]), b2]));
    });
  }

  /* ---------- início ---------- */
  CE.sessao().then(function(s){
    if(!s){ CE.irParaLogin(location.pathname); return; }
    return CE.rpc("meu_papel_equipe").then(function(papel){
      PAPEL = papel;
      if(!papel){
        raiz.innerHTML = "";
        raiz.appendChild(el("h1", {class:"t-disp", id:"t-admin", style:"font-size:2rem", text:"Área restrita"}));
        raiz.appendChild(el("p", {class:"lead", text:"Esta área é só da equipe ConstruExpert. Você entrou como " + (s.user && s.user.email) + "."}));
        return;
      }
      var h = location.hash.replace("#", ""); if(ABAS.some(function(a){ return a[0] === h; }) && (fundador() || ABAS_MARKETING.indexOf(h) >= 0)) abaAtual = h;
      montar();
    });
  }).catch(function(e){
    if(e && e.codigo === "login_necessario") return CE.irParaLogin(location.pathname);
    raiz.innerHTML = ""; CE.aviso(raiz, "Não foi possível abrir a área do fundador agora.", "erro"); console.warn(e);
  });
})();
