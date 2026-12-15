"""Monta a pasta _site/ que o Cloudflare Pages publica.

- Copia só o que é site (deixa de fora supabase/, docs/, scripts/, .github/ etc.).
- Troca o endereço antigo (GitHub Pages) pelo domínio novo nos HTML (canonical, og:url, og:image).
- Gera robots.txt, sitemap.xml e _headers (cabeçalhos de segurança do Cloudflare).
- Pré-carrega no HTML o que antes só aparecia depois do JavaScript (nota do Termômetro na home e
  no Termômetro, catálogo da Escola), para o Google e as prévias de link do WhatsApp/LinkedIn.
  O JavaScript continua atualizando tudo ao vivo; se algo falhar aqui, a página fica como antes.
- Escreve dados estruturados (schema.org) do Termômetro, do Relatório e dos cursos da Escola.

Uso:  SITE_URL=https://construexpert.org/ python3 scripts/montar_site.py
No Cloudflare Pages: comando de build "python3 scripts/montar_site.py", pasta de saída "_site",
variável de ambiente SITE_URL com o domínio novo.
CATALOGO_OFFLINE=1 pula a busca do catálogo no Supabase (testes sem rede)."""
import os, pathlib, shutil, sys, datetime, json, re, math, html, urllib.parse, urllib.request

RAIZ = pathlib.Path(__file__).resolve().parents[1]
SAIDA = RAIZ / "_site"
ANTIGO = "https://xcix-xcix.github.io/construexpert/"
FORA = {".git", ".github", "docs", "scripts", "supabase", "node_modules", "_site", ".wrangler"}
FORA_ARQ = {"README.md", "manual.json", ".gitignore", ".DS_Store"}
PRIVADAS = ["/admin/", "/aluno/", "/aula/", "/patrocinador/", "/entrar/", "/redes/"]   # fora do Google (/redes/: mídia das redes sociais para o Metricool)
PUBLICAS = ["", "escola/", "relatorio/", "termometro/", "inteligencia/", "inteligencia/graficos/", "inteligencia/custo-por-estado/", "inteligencia/empresas/", "para-marcas/", "metodologia/", "diagnostico/",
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
            "/inteligencia/dados.json", "  Cache-Control: no-cache", "",
            "/marca/*", "  Cache-Control: public, max-age=604800", ""]
    (SAIDA / "_headers").write_text("\n".join(cab), encoding="utf-8")


# ---------- Pré-carregamento e dados estruturados ----------
# Mesmas cores e frases do JavaScript da home (index.html) e do Termômetro.
FAIXAS = {"Vermelho": ("#e5534b", "Cautela: custo alto, crédito caro ou demanda fraca pesam contra o ciclo."),
          "Amarelo": ("#FFC400", "Atenção: sinais mistos, sem direção clara."),
          "Verde": ("#3fb950", "Expansão: confiança, crédito e demanda sustentam o ciclo.")}
TIPOS = {"ebook": "E-book", "relatorio": "Relatório", "minicurso": "Minicurso", "curso": "Curso", "trilha": "Trilha", "kit": "Kit"}
CURSOS = {"minicurso", "curso", "trilha"}


def _arredonda(x):
    return int(math.floor(x + 0.5))   # igual ao Math.round do JavaScript


def _troca(t, antigo, novo, onde, avisos):
    if antigo not in t:
        avisos.append(f"{onde}: trecho não encontrado ({antigo[:50]}…)")
        return t
    return t.replace(antigo, novo, 1)


def _jsonld(obj):
    s = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    return f'<script type="application/ld+json">{s}</script>\n'


def _antes_head(t, bloco):
    return t.replace("</head>", bloco + "</head>", 1) if "</head>" in t else t


