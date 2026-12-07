# Revisão do site montado (_site/): links quebrados, erros de console, páginas legais, rodapé e aceite dos Termos.
# Rodar: python3 supabase/tests/site_teste.py   (monta _site/ antes, com o domínio de teste)
import json, os, re, subprocess, sys, threading, http.server, functools
from html.parser import HTMLParser
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SITE = os.path.join(RAIZ, "_site")
SAIDA = os.environ.get("SAIDA_TELAS", "/tmp")
subprocess.run([sys.executable, os.path.join(RAIZ, "scripts", "montar_site.py")], check=True,
               env={**os.environ, "SITE_URL": "https://construexpert.org/"})

falhas = []
def checa(cond, msg):
    print(("  ok  " if cond else "  FALHOU  ") + msg)
    if not cond: falhas.append(msg)

# 1. Links internos (estáticos) apontam para algo que existe
class Links(HTMLParser):
    def __init__(self): super().__init__(); self.urls = []
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        for k in ("href", "src"):
            if a.get(k) and tag in ("a", "link", "script", "img", "source"): self.urls.append(a[k])

print("Links internos")
paginas = sorted(os.path.relpath(os.path.join(d, f), SITE) for d, _, fs in os.walk(SITE) for f in fs if f.endswith(".html"))
quebrados = []
for pag in paginas:
    p = Links(); p.feed(open(os.path.join(SITE, pag), encoding="utf-8").read())
    for u in p.urls:
        s = urlsplit(u)
        if s.scheme or u.startswith(("#", "mailto:", "tel:", "//", "javascript:")) or not s.path: continue
        if s.path.startswith("/"): continue   # 404.html usa caminhos absolutos ajustados por script
        alvo = os.path.normpath(os.path.join(SITE, os.path.dirname(pag), s.path))
        if os.path.isdir(alvo): alvo = os.path.join(alvo, "index.html")
        if not os.path.exists(alvo): quebrados.append(f"{pag} -> {u}")
checa(not quebrados, f"{len(paginas)} páginas sem link interno quebrado" + ("" if not quebrados else ": " + "; ".join(quebrados[:8])))
checa(all("xcix-xcix" not in open(os.path.join(SITE, p), encoding="utf-8").read() for p in paginas if p != "index.html" or True),
      "nenhum endereço antigo do GitHub Pages nas páginas montadas")
checa(not os.path.exists(os.path.join(SITE, "supabase")) and not os.path.exists(os.path.join(SITE, "docs")), "_site sem supabase/ e docs/")
heads = open(os.path.join(SITE, "_headers")).read()
checa("X-Content-Type-Options: nosniff" in heads and "/admin/*" in heads, "_headers com segurança e noindex nas áreas privadas")

# 2. Navegador: cada página abre sem erro de script, no celular
PORTA = 8766
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORTA), functools.partial(Q, directory=SITE))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f"http://127.0.0.1:{PORTA}"
ESTADO = {"checkout": None}
PRODUTO = {"id": "p9", "slug": "curso-pago", "titulo": "Curso pago de teste", "tipo": "curso", "gratuito": False, "preco_centavos": 4700,
           "parcelas_max": 3, "logado": True, "meu_acesso": None, "pedido_aberto": None, "modulos": [], "aulas_sem_modulo": [], "aulas": [],
           "oferta": {}, "patrocinador": None, "descricao": "Descrição.", "emite_certificado": True, "carga_horaria_horas": 4}

def responder(route, request):
    url = request.url
    if "/functions/v1/checkout" in url:
        ESTADO["checkout"] = json.loads(request.post_data or "{}")
        return route.fulfill(status=200, content_type="application/json", body=json.dumps(
            {"pedido_id": "x", "parcelas": 1, "pix": {"payload": "00020126PIXDETESTE", "imagem": None, "expira_em": "2026-12-31T00:00:00Z"}}))
    if "/rest/v1/rpc/" in url:
        fn = url.split("/rest/v1/rpc/")[1].split("?")[0]
        dados = {"produto_detalhe": PRODUTO, "meu_perfil": {"nome": "Bruno Teste", "email": "b@x.com", "completo": True},
                 "catalogo": {"profissoes": [], "produtos": []}, "config_publica": {}, "e_admin": False}
        return route.fulfill(status=200, content_type="application/json", body=json.dumps(dados.get(fn, None)))
    return route.fulfill(status=200, body="")

SESSAO = json.dumps({"access_token": "eyJteste", "refresh_token": "r", "expires_at": 4102444800, "user": {"id": "u", "email": "bruno@exemplo.com"}})

