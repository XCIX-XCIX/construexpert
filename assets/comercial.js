/* ConstruExpert · comportamento comum das páginas comerciais (início e relatório):
   menu de celular, borda do cabeçalho ao rolar, origem da visita (UTM) e ganchos de evento.
   Nenhum pixel é instalado: os eventos vão para window.dataLayer, prontos para um GTM, GA4 ou Meta Pixel no futuro. */
(function(){
  "use strict";

  /* Ganchos de evento: track("nome", {dados}) empilha em window.dataLayer e mostra no console. */
  window.dataLayer = window.dataLayer || [];
  window.track = window.track || function(evento, dados){
    var item = {event: evento};
    if(dados){ for(var k in dados){ if(Object.prototype.hasOwnProperty.call(dados,k)) item[k] = dados[k]; } }
    try{ window.dataLayer.push(item); }catch(e){}
    if(window.console && console.debug) console.debug("[ConstruExpert] evento", item);
  };

  /* Origem da visita: guarda os parâmetros utm_* e o referrer da primeira página aberta nesta sessão,
     para que quem chega pela home com UTM e depois baixa o relatório leve a origem certa. */
  function lerSessao(k){ try{ return sessionStorage.getItem(k); }catch(e){ return null; } }
  function gravarSessao(k,v){ try{ sessionStorage.setItem(k,v); }catch(e){} }
  var CHAVE = "ce-origem";
  var atual = {utm_source:null, utm_medium:null, utm_campaign:null, referrer:null};
  try{
    var q = new URLSearchParams(location.search);
    ["utm_source","utm_medium","utm_campaign"].forEach(function(p){ var v=q.get(p); if(v) atual[p]=v.slice(0,120); });
  }catch(e){}
  var ref = document.referrer || "";
  try{ if(ref && new URL(ref).host === location.host) ref = ""; }catch(e){}
  atual.referrer = ref ? ref.slice(0,300) : null;
  var salvo = null;
  try{ salvo = JSON.parse(lerSessao(CHAVE) || "null"); }catch(e){}
  var temUtm = atual.utm_source || atual.utm_medium || atual.utm_campaign;
  if(!salvo || temUtm){ salvo = atual; gravarSessao(CHAVE, JSON.stringify(salvo)); }
  window.ceOrigem = function(){ return salvo || atual; };

  /* Menu de celular */
  var top = document.querySelector(".top"), btn = document.querySelector(".menu-btn");
  if(top && btn){
    btn.addEventListener("click", function(){
      var aberto = top.classList.toggle("aberto");
      btn.setAttribute("aria-expanded", aberto ? "true" : "false");
      btn.setAttribute("aria-label", aberto ? "Fechar menu" : "Abrir menu");
    });
    document.querySelectorAll(".menu-mob a").forEach(function(a){
      a.addEventListener("click", function(){ top.classList.remove("aberto"); btn.setAttribute("aria-expanded","false"); });
    });
  }
  /* Borda do cabeçalho só depois de rolar */
  if(top){
    var marcar = function(){ top.classList.toggle("rolou", window.scrollY > 8); };
    window.addEventListener("scroll", marcar, {passive:true}); marcar();
  }
})();