def termometro(url, avisos):
    try:
        D = json.loads((SAIDA / "termometro" / "dados.json").read_text(encoding="utf-8"))
        t = float(D["termometro"])
    except Exception as e:
        avisos.append(f"termômetro sem dados ({e})")
        return
    f = D.get("faixa") or ("Vermelho" if t < 40 else "Amarelo" if t < 60 else "Verde")
    cor, frase = FAIXAS.get(f, FAIXAS["Amarelo"])
    nota, pos = _arredonda(t), max(0.0, min(100.0, t))

    home = SAIDA / "index.html"
    h = home.read_text(encoding="utf-8")
    h = _troca(h, '<div class="score num" id="score">–</div>', f'<div class="score num" id="score">{nota}<small>/100</small></div>', "home", avisos)
    h = _troca(h, '<span class="faixa-chip" id="faixa">carregando</span>', f'<span class="faixa-chip" id="faixa" style="background:{cor}">{html.escape(f)}</span>', "home", avisos)
    h = _troca(h, '<p class="sub" id="faixa-sub">Custo, confiança, crédito, atividade e emprego numa nota de 0 a 100.</p>', f'<p class="sub" id="faixa-sub">{html.escape(frase)}</p>', "home", avisos)
    h = _troca(h, '<div class="big num" id="score-mini">–</div>', f'<div class="big num" id="score-mini">{nota}</div>', "home", avisos)
    h = _troca(h, '<i id="marcador"></i>', f'<i id="marcador" style="left:{pos:.1f}%"></i>', "home", avisos)
    home.write_text(h, encoding="utf-8")

    pag = SAIDA / "termometro" / "index.html"
    p = pag.read_text(encoding="utf-8")
    embutido = json.dumps(D, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    p = _troca(p, '<script type="application/json" id="dados-embutidos"></script>', f'<script type="application/json" id="dados-embutidos">{embutido}</script>', "termômetro", avisos)
    p = _troca(p, '<div class="score num" id="score">–</div>', f'<div class="score num" id="score">{nota}<small>/100</small></div>', "termômetro", avisos)
    p = _troca(p, '<span class="faixa-chip" id="faixa">–</span>', f'<span class="faixa-chip" id="faixa" style="background:{cor}">{html.escape(f)}</span>', "termômetro", avisos)
    gerado = str(D.get("gerado_em", ""))[:10]
    p = _antes_head(p, _jsonld({
        "@context": "https://schema.org", "@type": "Dataset",
        "name": "Termômetro ConstruExpert da construção civil",
        "description": "Nota de 0 a 100 sobre a fase da construção civil no Brasil, calculada todo dia com dados públicos de custo, confiança, crédito, atividade e emprego (Banco Central, IBGE e FGV Ibre).",
        "url": url + "termometro/", "isAccessibleForFree": True, "inLanguage": "pt-BR",
        "creator": {"@type": "Organization", "name": "ConstruExpert", "url": url},
        "spatialCoverage": "Brasil", **({"dateModified": gerado} if gerado else {}),
        "variableMeasured": [x.get("nome") for x in D.get("pilares", []) if x.get("nome")],
        "distribution": {"@type": "DataDownload", "encodingFormat": "application/json", "contentUrl": url + "termometro/dados.json"}}))
    pag.write_text(p, encoding="utf-8")


def relatorio(url, avisos):
    try:
        eds = json.loads((SAIDA / "relatorio" / "edicoes.json").read_text(encoding="utf-8"))
        e = sorted(eds, key=lambda x: x.get("edicao", ""))[-1]
    except Exception as ex:
        avisos.append(f"relatório sem edições ({ex})")
        return
    pag = SAIDA / "relatorio" / "index.html"
    p = pag.read_text(encoding="utf-8")
    p = _antes_head(p, _jsonld({
        "@context": "https://schema.org", "@type": "Report",
        "name": f"Relatório de Mercado ConstruExpert · {e.get('mes', '')}",
        "headline": e.get("titulo", ""), "url": url + "relatorio/", "inLanguage": "pt-BR",
        "datePublished": e.get("publicado_em", ""), "isAccessibleForFree": True,
        **({"image": url + "relatorio/" + e["capa"]} if e.get("capa") else {}),
        **({"numberOfPages": e["paginas"]} if e.get("paginas") else {}),
        "author": {"@type": "Organization", "name": "ConstruExpert", "url": url},
        "publisher": {"@type": "Organization", "name": "ConstruExpert", "url": url}}))
    pag.write_text(p, encoding="utf-8")


def _config_supabase():
    c = (RAIZ / "assets" / "config.js").read_text(encoding="utf-8")
    u = re.search(r'SUPABASE_URL:\s*"([^"]*)"', c)
    k = re.search(r'SUPABASE_ANON_KEY:\s*"([^"]*)"', c)
    return (u.group(1) if u else ""), (k.group(1) if k else "")


def _buscar_catalogo():
    if os.environ.get("CATALOGO_OFFLINE"):
        arq = os.environ.get("CATALOGO_ARQUIVO")
        return json.loads(pathlib.Path(arq).read_text(encoding="utf-8")) if arq else None
    sb, chave = _config_supabase()
    if not sb or not chave:
        return None
    req = urllib.request.Request(sb.rstrip("/") + "/rest/v1/rpc/catalogo", data=b"{}", method="POST",
                                 headers={"apikey": chave, "Authorization": "Bearer " + chave, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.loads(r.read().decode("utf-8"))


def _reais(c):
    return "R$ " + f"{c / 100:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


def _card(p):
    e = html.escape
    href = p.get("link_externo") or "../curso/?p=" + urllib.parse.quote(p["slug"])
    info = []
    if (p.get("aulas") or 0) > 1:
        info.append(f'{p["aulas"]} {"itens" if p.get("tipo") == "kit" else "aulas"}')
    if p.get("carga_horaria_horas"):
        info.append(str(p["carga_horaria_horas"]).replace(".", ",") + " h")
    if p.get("emite_certificado"):
        info.append("certificado")
    tipo = TIPOS.get(p.get("tipo"), p.get("tipo", "")) + (" · " + " · ".join(info) if info else "")
    capa = (f'<img src="{e(p["capa_url"])}" alt="" width="300" height="424" loading="lazy">' if p.get("capa_url")
            else f'<div class="tile-tipo {e(p.get("tipo", ""))}"><i></i><b>{e(p["titulo"])}</b></div>')
    selos = ('<span class="selo selo-gratis">Grátis</span>' if p.get("gratuito") else "")
    preco = "Grátis" if p.get("gratuito") else _reais(p.get("preco_centavos") or 0)
    sub = f'<p class="sub">{e(p["subtitulo"])}</p>' if p.get("subtitulo") else ""
    por = f'<span class="por">apresentado por <b>{e(p["patrocinador"]["nome"])}</b></span>' if p.get("patrocinador") else ""
    return (f'<a class="produto" href="{e(href)}" id="p-{e(p["slug"])}" data-slug="{e(p["slug"])}">'
            f'<div class="capa-p">{capa}<div class="selos">{selos}</div></div>'
            f'<div class="corpo"><span class="tipo">{e(tipo)}</span><h3>{e(p["titulo"])}</h3>{sub}'
            f'<div class="rodape-p"><div class="preco"><b>{preco}</b></div>{por}</div></div></a>')


def escola(url, avisos):
    try:
        d = _buscar_catalogo()
    except Exception as ex:
        avisos.append(f"catálogo da Escola não buscado ({ex.__class__.__name__}); a página carrega pelo JavaScript")
        return
    if not d or not d.get("produtos"):
        avisos.append("catálogo da Escola vazio ou desligado; a página carrega pelo JavaScript")
        return
    prods = [p for p in d["produtos"] if not p.get("exemplo")]
    pag = SAIDA / "escola" / "index.html"
    t = pag.read_text(encoding="utf-8")
    t = _troca(t, '<p class="carregando">Carregando o catálogo…</p>', "".join(_card(p) for p in prods), "escola", avisos)
    cursos = []
    for p in prods:
        link = urllib.parse.urljoin(url + "escola/", p.get("link_externo") or "../curso/?p=" + urllib.parse.quote(p["slug"]))
        oferta = {"@type": "Offer", "price": f'{(p.get("preco_centavos") or 0) / 100:.2f}', "priceCurrency": "BRL",
                  "category": "Free" if p.get("gratuito") else "Paid", "url": link}
        if p.get("tipo") in CURSOS:
            item = {"@type": "Course", "name": p["titulo"], "description": p.get("subtitulo") or p["titulo"], "url": link,
                    "inLanguage": "pt-BR", "isAccessibleForFree": bool(p.get("gratuito")),
                    "provider": {"@type": "Organization", "name": "ConstruExpert", "sameAs": url}, "offers": oferta,
                    "hasCourseInstance": {"@type": "CourseInstance", "courseMode": "Online",
                                          **({"courseWorkload": f'PT{p["carga_horaria_horas"]}H'} if p.get("carga_horaria_horas") else {})}}
            if p.get("emite_certificado"):
                item["educationalCredentialAwarded"] = "Certificado ConstruExpert"
        elif p.get("tipo") == "ebook":
            item = {"@type": "Book", "name": p["titulo"], "description": p.get("subtitulo") or p["titulo"], "url": link,
                    "bookFormat": "https://schema.org/EBook", "inLanguage": "pt-BR",
                    "isAccessibleForFree": bool(p.get("gratuito")), "offers": oferta,
                    "author": {"@type": "Organization", "name": "ConstruExpert", "url": url}}
        else:
            continue
        cursos.append({"@type": "ListItem", "position": len(cursos) + 1, "item": item})
    if cursos:
        t = _antes_head(t, _jsonld({"@context": "https://schema.org", "@type": "ItemList",
                                    "name": "Escola ConstruExpert", "itemListElement": cursos}))
    pag.write_text(t, encoding="utf-8")
    print(f"Escola: {len(prods)} produtos escritos no HTML")


def pre_renderizar(url):
    avisos = []
    for etapa in (termometro, relatorio, escola):
        try:
            etapa(url, avisos)
        except Exception as ex:   # nunca derrubar a publicação por causa disto
            avisos.append(f"{etapa.__name__}: {ex}")
    for a in avisos:
        print("aviso:", a)


if __name__ == "__main__":
    url = site_url()
    copiar()
    n = trocar_dominio(url)
    extras(url)
    pre_renderizar(url)
    total = sum(1 for _ in SAIDA.rglob("*") if _.is_file())
    print(f"_site/ pronto: {total} arquivos, domínio {url} ({n} páginas com endereço trocado)")
