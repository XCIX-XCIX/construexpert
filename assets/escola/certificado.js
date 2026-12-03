/* Escola · verificação pública de certificado (/certificado/?c=CODIGO). */
(function(){
  "use strict";
  var CE = window.CE, el = CE.el, raiz = document.getElementById("certificado");
  if(!CE.configurado()){ CE.avisoNaoConfigurado(raiz); return; }
  var codigo = (new URLSearchParams(location.search).get("c") || "").trim();

  function formulario(msg){
    var input = el("input", {id:"cod", name:"c", required:true, placeholder:"CE-XXXXX-XXXXX", autocomplete:"off", value:codigo, style:"text-transform:uppercase"});
    return el("form", {class:"form-box form", method:"get", action:"", style:"margin-top:24px"}, [
      el("h2", {id:"t-cert", text: msg || "Verificar um certificado"}),
      el("p", {text:"Digite o código que aparece no certificado."}),
      el("div", {class:"campo"}, [el("label", {for:"cod", text:"Código"}), input]),
      el("button", {class:"btn btn-preto", type:"submit", text:"Verificar"})
    ]);
  }
  /* QR code da página de verificação (biblioteca local assets/vendor/qrcode.js; sem ela, o certificado sai sem o QR). */
  function qr(url){
    var box = el("div", {class:"cert-qr", role:"img", "aria-label":"QR code para verificar este certificado"});
    try{
      if(typeof window.qrcode !== "function") return null;
      var q = window.qrcode(0, "M"); q.addData(url); q.make();
      box.innerHTML = q.createSvgTag({cellSize:4, margin:0, scalable:true});
      return box;
    }catch(e){ return null; }
  }
  if(!codigo){ raiz.innerHTML = ""; raiz.appendChild(formulario()); return; }
  CE.rpc("verificar_certificado", {p_codigo:codigo}).then(function(v){
    raiz.innerHTML = "";
    if(!v.valido){
      raiz.appendChild(el("div", {class:"aviso-box erro", role:"status"}, [el("b", {text:"Certificado não encontrado. "}), "Confira o código digitado."]));
      raiz.appendChild(formulario("Tentar outro código")); return;
    }
    document.title = "Certificado " + v.codigo + " · Escola ConstruExpert";
    var dados = [el("span", {}, ["Emitido em ", el("b", {text:CE.data(v.emitido_em)})])];
    if(v.carga_horaria_horas) dados.push(el("span", {}, ["Carga horária ", el("b", {text:String(v.carga_horaria_horas).replace(".", ",") + " h"})]));
    dados.push(el("span", {}, ["Código ", el("b", {text:v.codigo})]));
    raiz.appendChild(el("p", {class:"valido nao-imprimir", style:"margin-bottom:16px"}, ["✓ Certificado válido, emitido pela Escola ConstruExpert"]));
    raiz.appendChild(el("article", {class:"cert", "aria-labelledby":"t-cert"}, [
      el("img", {src:"../marca/logo.svg", alt:"ConstruExpert", width:"140", height:"39"}),
      el("p", {class:"rotulo", style:"margin-top:28px", text:"Certificado de conclusão"}),
      el("p", {class:"quem", id:"t-cert", text:v.nome}),
      el("p", {class:"suave", text:"concluiu " + (v.tipo === "trilha" ? "a trilha" : v.tipo === "curso" ? "o curso" : "o minicurso")}),
      el("p", {class:"curso", text:v.produto}),
      v.entidade_chanceladora ? el("p", {class:"suave", style:"margin-top:10px"}, ["Com chancela de ", el("b", {text:v.entidade_chanceladora})]) : null,
      el("div", {class:"dados"}, dados),
      el("div", {class:"cert-confere"}, [qr(location.origin + location.pathname + "?c=" + encodeURIComponent(v.codigo)),
        el("p", {class:"pequeno suave", text:"Aponte a câmera para o código ou confira em " + location.origin + location.pathname + "?c=" + v.codigo})])
    ]));
    var imp = el("button", {class:"btn btn-contorno", type:"button", text:"Imprimir ou salvar em PDF"});
    imp.addEventListener("click", function(){ window.print(); });
    var li = el("a", {class:"btn btn-contorno", target:"_blank", rel:"noopener", href:"https://www.linkedin.com/sharing/share-offsite/?url=" + encodeURIComponent(location.origin + location.pathname + "?c=" + v.codigo), text:"Compartilhar no LinkedIn"});
    raiz.appendChild(el("div", {class:"acoes nao-imprimir"}, [imp, li]));
    CE.track("ver_certificado", {});
  }).catch(function(e){ CE.aviso(raiz, "Não foi possível verificar agora. Tente de novo.", "erro"); console.warn(e); });
})();
