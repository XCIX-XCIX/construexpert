/* Escola · catálogo com abas por profissão. ?p=<profissao> abre a aba; ?ebook=<slug> destaca um produto. */
(function(){
  "use strict";
  var CE = window.CE, el = CE.el;
  var grade = document.getElementById("grade"), abas = document.getElementById("abas"), desc = document.getElementById("aba-desc");
  if(!CE.configurado()){ CE.avisoNaoConfigurado(grade); return; }
  var q = new URLSearchParams(location.search);
  var dados = null, atual = q.get("p") || "todos";

  function card(p){
    var pr = CE.preco(p);
    var href = p.link_externo ? p.link_externo : "../curso/?p=" + encodeURIComponent(p.slug);
    var selos = el("div", {class:"selos"}, [
      p.gratuito ? el("span", {class:"selo selo-gratis", text:"Grátis"}) : null,
      p.exemplo ? el("span", {class:"selo selo-exemplo", text:"Exemplo"}) : null
    ]);
    var capa = p.capa_url ? el("img", {src:p.capa_url, alt:"", width:"300", height:"424", loading:"lazy"})
                          : el("div", {class:"tile-tipo " + p.tipo}, [el("i"), el("b", {text:p.titulo})]);
    var info = [];
    if(p.aulas > 1) info.push(p.aulas + (p.tipo === "kit" ? " itens" : " aulas"));
    if(p.carga_horaria_horas) info.push(String(p.carga_horaria_horas).replace(".", ",") + " h");
    if(p.emite_certificado) info.push("certificado");
    return el("a", {class:"produto", href:href, id:"p-" + p.slug, "data-slug":p.slug}, [
      el("div", {class:"capa-p"}, [capa, selos]),
      el("div", {class:"corpo"}, [
        el("span", {class:"tipo", text:(CE.TIPOS[p.tipo] || p.tipo) + (info.length ? " · " + info.join(" · ") : "")}),
        el("h3", {text:p.titulo}),
        p.subtitulo ? el("p", {class:"sub", text:p.subtitulo}) : null,
        el("div", {class:"rodape-p"}, [
          el("div", {class:"preco"}, [el("b", {text:pr.principal}), el("small", {text: p.gratuito ? (p.patrocinador ? "" : pr.detalhe) : pr.detalhe})]),
          p.patrocinador ? el("span", {class:"por"}, ["apresentado por ", el("b", {text:p.patrocinador.nome})]) : null
        ])
      ])
    ]);
  }

  function mostrar(id){
    atual = id;
    abas.querySelectorAll(".aba").forEach(function(b){ b.setAttribute("aria-selected", b.getAttribute("data-id") === id ? "true" : "false"); b.tabIndex = b.getAttribute("data-id") === id ? 0 : -1; });
    var prof = dados.profissoes.filter(function(x){ return x.id === id; })[0];
    desc.textContent = prof ? (prof.descricao || "") : "Tudo o que a escola oferece, do grátis ao completo.";
    var lista = dados.produtos.filter(function(p){ return id === "todos" || p.profissoes.indexOf(id) >= 0; });
    grade.innerHTML = "";
    if(!lista.length){ grade.appendChild(el("p", {class:"vazio", text:"Em breve, conteúdos para esta profissão. Entre no grupo do WhatsApp para saber primeiro."})); return; }
    lista.forEach(function(p){ grade.appendChild(card(p)); });
    try{ var u = new URL(location.href); if(id === "todos") u.searchParams.delete("p"); else u.searchParams.set("p", id); history.replaceState(null, "", u); }catch(e){}
  }

  CE.rpc("catalogo").then(function(d){
    dados = d;
    var lista = [{id:"todos", nome:"Todos"}].concat(d.profissoes);
    lista.forEach(function(x){
      var b = el("button", {class:"aba", type:"button", role:"tab", "data-id":x.id, "aria-selected":"false", text:x.nome});
      b.addEventListener("click", function(){ mostrar(x.id); CE.track("escola_aba", {profissao:x.id}); });
      abas.appendChild(b);
    });
    abas.addEventListener("keydown", function(ev){
      if(ev.key !== "ArrowRight" && ev.key !== "ArrowLeft") return;
      var bs = [].slice.call(abas.querySelectorAll(".aba")), i = bs.indexOf(document.activeElement);
      if(i < 0) return; var n = bs[(i + (ev.key === "ArrowRight" ? 1 : bs.length - 1)) % bs.length]; n.focus(); n.click();
    });
    if(!lista.some(function(x){ return x.id === atual; })) atual = "todos";
    mostrar(atual);
    var dest = q.get("ebook");
    if(dest){ var c = document.getElementById("p-" + dest); if(c){ c.style.outline = "3px solid #FF9F1C"; c.scrollIntoView({block:"center"}); } }
    CE.track("ver_escola", {profissao: atual});
  }).catch(function(e){
    /* Se o build já escreveu os cursos no HTML, eles ficam na tela; só avisa quando não há nada. */
    if(!grade.querySelector(".produto")) CE.aviso(grade, "Não foi possível carregar o catálogo agora. Tente de novo em instantes.", "erro");
    console.warn(e);
  });
})();
