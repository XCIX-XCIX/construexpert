/* ConstruExpert · dados da empresa que vende pelo site.
   Aparecem no rodapé de todas as páginas, nos Termos de uso e compra e na Política de Privacidade.
   É o ÚNICO lugar para preencher: troque os valores entre aspas e salve.
   Campo vazio ("") não aparece no site. */
window.CE_EMPRESA = {
  razao_social: "SUL EVENTOS FEIRAS PROFISSIONAIS LTDA",
  cnpj: "",            /* preencher, ex.: 00.000.000/0000-00 */
  endereco: "",        /* preencher, ex.: Rua Tal, 100, sala 2, Bairro, Porto Alegre/RS, CEP 90000-000 */
  email: "contato.construexpert@gmail.com",
  whatsapp: "(51) 99971-3119",
  whatsapp_link: "https://wa.me/5551999713119",
  prazo_acesso_meses: 12,                   /* prazo mínimo de acesso a curso pago, quando a página do curso não disser outro */
  termos_atualizados_em: "2 de dezembro de 2026"
};

/* Preenche os elementos marcados com data-empresa="campo".
   data-empresa-se="campo" esconde o bloco inteiro quando o campo estiver vazio. */
(function(){
  function aplicar(){
    var E = window.CE_EMPRESA || {};
    document.querySelectorAll("[data-empresa]").forEach(function(n){
      var v = E[n.getAttribute("data-empresa")];
      if(v === undefined || v === null || v === "") return;
      if(n.tagName === "A" && n.getAttribute("data-empresa") === "email") n.href = "mailto:" + v;
      n.textContent = String(v);
    });
    document.querySelectorAll("[data-empresa-se]").forEach(function(n){
      var v = E[n.getAttribute("data-empresa-se")];
      n.hidden = (v === undefined || v === null || v === "");
    });
  }
  if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", aplicar); else aplicar();
})();