with sync_playwright() as p:
    nav = p.chromium.launch()
    def pagina(logado=False, largura=390, empresa=None):
        ctx = nav.new_context(viewport={"width": largura, "height": 860})
        ctx.route(re.compile(r"https://(tassxxolhdgziyeusdmf\.supabase\.co|fonts\.googleapis\.com|fonts\.gstatic\.com|wa\.me|www\.youtube-nocookie\.com).*"), responder)
        if empresa:
            js = open(os.path.join(SITE, "assets", "empresa.js"), encoding="utf-8").read()
            for k, v in empresa.items(): js = re.sub(r'(%s: )"[^"]*"' % k, r'\1"%s"' % v, js)
            ctx.route(re.compile(r".*/assets/empresa\.js$"), lambda r, _: r.fulfill(status=200, content_type="text/javascript", body=js))
        if logado: ctx.add_init_script(f"localStorage.setItem('ce-sessao', {json.dumps(SESSAO)});")
        pg = ctx.new_page(); erros = []
        pg.on("pageerror", lambda e: erros.append(str(e)))
        pg.on("console", lambda m: erros.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
        return ctx, pg, erros

    print("Páginas no celular (390 px)")
    for pag in ["", "escola/", "relatorio/", "termometro/", "para-marcas/", "metodologia/", "diagnostico/", "ranking/",
                "certificado/", "entrar/", "privacidade/", "termos/", "curso/?p=curso-pago"]:
        ctx, pg, erros = pagina()
        pg.goto(f"{BASE}/{pag}"); pg.wait_for_timeout(500)
        largo = pg.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1")
        checa(not erros and not largo, f"/{pag} sem erro de script e sem rolagem lateral" + (f" (erros: {erros[:2]})" if erros else "") + (" (rola para o lado)" if largo else ""))
        ctx.close()

    print("Páginas legais e rodapé")
    ctx, pg, erros = pagina()
    pg.goto(f"{BASE}/termos/"); pg.wait_for_selector("h1")
    checa(pg.inner_text("h1") == "Termos de uso e compra", "Termos abre com o título certo")
    checa("7 dias" in pg.inner_text("main"), "Termos fala do arrependimento em 7 dias")
    checa(pg.locator(".rodape-legal").is_visible() and "SUL EVENTOS" in pg.inner_text(".rodape-legal"), "rodapé mostra a empresa")
    checa("08.151.547/0001-08" in pg.inner_text(".rodape-legal"), "rodapé mostra o CNPJ da SUL EVENTOS")
    checa("Avenida Bastian" in pg.inner_text(".rodape-legal") and "3225-0011" in pg.inner_text(".rodape-legal"), "rodapé mostra endereço e telefone")
    checa("1 ano (365 dias)" in pg.inner_text("main") and "versão 1.0" in pg.inner_text("main").lower(), "Termos com prazo de 1 ano e versão 1.0")
    pg.screenshot(path=os.path.join(SAIDA, "site-termos-celular.png"), full_page=False)
    ctx.close()
    ctx, pg, erros = pagina(empresa={"cnpj": "00.000.000/0000-00", "endereco": "Rua de Teste, 1, Porto Alegre/RS"})
    pg.goto(f"{BASE}/privacidade/"); pg.wait_for_selector("h1"); pg.wait_for_timeout(200)
    txt = pg.inner_text(".rodape-legal")
    checa("CNPJ 00.000.000/0000-00" in txt and "Rua de Teste" in txt, "preenchendo empresa.js, CNPJ e endereço aparecem no rodapé")
    checa("Rua de Teste" in pg.inner_text("main"), "e também no texto da Política")
    pg.locator(".rodape").screenshot(path=os.path.join(SAIDA, "site-rodape-preenchido.png"))
    ctx.close()
    ctx, pg, erros = pagina(largura=1280)
    pg.goto(f"{BASE}/metodologia/"); pg.wait_for_timeout(300)
    checa(pg.locator(".foot-legal").is_visible(), "páginas escuras também têm a linha legal")
    pg.goto(f"{BASE}/"); pg.wait_for_timeout(300)
    checa(pg.locator("[data-legal]").count() == 0, "home ficou como estava")
    ctx.close()

    print("Aceite dos Termos na compra")
    ctx, pg, erros = pagina(logado=True)
    pg.goto(f"{BASE}/curso/?p=curso-pago&acao=comprar"); pg.wait_for_selector("#ck-doc")
    pg.fill("#ck-nome", "Bruno Teste"); pg.fill("#ck-doc", "00000000000")
    pg.get_by_role("button", name="Gerar Pix").click(); pg.wait_for_timeout(300)
    checa(ESTADO["checkout"] is None and "Termos" in pg.inner_text(".erro-form"), "sem marcar o aceite, não gera o Pix")
    pg.screenshot(path=os.path.join(SAIDA, "site-checkout-aceite.png"))
    pg.locator("input[name=aceite]").check()
    pg.get_by_role("button", name="Gerar Pix").click(); pg.wait_for_timeout(500)
    checa(ESTADO["checkout"] is not None and ESTADO["checkout"].get("forma") == "PIX", "com o aceite, o Pix é gerado")
    checa(not erros, "checkout sem erro de script" + (f" ({erros[:2]})" if erros else ""))
    ctx.close()
    nav.close()

srv.shutdown()
print("\nTUDO OK" if not falhas else f"\n{len(falhas)} FALHA(S)")
sys.exit(1 if falhas else 0)
