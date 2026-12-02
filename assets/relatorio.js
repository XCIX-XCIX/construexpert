/* ConstruExpert · página do Relatório de Mercado.
   Formulário curto (na página e em janela) → grava o lead no Supabase (se configurado) → libera o PDF na hora.
   Regra de ouro: o download NUNCA depende do Supabase. Sem chaves, com erro de rede ou e-mail repetido,
   o PDF é liberado do mesmo jeito e o problema só aparece no console.
   Depende de assets/config.js (window.CE_CONFIG) e assets/comercial.js (track, ceOrigem). */
(function(){
  "use strict";
  var C = window.CE_CONFIG || {};
  var LINKS = C.LINKS || {};
  var EDICAO_PAGINA = document.body.getAttribute("data-edicao") || "";
  var CHAVE_LEAD = "ce-lead";
  var edicoes = [];          // lido de edicoes.json
  var modal = document.getElementById("modal");
  var boxModal = document.getElementById("form-modal");
  var boxInline = document.getElementById("form-inline");
  var tplForm = document.getElementById("tpl-form");
  var tplObrigado = document.getElementById("tpl-obrigado");

  function track(ev, d){ if(typeof window.track === "function") window.track(ev, d); }
  function log(){ try{ console.info.apply(console, ["[ConstruExpert]"].concat([].slice.call(arguments))); }catch(e){} }
  function aviso(){ try{ console.warn.apply(console, ["[ConstruExpert]"].concat([].slice.call(arguments))); }catch(e){} }

  /* ---------- Lead lembrado no navegador ---------- */
  function lerLead(){ try{ return JSON.parse(localStorage.getItem(CHAVE_LEAD) || "null"); }catch(e){ return null; } }
  function gravarLead(l){ try{ localStorage.setItem(CHAVE_LEAD, JSON.stringify(l)); }catch(e){} }
  function esquecerLead(){ try{ localStorage.removeItem(CHAVE_LEAD); }catch(e){} }

  /* ---------- Edições e PDFs ---------- */
  function dadosEdicao(ed){ for(var i=0;i<edicoes.length;i++){ if(edicoes[i].edicao === ed) return edicoes[i]; } return null; }
  function urlPdf(ed){
    var p = (C.PDFS || {})[ed];
    if(!p){ var e = dadosEdicao(ed); p = e && e.pdf; }
    if(!p) return null;
    try{ return new URL(p, location.href).href; }catch(e){ return p; }
  }
  function nomeArquivo(ed){ return "ConstruExpert-Relatorio-de-Mercado-" + ed + ".pdf"; }
  function mesmaOrigem(u){ try{ return new URL(u, location.href).origin === location.origin; }catch(e){ return false; } }

  /* Dispara o download. Precisa rodar dentro do clique/envio (gesto do usuário) para não ser bloqueado. */
  function baixar(ed, origem){
    var u = urlPdf(ed);
    if(!u){ aviso("PDF da edição", ed, "não configurado em assets/config.js nem em relatorio/edicoes.json"); return false; }
    var a = document.createElement("a");
    a.href = u;
    if(mesmaOrigem(u)) a.setAttribute("download", nomeArquivo(ed));
    else { a.target = "_blank"; a.rel = "noopener"; }   // Supabase Storage ou outro domínio: abre em nova aba
    a.style.display = "none";
    document.body.appendChild(a); a.click(); a.remove();
    track("pdf_baixado", {edicao: ed, origem: origem || ""});
    return true;
  }

  /* ---------- Supabase (REST, sem biblioteca) ---------- */
  function enviarLead(dados){
    var url = (C.SUPABASE_URL || "").trim().replace(/\/+$/, "");
    var chave = (C.SUPABASE_ANON_KEY || "").trim();
    if(!url || !chave){
      log("Supabase não configurado (assets/config.js): o lead não foi gravado, o download foi liberado.", dados);
      return Promise.resolve({ok:false, motivo:"sem-config"});
    }
    var cab = {"apikey": chave, "Content-Type": "application/json", "Prefer": "return=minimal"};
    if(/^eyJ/.test(chave)) cab["Authorization"] = "Bearer " + chave;   // chave anon no formato JWT (formato antigo)
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function(){ ctrl.abort(); }, 8000) : null;
    var opts = {method:"POST", headers:cab, body:JSON.stringify(dados), keepalive:true, mode:"cors", credentials:"omit"};
    if(ctrl) opts.signal = ctrl.signal;
    return fetch(url + "/rest/v1/" + (C.TABELA_LEADS || "leads"), opts).then(function(r){
      if(timer) clearTimeout(timer);
      if(r.ok){ log("lead gravado", dados.edicao, dados.origem); return {ok:true}; }
      return r.text().then(function(t){
        if(r.status === 409) log("e-mail já cadastrado nesta edição; download liberado normalmente.");
        else aviso("falha ao gravar o lead (" + r.status + "); download liberado normalmente.", t);
        return {ok:false, status:r.status};
      });
    }).catch(function(e){
      if(timer) clearTimeout(timer);
      aviso("erro de rede ao gravar o lead; download liberado normalmente.", e && e.message);
      return {ok:false, motivo:"rede"};
    });
  }

  function montarDados(lead, ed, origem){
    var o = (typeof window.ceOrigem === "function" ? window.ceOrigem() : {}) || {};
    return {
      nome: lead.nome || null,
      email: lead.email,
      whatsapp: lead.whatsapp || null,
      perfil: lead.perfil || null,
      uf: lead.uf || null,
      edicao: ed,
      origem: origem || null,
      utm_source: o.utm_source || null,
      utm_medium: o.utm_medium || null,
      utm_campaign: o.utm_campaign || null,
      referrer: o.referrer || null,
      consentimento: !!lead.consentimento
    };
  }

  /* ---------- Compartilhar ---------- */
  function linkPagina(canal){
    var base = location.origin + location.pathname;
    return base + "?utm_source=" + encodeURIComponent(canal) + "&utm_medium=compartilhar&utm_campaign=relatorio-" + EDICAO_PAGINA;
  }
  function copiar(texto, botao){
    function ok(){ var t = botao.textContent; botao.textContent = "Link copiado"; setTimeout(function(){ botao.textContent = t; }, 2000); }
    if(navigator.clipboard && window.isSecureContext){
      navigator.clipboard.writeText(texto).then(ok, function(){ manual(); });
    } else manual();
    function manual(){
      var ta = document.createElement("textarea"); ta.value = texto; ta.setAttribute("readonly",""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try{ document.execCommand("copy"); ok(); }catch(e){ window.prompt("Copie o link:", texto); }
      ta.remove();
    }
  }

  /* ---------- Telas ---------- */
  var seq = 0;
  function clonarForm(box, origem, ed){
    seq++;
    var frag = tplForm.content.cloneNode(true);
    var pref = "f" + seq + "-";
    frag.querySelectorAll("[id]").forEach(function(el){ el.id = pref + el.id; });
    frag.querySelectorAll("label[for]").forEach(function(el){ el.htmlFor = pref + el.htmlFor; });
    box.innerHTML = "";
    box.appendChild(frag);
    var titulo = box.querySelector("[data-titulo]");
    if(box === boxModal && titulo) titulo.id = "modal-titulo";
    var e = dadosEdicao(ed);
    if(titulo && e && ed !== EDICAO_PAGINA) titulo.textContent = "Baixar a edição de " + (e.mes || ed);
    var form = box.querySelector("form");
    form.addEventListener("submit", function(ev){ ev.preventDefault(); enviar(form, box, origem, ed); });
    return form;
  }

  function mostrarObrigado(box, ed, origem, voltou){
    var lead = lerLead() || {};
    var frag = tplObrigado.content.cloneNode(true);
    box.innerHTML = "";
    box.appendChild(frag);
    var titulo = box.querySelector("[data-titulo]");
    var texto = box.querySelector("[data-texto]");
    var primeiro = (lead.nome || "").split(/\s+/)[0];
    if(box === boxModal) titulo.id = "modal-titulo";
    if(voltou){
      titulo.textContent = "Que bom te ver de novo" + (primeiro ? ", " + primeiro : "") + ".";
      texto.textContent = "Seu cadastro já está feito. O relatório está liberado.";
    } else if(primeiro){
      titulo.textContent = "Pronto, " + primeiro + "! Seu download começou.";
    }
    var b = box.querySelector("[data-baixar]");
    var u = urlPdf(ed);
    if(u){
      b.href = u;
      if(mesmaOrigem(u)) b.setAttribute("download", nomeArquivo(ed)); else { b.target = "_blank"; b.rel = "noopener"; }
      b.textContent = voltou ? "Baixar o PDF" : "Baixar o PDF de novo";
      b.addEventListener("click", function(){ track("pdf_baixado", {edicao: ed, origem: (origem || "") + "-botao"}); });
    } else { b.hidden = true; }

    var titWa = "Relatório de Mercado ConstruExpert: os números da construção do mês, grátis em PDF. ";
    box.querySelector('[data-share="whatsapp"]').href = "https://wa.me/?text=" + encodeURIComponent(titWa + linkPagina("whatsapp"));
    box.querySelector('[data-share="linkedin"]').href = "https://www.linkedin.com/sharing/share-offsite/?url=" + encodeURIComponent(linkPagina("linkedin"));
    box.querySelectorAll("[data-share]").forEach(function(el){
      el.addEventListener("click", function(){
        var canal = el.getAttribute("data-share");
        if(canal === "copiar") copiar(linkPagina("link"), el);
        track("compartilhar", {canal: canal, edicao: ed});
      });
    });
    var news = (LINKS.newsletter || "https://construexpert.substack.com/subscribe");
    box.querySelector('[data-convite="newsletter"]').href = news + (news.indexOf("?") < 0 ? "?" : "&") + "utm_source=site&utm_medium=relatorio&utm_campaign=obrigado-" + ed;
    box.querySelector('[data-convite="grupo"]').href = LINKS.grupo_whatsapp || "https://chat.whatsapp.com/HiWnnU9bLOwJQwbIWMs6zj";
    box.querySelectorAll("[data-convite]").forEach(function(el){
      el.addEventListener("click", function(){ track("convite", {destino: el.getAttribute("data-convite")}); });
    });
    var trocar = box.querySelector("[data-trocar]");
    if(voltou && trocar){
      trocar.hidden = false;
      trocar.addEventListener("click", function(){
        esquecerLead();
        var f = clonarForm(box, origem, ed);
        var c = f.querySelector("input"); if(c) c.focus();
      });
    }
    if(box === boxModal || !voltou){ try{ titulo.focus({preventScroll: box !== boxModal}); }catch(e){ titulo.focus(); } }
  }

  /* ---------- Envio ---------- */
  function limpar(v, max){ return (v || "").replace(/\s+/g, " ").trim().slice(0, max); }
  function enviar(form, box, origem, ed){
    var erro = form.querySelector("[data-erro]");
    erro.classList.remove("on"); erro.textContent = "";
    var f = form.elements;
    if(f.site && f.site.value){ log("envio ignorado (campo isca preenchido)"); baixar(ed, origem); mostrarObrigado(box, ed, origem, false); return; }
    var lead = {
      nome: limpar(f.nome.value, 120),
      email: limpar(f.email.value, 160).toLowerCase(),
      whatsapp: limpar(f.whatsapp.value, 20).replace(/[^\d+()\s-]/g, ""),
      perfil: f.perfil.value,
      uf: f.uf.value,
      consentimento: !!f.consentimento.checked
    };
    f.email.value = lead.email;
    var problemas = [];
    if(!lead.nome){ problemas.push(f.nome); }
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(lead.email)){ problemas.push(f.email); }
    if(!lead.perfil){ problemas.push(f.perfil); }
    [f.nome, f.email, f.perfil].forEach(function(c){ c.setAttribute("aria-invalid", problemas.indexOf(c) >= 0 ? "true" : "false"); });
    if(problemas.length){
      erro.textContent = problemas.length === 1 && problemas[0] === f.email ? "Confira o e-mail." : "Preencha nome, e-mail e o seu perfil para liberar o PDF.";
      erro.classList.add("on");
      problemas[0].focus();
      return;
    }
    // 1) download na hora, dentro do gesto do usuário; 2) gravação em paralelo, sem esperar.
    enviarLead(montarDados(lead, ed, origem));
    lead.edicoes = [ed];
    lead.desde = new Date().toISOString().slice(0, 10);
    gravarLead(lead);
    track("lead_enviado", {edicao: ed, origem: origem, perfil: lead.perfil, uf: lead.uf || "", consentimento: lead.consentimento});
    baixar(ed, origem);
    mostrarObrigado(box, ed, origem, false);
  }

  /* ---------- Abrir formulário ou baixar direto ---------- */
  function abrir(origem, ed){
    var lead = lerLead();
    var temModal = modal && typeof modal.showModal === "function";
    if(lead && lead.email){
      // Já cadastrado: baixa direto e registra a edição se for nova para esse navegador.
      lead.edicoes = lead.edicoes || [];
      if(lead.edicoes.indexOf(ed) < 0){
        enviarLead(montarDados(lead, ed, "retorno-" + origem));
        lead.edicoes.push(ed); gravarLead(lead);
      }
      baixar(ed, origem);
      if(temModal){ mostrarObrigado(boxModal, ed, origem, false); modal.showModal(); }
      return true;
    }
    track("abrir_formulario", {origem: origem, edicao: ed});
    if(!temModal) return false;   // sem <dialog>: segue a âncora até o formulário da página
    var form = clonarForm(boxModal, origem, ed);
    modal.showModal();
    var primeiro = form.querySelector("input"); if(primeiro) primeiro.focus();
    return true;
  }

  document.addEventListener("click", function(ev){
    var a = ev.target.closest ? ev.target.closest("[data-abrir-form]") : null;
    if(!a) return;
    var ed = a.getAttribute("data-edicao") || EDICAO_PAGINA;
    var origem = a.getAttribute("data-origem") || "cta";
    if(abrir(origem, ed)) ev.preventDefault();
  });

  if(modal){
    modal.querySelector(".fechar").addEventListener("click", function(){ modal.close(); });
    modal.addEventListener("click", function(ev){ if(ev.target === modal) modal.close(); });
  }

  /* ---------- Formulário da página ---------- */
  function iniciarInline(){
    if(!boxInline) return;
    var origem = boxInline.getAttribute("data-origem") || "final";
    var lead = lerLead();
    if(lead && lead.email) mostrarObrigado(boxInline, EDICAO_PAGINA, origem, true);
    else clonarForm(boxInline, origem, EDICAO_PAGINA);
  }

  /* ---------- Lista de edições (relatorio/edicoes.json) ---------- */
  function el(tag, cls, txt){ var e = document.createElement(tag); if(cls) e.className = cls; if(txt != null) e.textContent = txt; return e; }
  function renderEdicoes(){
    var lista = document.getElementById("lista-edicoes");
    if(!lista || !edicoes.length) return;
    var ord = edicoes.slice().sort(function(a,b){ return a.edicao < b.edicao ? 1 : -1; });
    lista.innerHTML = "";
    ord.forEach(function(e, i){
      var row = el("div", "edicao");
      if(e.capa){ var img = el("img"); img.src = e.capa; img.alt = ""; img.width = 720; img.height = 1019; img.loading = "lazy"; row.appendChild(img); }
      else row.appendChild(el("div", "ph"));
      var info = el("div");
      var b = el("b", null, e.mes || e.edicao);
      if(i === 0){ b.appendChild(document.createTextNode(" ")); b.appendChild(el("span", "chip", "Mais recente")); }
      info.appendChild(b);
      if(e.titulo) info.appendChild(el("span", null, e.titulo));
      var meta = [];
      if(e.numero) meta.push("Edição nº " + e.numero);
      if(e.dados_ate) meta.push("dados até " + e.dados_ate);
      if(e.paginas) meta.push(e.paginas + " páginas");
      if(meta.length) info.appendChild(el("small", null, meta.join(" · ")));
      row.appendChild(info);
      var btn = el("a", "btn btn-contorno btn-sm", "Baixar");
      btn.href = "#baixar";
      btn.setAttribute("data-abrir-form", "");
      btn.setAttribute("data-origem", "edicoes");
      btn.setAttribute("data-edicao", e.edicao);
      btn.setAttribute("aria-label", "Baixar a edição de " + (e.mes || e.edicao));
      row.appendChild(btn);
      lista.appendChild(row);
    });
    // Saiu edição mais nova do que a desta página: avisa no topo.
    var nova = ord[0];
    var av = document.getElementById("aviso-nova");
    if(av && nova && EDICAO_PAGINA && nova.edicao > EDICAO_PAGINA){
      av.innerHTML = "";
      av.appendChild(el("span", null, "Já saiu a edição de " + (nova.mes || nova.edicao) + "."));
      var bt = el("button", null, "Baixar a mais recente");
      bt.type = "button";
      bt.setAttribute("data-abrir-form", ""); bt.setAttribute("data-origem", "aviso-nova"); bt.setAttribute("data-edicao", nova.edicao);
      av.appendChild(bt);
      av.classList.add("on");
    }
  }

  fetch("edicoes.json", {cache: "no-cache"}).then(function(r){ if(!r.ok) throw new Error(r.status); return r.json(); }).then(function(lista){
    edicoes = Array.isArray(lista) ? lista : (lista && lista.edicoes) || [];
    renderEdicoes();
  }).catch(function(e){ aviso("não foi possível ler edicoes.json; mantida a lista fixa.", e && e.message); });

  iniciarInline();
  track("ver_pagina_relatorio", {edicao: EDICAO_PAGINA});
})();
