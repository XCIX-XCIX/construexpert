"""Gera privacidade/ e termos/ a partir do modelo das páginas da escola e
coloca a linha legal (empresa, CNPJ, Termos, Privacidade) no rodapé de todas as páginas de 1 nível.
A home (index.html da raiz) não é tocada: decisão do fundador.
Rodar de novo é seguro: não duplica nada.  Uso: python3 scripts/legal/gerar.py"""
import pathlib, re

RAIZ = pathlib.Path(__file__).resolve().parents[2]
AQUI = pathlib.Path(__file__).resolve().parent
MODELO = RAIZ / "diagnostico" / "index.html"

PAGINAS = {
    "privacidade": ("Política de Privacidade · ConstruExpert",
                    "Quais dados o ConstruExpert guarda, para que usa, com quem compartilha e como pedir para ver, corrigir ou apagar os seus dados (LGPD)."),
    "termos": ("Termos de uso e compra · ConstruExpert",
               "Regras para usar a Escola ConstruExpert e comprar cursos: pagamento, prazo de acesso, arrependimento em 7 dias, reembolso e certificados."),
}

LINHA_RODAPE = """<div class="{cls}-legal" data-legal>
      <span>ConstruExpert é uma marca da <span data-empresa="razao_social">SUL EVENTOS FEIRAS PROFISSIONAIS LTDA</span><span data-empresa-se="cnpj" hidden> · CNPJ <span data-empresa="cnpj"></span></span><span data-empresa-se="endereco" hidden> · <span data-empresa="endereco"></span></span><span data-empresa-se="telefone" hidden> · <span data-empresa="telefone"></span></span> · <a data-empresa="email" href="mailto:contato.construexpert@gmail.com">contato.construexpert@gmail.com</a></span>
      <span><a href="../termos/">Termos de uso e compra</a> · <a href="../privacidade/">Política de Privacidade</a></span>
    </div>"""

SCRIPT = '<script src="../assets/empresa.js" defer></script>'


def gerar_pagina(slug, titulo, descricao):
    html = MODELO.read_text(encoding="utf-8")
    html = re.sub(r"<title>.*?</title>", f"<title>{titulo}</title>", html, count=1)
    html = re.sub(r'(<meta name="description" content=")[^"]*', r"\g<1>" + descricao, html, count=1)
    html = re.sub(r'(<meta property="og:title" content=")[^"]*', r"\g<1>" + titulo, html, count=1)
    html = re.sub(r'(<meta property="og:description" content=")[^"]*', r"\g<1>" + descricao, html, count=1)
    html = html.replace("/diagnostico/", f"/{slug}/")
    corpo = (AQUI / f"{slug}.html").read_text(encoding="utf-8").strip()
    html = re.sub(r"<main id=\"conteudo\">.*?</main>",
                  '<main id="conteudo">\n<section class="sec" style="padding-top:44px" aria-labelledby="t-pag">\n'
                  '  <div class="col" style="max-width:760px">\n' + corpo + "\n  </div>\n</section>\n</main>",
                  html, count=1, flags=re.S)
    html = html.replace('<script src="../assets/escola/diagnostico.js" defer></script>\n', "")
    destino = RAIZ / slug / "index.html"
    destino.parent.mkdir(exist_ok=True)
    destino.write_text(html, encoding="utf-8")
    return destino


def rodape(arq):
    html = arq.read_text(encoding="utf-8")
    if "<footer" not in html:
        return False
    mudou = False
    if "data-legal" not in html:
        for cls in ("rodape", "foot"):
            m = re.search(r'(<div class="%s-base">.*?</div>)' % cls, html, flags=re.S)
            if m:
                html = html[:m.end()] + "\n    " + LINHA_RODAPE.format(cls=cls) + html[m.end():]
                mudou = True
                break
    if SCRIPT not in html:
        html = html.replace("</body>", SCRIPT + "\n</body>", 1)
        mudou = True
    if mudou:
        arq.write_text(html, encoding="utf-8")
    return mudou


if __name__ == "__main__":
    for slug, (t, d) in PAGINAS.items():
        print("gerada", gerar_pagina(slug, t, d).relative_to(RAIZ))
    for arq in sorted(RAIZ.glob("*/index.html")):
        if arq.parent.name in ("node_modules", "docs", "scripts", "supabase"):
            continue
        if rodape(arq):
            print("rodapé", arq.relative_to(RAIZ))
