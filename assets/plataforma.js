/* ConstruExpert · cliente da escola (sem bibliotecas): login por link mágico, chamadas ao banco (RPC),
   arquivos privados por URL assinada e checkout. Usa assets/config.js (SUPABASE_URL e SUPABASE_ANON_KEY).
   Tudo o que o site lê e grava passa por funções do banco que conferem as regras (RLS). */
(function(){
  "use strict";
  var C = window.CE_CONFIG || {};
  var URL_SB = (C.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  var CHAVE = (C.SUPABASE_ANON_KEY || "").trim();
  var FUNCOES = (C.FUNCOES_URL || (URL_SB ? URL_SB + "/functions/v1" : "")).replace(/\/+$/, "");
  var K_SESSAO = "ce-sessao", K_REF = "ce-ref", K_APARELHO = "ce-aparelho";
  var raiz = (document.currentScript && document.currentScript.getAttribute("data-raiz")) || "../";

  function configurado(){ return !!(URL_SB && CHAVE); }
  function cab(token){
    var h = {"apikey": CHAVE, "Content-Type": "application/json"};
    var t = token || (/^eyJ/.test(CHAVE) ? CHAVE : null);
    if(t) h["Authorization"] = "Bearer " + t;
    return h;
  }

  /* ---------- Sessão ---------- */
  function lerSessao(){ try{ return JSON.parse(localStorage.getItem(K_SESSAO) || "null"); }catch(e){ return null; } }
  function gravarSessao(s){ try{ if(s) localStorage.setItem(K_SESSAO, JSON.stringify(s)); else localStorage.removeItem(K_SESSAO); }catch(e){} }
  function agora(){ return Math.floor(Date.now() / 1000); }

  function renovar(s){
    return fetch(URL_SB + "/auth/v1/token?grant_type=refresh_token", {method:"POST", headers:cab(), body:JSON.stringify({refresh_token:s.refresh_token})})
      .then(function(r){ if(!r.ok) throw new Error("sessao_expirada"); return r.json(); })
      .then(function(d){
        var n = {access_token:d.access_token, refresh_token:d.refresh_token, expires_at:d.expires_at || (agora() + (d.expires_in || 3600)), user:d.user ? {id:d.user.id, email:d.user.email} : s.user};
        gravarSessao(n); return n;
      })
      .catch(function(e){ gravarSessao(null); throw e; });
  }
  /* Sessão válida (renova se faltar menos de 1 min) ou null. */
  function sessao(){
    var s = lerSessao();
    if(!s || !s.access_token) return Promise.resolve(null);
    if(s.expires_at && s.expires_at - agora() < 60 && s.refresh_token) return renovar(s).catch(function(){ return null; });
    return Promise.resolve(s);
  }

  /* ---------- Convite (indique e ganhe) ----------
     ?ref=CODIGO em qualquer página fica guardado por 60 dias e vai junto no pedido do link mágico,
     então vale mesmo se a pessoa abrir o e-mail em outro aparelho. */
  function guardarConvite(){
    try{
      var r = (new URLSearchParams(location.search).get("ref") || "").trim().toUpperCase();
      if(/^[A-Z0-9]{6}$/.test(r)) localStorage.setItem(K_REF, JSON.stringify({c:r, t:Date.now()}));
    }catch(e){}
  }
  function convite(){
    try{ var v = JSON.parse(localStorage.getItem(K_REF) || "null");
      if(v && v.c && Date.now() - v.t < 60 * 864e5) return v.c; }catch(e){}
    return null;
  }
  guardarConvite();

  /* ---------- Aparelho (limite de aparelhos dos vídeos protegidos) ---------- */
  function aparelho(){
    try{
      var a = localStorage.getItem(K_APARELHO);
      if(!a || !/^[A-Za-z0-9-]{8,64}$/.test(a)){
        a = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : ("ap-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12));
        localStorage.setItem(K_APARELHO, a);
      }
      return a;
    }catch(e){ return null; }
  }
  function descricaoAparelho(){
    var u = navigator.userAgent || "";
    var nav = /Edg\//.test(u) ? "Edge" : /SamsungBrowser/.test(u) ? "Samsung Internet" : /Firefox\//.test(u) ? "Firefox" : /Chrome\//.test(u) ? "Chrome" : /Safari\//.test(u) ? "Safari" : "Navegador";
    var so = /Android/.test(u) ? "Android" : /iPhone|iPad|iPod/.test(u) ? "iPhone ou iPad" : /Windows/.test(u) ? "Windows" : /Mac OS X/.test(u) ? "Mac" : /Linux/.test(u) ? "Linux" : "outro sistema";
    return nav + " no " + so;
  }

  /* ---------- Login por link mágico ---------- */
  function urlVolta(volta){
    var base = new URL(raiz + "entrar/", location.href);
    if(volta) base.searchParams.set("volta", volta);
    return base.href;
  }
  function enviarLink(email, volta){
    var o = (typeof window.ceOrigem === "function" ? window.ceOrigem() : {}) || {};
    var dados = {origem: "escola", utm_source: o.utm_source || null, utm_medium: o.utm_medium || null, utm_campaign: o.utm_campaign || null, referrer: o.referrer || null};
    var ref = convite(); if(ref) dados.ref = ref;
    return fetch(URL_SB + "/auth/v1/otp?redirect_to=" + encodeURIComponent(urlVolta(volta)), {
      method:"POST", headers:cab(), body:JSON.stringify({email:email, create_user:true, data:dados})
    }).then(function(r){
      if(r.ok) return true;
      return r.json().catch(function(){ return {}; }).then(function(j){
        var e = new Error(j.msg || j.message || j.error_description || ("HTTP " + r.status)); e.status = r.status; throw e;
      });
    });
  }
  /* Volta do e-mail: o Supabase manda os tokens no fragmento (#access_token=...). */
  function processarRetorno(){
    var h = location.hash.replace(/^#/, "");
    if(!h) return Promise.resolve(null);
    var p = new URLSearchParams(h);
    if(p.get("error") || p.get("error_description")){
      history.replaceState(null, "", location.pathname + location.search);
      return Promise.resolve({erro: p.get("error_description") || p.get("error")});
    }
    var at = p.get("access_token");
    if(!at) return Promise.resolve(null);
    history.replaceState(null, "", location.pathname + location.search);
    var s = {access_token:at, refresh_token:p.get("refresh_token"), expires_at: Number(p.get("expires_at")) || (agora() + Number(p.get("expires_in") || 3600)), user:null};
    return fetch(URL_SB + "/auth/v1/user", {headers:cab(at)}).then(function(r){ if(!r.ok) throw new Error("link_invalido"); return r.json(); })
      .then(function(u){ s.user = {id:u.id, email:u.email}; gravarSessao(s); track("login", {}); return {ok:true, sessao:s}; })
      .catch(function(e){ return {erro: e.message}; });
  }
  function sair(){
    var s = lerSessao(); gravarSessao(null);
    if(s && configurado()) fetch(URL_SB + "/auth/v1/logout", {method:"POST", headers:cab(s.access_token)}).catch(function(){});
  }
  function irParaLogin(volta){
    location.href = raiz + "entrar/?volta=" + encodeURIComponent(volta || (location.pathname + location.search));
  }

  /* ---------- Banco (RPC) ---------- */
  function rpc(fn, args, tentou){
    if(!configurado()) return Promise.reject(Object.assign(new Error("nao_configurado"), {codigo:"nao_configurado"}));
    return sessao().then(function(s){
      return fetch(URL_SB + "/rest/v1/rpc/" + fn, {method:"POST", headers:cab(s && s.access_token), body:JSON.stringify(args || {})})
        .then(function(r){
          return r.text().then(function(t){
            var d = null; try{ d = t ? JSON.parse(t) : null; }catch(e){ d = t; }
            if(r.ok) return d;
            if(r.status === 401 && s && !tentou){   // token vencido: renova uma vez
              return renovar(s).then(function(){ return rpc(fn, args, true); }, function(){ var e1 = new Error("login_necessario"); e1.codigo = "login_necessario"; throw e1; });
            }
            var e = new Error((d && d.message) || ("HTTP " + r.status)); e.codigo = (d && d.message) || String(r.status); e.status = r.status; throw e;
          });
        });
    });
  }

  /* ---------- Arquivo privado (URL assinada de 60 s) ---------- */
  function assinarArquivo(caminho, nome, segundos){
    return sessao().then(function(s){
      if(!s) throw Object.assign(new Error("login_necessario"), {codigo:"login_necessario"});
      var url = URL_SB + "/storage/v1/object/sign/conteudo/" + caminho.split("/").map(encodeURIComponent).join("/");
      return fetch(url, {method:"POST", headers:cab(s.access_token), body:JSON.stringify({expiresIn: segundos || 60})})
        .then(function(r){ if(!r.ok) throw Object.assign(new Error("arquivo_indisponivel"), {codigo:"arquivo_indisponivel"}); return r.json(); })
        .then(function(d){
          var u = URL_SB + "/storage/v1" + (d.signedURL || d.signedUrl);
          if(nome) u += (u.indexOf("?") < 0 ? "?" : "&") + "download=" + encodeURIComponent(nome);
          return u;
        });
    });
  }

  /* ---------- Checkout (função do servidor) ---------- */
  function checkout(dados){
    return sessao().then(function(s){
      if(!s) throw Object.assign(new Error("login_necessario"), {codigo:"login_necessario"});
      return fetch(FUNCOES + "/checkout", {method:"POST", headers:cab(s.access_token), body:JSON.stringify(dados)})
        .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){
          if(!r.ok) throw Object.assign(new Error(j.erro || ("HTTP " + r.status)), {codigo: j.erro || String(r.status)});
          return j;
        }); });
    });
  }

  /* ---------- Utilidades de tela ---------- */
  function track(ev, d){ if(typeof window.track === "function") window.track(ev, d); }
  function el(tag, attrs, filhos){
    var e = document.createElement(tag);
    if(attrs) for(var k in attrs){ if(!Object.prototype.hasOwnProperty.call(attrs,k) || attrs[k] == null || attrs[k] === false) continue;
      if(k === "class") e.className = attrs[k]; else if(k === "text") e.textContent = attrs[k]; else if(k.slice(0,2) === "on") e.addEventListener(k.slice(2), attrs[k]); else e.setAttribute(k, attrs[k] === true ? "" : attrs[k]); }
    (filhos || []).forEach(function(f){ if(f == null || f === false) return; e.appendChild(typeof f === "string" ? document.createTextNode(f) : f); });
    return e;
  }
  function reais(c){ return (c / 100).toLocaleString("pt-BR", {style:"currency", currency:"BRL", minimumFractionDigits: c % 100 ? 2 : 0}); }
  function reais2(c){ return (c / 100).toLocaleString("pt-BR", {style:"currency", currency:"BRL"}); }
  function preco(p){
    if(p.gratuito) return {principal: "Grátis", detalhe: p.patrocinador ? "apresentado por " + p.patrocinador.nome : "acesso na hora"};
    var d = "à vista no Pix";
    if(p.parcelas_max > 1) d += " · ou até " + p.parcelas_max + "x de " + reais2(Math.ceil(p.preco_centavos / p.parcelas_max)) + " no cartão";
    return {principal: reais(p.preco_centavos), detalhe: d};
  }
  var TIPOS = {ebook:"E-book", relatorio:"Relatório", minicurso:"Minicurso", curso:"Curso", trilha:"Trilha", kit:"Kit"};
  var PERFIS = {"pedreiro-pintor":"Pedreiro e pintor", "eletricista-encanador":"Eletricista e encanador", "mestre-obras":"Mestre de obras", "engenheiro-arquiteto":"Engenheiro e arquiteto", "loja-industria":"Loja e indústria", "outro":"Outro", "outros":"Outros (grupos pequenos)", "nao_informado":"Não informado"};
  function data(iso){ try{ return new Date(iso).toLocaleDateString("pt-BR", {day:"2-digit", month:"long", year:"numeric"}); }catch(e){ return iso; } }
  /* Texto de aula: parágrafos, "## título" e "- item". Sempre como texto (nunca HTML).
     Endereços https:// viram link clicável (abre em outra aba); o resto continua texto puro. */
  function comLinks(s){
    return s.split(/(https:\/\/[^\s<>"]+)/).map(function(p, i){
      if(i % 2 === 0) return p;
      var fim = (p.match(/[.,;:!?)]+$/) || [""])[0], url = fim ? p.slice(0, -fim.length) : p;
      return [el("a", {class:"link", href:url, target:"_blank", rel:"noopener", text:url}), fim];
    }).reduce(function(a, b){ return a.concat(b); }, []).filter(function(x){ return x !== ""; });
  }
  function textoAula(t){
    var frag = document.createDocumentFragment(), lista = null;
    (t || "").split(/\n/).forEach(function(l){
      l = l.trim();
      if(!l){ lista = null; return; }
      if(/^##\s+/.test(l)){ lista = null; frag.appendChild(el("h3", {text: l.replace(/^##\s+/, "")})); return; }
      if(/^-\s+/.test(l)){ if(!lista){ lista = el("ul"); frag.appendChild(lista); } lista.appendChild(el("li", {}, comLinks(l.replace(/^-\s+/, "")))); return; }
      lista = null; frag.appendChild(el("p", {}, comLinks(l)));
    });
    return frag;
  }
  /* Players permitidos (Panda Video e Bunny Stream). */
  function videoPermitido(u){
    try{ var h = new URL(u).hostname; var ok = (C.VIDEO_HOSTS || ["youtube-nocookie.com", "pandavideo.com.br", "tv.pandavideo.com.br", "iframe.mediadelivery.net", "player.mediadelivery.net"]);
      return new URL(u).protocol === "https:" && ok.some(function(d){ return h === d || h.slice(-(d.length + 1)) === "." + d; }); }catch(e){ return false; }
  }
  function aviso(alvo, texto, tipo){
    alvo.innerHTML = "";
    alvo.appendChild(el("div", {class: "aviso-box " + (tipo || ""), role: "status"}, [texto]));
  }
  function avisoNaoConfigurado(alvo){
    alvo.innerHTML = "";
    alvo.appendChild(el("div", {class:"aviso-box"}, [
      el("b", {text:"A escola está em configuração."}), " As chaves do Supabase ainda não foram coladas em assets/config.js. ",
      "Enquanto isso, fale com a gente no ", el("a", {class:"link", href:"https://wa.me/5551999713119", target:"_blank", rel:"noopener", text:"WhatsApp"}), "."
    ]));
  }

  /* Cabeçalho: "Entrar" vira "Minha área" quando há sessão. */
  function marcarCabecalho(){
    var s = lerSessao();
    document.querySelectorAll("[data-entrar]").forEach(function(a){
      if(s && s.access_token){ a.textContent = "Minha área"; a.setAttribute("href", raiz + "aluno/"); }
    });
  }
  document.addEventListener("DOMContentLoaded", marcarCabecalho);

  window.CE = {
    configurado: configurado, sessao: sessao, enviarLink: enviarLink, processarRetorno: processarRetorno, sair: sair,
    irParaLogin: irParaLogin, rpc: rpc, assinarArquivo: assinarArquivo, checkout: checkout,
    el: el, reais: reais, reais2: reais2, preco: preco, TIPOS: TIPOS, PERFIS: PERFIS, data: data, textoAula: textoAula,
    videoPermitido: videoPermitido, aviso: aviso, avisoNaoConfigurado: avisoNaoConfigurado, raiz: raiz, track: track,
    convite: convite, aparelho: aparelho, descricaoAparelho: descricaoAparelho
  };
})();
