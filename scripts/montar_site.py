"""Monta a pasta _site/ que o Cloudflare Pages publica.

- Copia só o que é site (deixa de fora supabase/, docs/, scripts/, .github/ etc.).
- Troca o endereço antigo (GitHub Pages) pelo domínio novo nos HTML (canonical, og:url, og:image).
- Gera robots.txt, sitemap.xml e _headers (cabeçalhos de segurança do Cloudflare).

Uso:  SITE_URL=https://construexpert.org/ python3 scripts/montar_site.py
No Cloudflare Pages: comando de build "python3 scripts/montar_site.py", pasta de saída "_site",
variável de ambiente SITE_URL com o domínio novo."""
import os, pathlib, shutil, sys, datetime

RAIZ = pathlib.Path(__file__).resolve().parents[1]
SAIDA = RAIZ / "_site"
ANTIGO = "https://xcix-xcix.github.io/construexpert/"
FORA = {".git", ".github", "docs", "scripts", "supabase", "node_modules", "_site", ".wrangler"}
FORA_ARQ = {"README.md", "manual.json", ".gitignore", ".DS_Store"}
PRIVADAS = ["/admin/", "/aluno/", "/aula/", "/patrocinador/", "/entrar/", "/redes/"]   # fora do Google (/redes/: mídia das redes sociais para o Metricool)
PUBLICAS = ["", "escola/", "relatorio/", "termometro/", "para-marcas/", "metodologia/", "diagnostico/",
            "ranking/", "certificado/", "privacidade/", "termos/"]


def site_url():
    u = os.environ.get("SITE_URL", "").strip() or ANTIGO
    if not u.startswith("https://"):
        sys.exit("SITE_URL precisa começar com https:// (ex.: https://construexpert.org/)")
    return u if u.endswith("/") else u + "/"


def copiar():
    if SAIDA.exists():
        shutil.rmtree(SAIDA)
    SAIDA.mkdir()
    for item in RAIZ.iterdir():
        if item.name in FORA or item.name in FORA_ARQ or item.suffix == ".py":
            continue
        destino = SAIDA / item.name
        if item.is_dir():
            shutil.copytree(item, destino, ignore=shutil.ignore_patterns("*.py", "__pycache__", ".DS_Store"))
        else:
            shutil.copy2(item, destino)


def trocar_dominio(url):
    n = 0
    if url == ANTIGO:
        return n
    for arq in SAIDA.rglob("*.html"):
        t = arq.read_text(encoding="utf-8")
        if ANTIGO in t:
            arq.write_text(t.replace(ANTIGO, url), encoding="utf-8")
            n += 1
    return n


def extras(url):
    hoje = datetime.date.today().isoformat()
    (SAIDA / "robots.txt").write_text(
        "User-agent: *\n" + "".join(f"Disallow: {p}\n" for p in PRIVADAS) + f"\nSitemap: {url}sitemap.xml\n", encoding="utf-8")
    itens = "".join(f"  <url><loc>{url}{p}</loc><lastmod>{hoje}</lastmod></url>\n" for p in PUBLICAS if (SAIDA / p / "index.html").exists() or p == "")
    (SAIDA / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + itens + "</urlset>\n", encoding="utf-8")
    cab = ["/*",
           "  X-Content-Type-Options: nosniff",
           "  Referrer-Policy: strict-origin-when-cross-origin",
           "  X-Frame-Options: SAMEORIGIN",
           "  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()",
           "  Strict-Transport-Security: max-age=31536000",
           ""]
    for p in PRIVADAS:
        cab += [p + "*", "  X-Robots-Tag: noindex", ""]
    # Scripts e estilos sem nome versionado: o navegador confere a versão a cada visita (resposta 304 é leve),
    # para nunca juntar HTML novo com JS antigo depois de uma publicação.
    cab += ["/assets/*", "  Cache-Control: no-cache", "",
            "/*.html", "  Cache-Control: no-cache", "",
            "/termometro/dados.json", "  Cache-Control: no-cache", "",
            "/marca/*", "  Cache-Control: public, max-age=604800", ""]
    (SAIDA / "_headers").write_text("\n".join(cab), encoding="utf-8")


if __name__ == "__main__":
    url = site_url()
    copiar()
    n = trocar_dominio(url)
    extras(url)
    total = sum(1 for _ in SAIDA.rglob("*") if _.is_file())
    print(f"_site/ pronto: {total} arquivos, domínio {url} ({n} páginas com endereço trocado)")
