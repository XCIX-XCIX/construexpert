#!/usr/bin/env python3
"""
Inteligência de Mercado ConstruExpert: coleta das séries públicas da construção civil.

Grava inteligencia/dados.json com todas as séries do catálogo (histórico mensal ou trimestral),
o custo do m² por estado (SINAPI) e os indicadores calculados pelo ConstruExpert.
Só fontes oficiais com API aberta e reuso permitido com citação da fonte:
  Banco Central (SGS), IBGE (SIDRA) e Ipeadata (ICST da FGV IBRE, só a série cheia).

Roda no robô diário (GitHub Actions), junto com o Termômetro. Uma série que falha vira aviso e não
derruba as outras. Se nada vier, o arquivo anterior é mantido.

Uso:
  python scripts/inteligencia.py --saida inteligencia/dados.json
  python scripts/inteligencia.py --fixtures pasta/ --saida /tmp/dados.json   # teste sem rede
"""
import argparse, json, os, sys
from datetime import date, datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from coleta_ce import get, mensal_sgs, mensal_ipea, var12x12, acum12  # noqa: E402

SIDRA = "https://apisidra.ibge.gov.br/values"
IPEA_ICST = "http://www.ipeadata.gov.br/api/odata4/ValoresSerie(SERCODIGO='FGV12_ICSTCA12')"

UF = {"11": "RO", "12": "AC", "13": "AM", "14": "RR", "15": "PA", "16": "AP", "17": "TO", "21": "MA", "22": "PI",
      "23": "CE", "24": "RN", "25": "PB", "26": "PE", "27": "AL", "28": "SE", "29": "BA", "31": "MG", "32": "ES",
      "33": "RJ", "35": "SP", "41": "PR", "42": "SC", "43": "RS", "50": "MS", "51": "MT", "52": "GO", "53": "DF"}

GRUPOS = [
    {"id": "custo", "nome": "Custo da obra", "explica": "Quanto custa construir e quanto subiu: SINAPI, INCC e inflação."},
    {"id": "credito", "nome": "Crédito e juros", "explica": "Dinheiro para quem compra e para quem constrói: Selic, financiamento imobiliário e o juro cobrado."},
    {"id": "atividade", "nome": "Atividade", "explica": "Demanda real: material vendido nas lojas, insumos produzidos, PIB e confiança do setor."},
    {"id": "emprego", "nome": "Emprego", "explica": "Quantas pessoas trabalham na construção, com e sem carteira."},
    {"id": "imovel", "nome": "Imóveis", "explica": "Valor dos imóveis financiados no país."},
    {"id": "sul", "nome": "Sul: RS e SC", "explica": "Os estados da Construsul e da Construsul BC."},
]


# ------------------------------------------------------------------ leitura das fontes
def sgs_desde(serie, ano=2000, fx=None):
    """BC SGS em janelas de 8 anos (o BC limita algumas consultas a 10 anos)."""
    if fx:
        return json.load(open(os.path.join(fx, f"sgs_{serie}.json"), encoding="utf-8"))
    hoje, ini, linhas = date.today(), date(ano, 1, 1), []
    while ini <= hoje:
        fim = min(date(ini.year + 7, 12, 31), hoje)
        try:
            linhas += get(f"https://api.bcb.gov.br/dados/serie/bcdata.sgs.{serie}/dados?formato=json"
                          f"&dataInicial={ini:%d/%m/%Y}&dataFinal={fim:%d/%m/%Y}")
        except Exception as e:  # janela sem dado responde 404 em algumas séries
            if "404" not in str(e):
                raise
        ini = date(fim.year + 1, 1, 1)
    return linhas


def sidra(caminho, fx=None, nome=None):
    if fx:
        return json.load(open(os.path.join(fx, nome or caminho.replace("/", "_") + ".json"), encoding="utf-8"))
    return get(f"{SIDRA}/{caminho}")


def _dims(cab):
    """Descobre em qual dimensão D1..D9 está o lugar, a variável e o período (pelo nome do cabeçalho)."""
    d = {}
    for k in range(1, 10):
        rot = (cab.get(f"D{k}N") or "")
        if not rot:
            continue
        if rot.startswith("Variável"):
            d["var"] = k
        elif rot.startswith("Mês") or rot.startswith("Trimestre"):
            d["per"] = k
            d["tri"] = rot.strip() == "Trimestre"
        elif rot.startswith("Brasil") or rot.startswith("Unidade da Federação") or rot.startswith("Grande Região"):
            d.setdefault("terr", k)
    return d


def _periodo(cod, trimestral):
    """SIDRA: mês AAAAMM; trimestre AAAA0T (vira o último mês do trimestre); trimestre móvel AAAAMM."""
    if not cod or len(cod) != 6 or not cod.isdigit():
        return None
    a, x = int(cod[:4]), int(cod[4:])
    if trimestral:
        return f"{a:04d}-{x * 3:02d}" if 1 <= x <= 4 else None
    return f"{a:04d}-{x:02d}" if 1 <= x <= 12 else None


def ler_sidra(linhas):
    """-> {(territorio_codigo, variavel_codigo): {'AAAA-MM': valor}}"""
    if not linhas or len(linhas) < 2:
        return {}
    d = _dims(linhas[0])
    if "per" not in d or "var" not in d:
        raise ValueError("cabeçalho do SIDRA sem período ou variável")
    out = {}
    for r in linhas[1:]:
        try:
            v = float(r["V"])
        except (KeyError, ValueError, TypeError):
            continue  # "..", "-", "X": sem dado
        m = _periodo(r.get(f"D{d['per']}C"), d.get("tri"))
        if not m:
            continue
        t = r.get(f"D{d['terr']}C", "1") if "terr" in d else "1"
        out.setdefault((t, r.get(f"D{d['var']}C")), {})[m] = v
    return {k: dict(sorted(x.items())) for k, x in out.items()}


# ------------------------------------------------------------------ contas
def desde(s, m0):
    return {k: v for k, v in s.items() if k >= m0}


def soma12(s, div=1.0):
    ks, out = sorted(s), {}
    for i in range(11, len(ks)):
        out[ks[i]] = round(sum(s[k] for k in ks[i - 11:i + 1]) / div, 2)
    return out


def var12_nivel(s):
    out = {}
    for m, v in s.items():
        a = f"{int(m[:4]) - 1:04d}{m[4:]}"
        if a in s and s[a]:
            out[m] = round((v / s[a] - 1) * 100, 2)
    return out


def real(nominal, inflacao):
    """Taxa real: (1 + nominal) / (1 + inflação) - 1, as duas em %."""
    return {m: round(((1 + nominal[m] / 100) / (1 + inflacao[m] / 100) - 1) * 100, 2)
            for m in nominal if m in inflacao}


def escala(s, f, casas=2):
    return {k: round(v * f, casas) for k, v in s.items()}


# ------------------------------------------------------------------ catálogo
def coletar(fx=None):
    avisos = []

    def tenta(nome, fn):
        try:
            return fn()
        except Exception as e:
            avisos.append(f"{nome}: {e}")
            print(f"aviso: {nome} falhou: {e}", file=sys.stderr)
            return None

    S = {}  # id -> série pronta {'AAAA-MM': valor}

    # SINAPI (IBGE): Brasil, RS e SC, todas as variáveis de interesse, desde 1995 (antes do Real a moeda muda)
    sin = tenta("sinapi", lambda: ler_sidra(sidra("t/2296/n1/all/n3/42,43/v/48,2119,2120,1198/p/all", fx, "sidra_2296_hist.json"))) or {}
    for t, suf in (("1", "br"), ("43", "rs"), ("42", "sc")):
        S[f"sinapi_m2_{suf}"] = desde(sin.get((t, "48"), {}), "1995-01")
        S[f"sinapi_12m_{suf}"] = desde(sin.get((t, "1198"), {}), "1996-01")
    S["sinapi_mat_br"] = desde(sin.get(("1", "2119"), {}), "1995-01")
    S["sinapi_mo_br"] = desde(sin.get(("1", "2120"), {}), "1995-01")

    incc = tenta("incc", lambda: mensal_sgs(sgs_desde(7456, 1995, fx))) or {}
    S["incc_mes"] = incc
    S["incc_12m"] = acum12(incc) if incc else {}
    ipca12 = tenta("ipca", lambda: mensal_sgs(sgs_desde(13522, 1995, fx))) or {}
    S["ipca_12m"] = ipca12
    # Indicador CE: o custo da obra subiu quanto acima (ou abaixo) da inflação?
    S["custo_real"] = real(S["sinapi_12m_br"], ipca12) if ipca12 else {}

    S["selic"] = tenta("selic", lambda: mensal_sgs(sgs_desde(432, 2000, fx))) or {}
    conc = tenta("financiamento", lambda: mensal_sgs(sgs_desde(20704, 2011, fx))) or {}
    S["fin_mes"] = escala(conc, 1 / 1000)            # R$ milhões -> R$ bilhões
    S["fin_12m"] = soma12(conc, 1000)
    S["fin_var"] = var12x12(conc) if conc else {}
    S["fin_saldo"] = escala(tenta("saldo", lambda: mensal_sgs(sgs_desde(20612, 2011, fx))) or {}, 1 / 1000, 1)
    S["juro_fin"] = tenta("juro_fin", lambda: mensal_sgs(sgs_desde(20774, 2011, fx))) or {}
    S["juro_mercado"] = tenta("juro_mercado", lambda: mensal_sgs(sgs_desde(20772, 2011, fx))) or {}
    S["juro_regulado"] = tenta("juro_regulado", lambda: mensal_sgs(sgs_desde(20773, 2011, fx))) or {}
    # Indicador CE: juro real do financiamento (descontada a inflação dos últimos 12 meses)
    S["juro_real"] = real(S["juro_fin"], ipca12) if ipca12 else {}

    var = tenta("varejo", lambda: ler_sidra(sidra("t/8883/n1/all/n3/42,43/v/7170,11709,11711/p/all/c11046/56736/c85/2762",
                                                  fx, "sidra_8883_hist.json"))) or {}
    S["varejo_indice"] = var.get(("1", "7170"), {})
    S["varejo_ano"] = var.get(("1", "11709"), {})
    S["varejo_12m"] = var.get(("1", "11711"), {})
    S["varejo_12m_rs"] = var.get(("43", "11711"), {})
    S["varejo_12m_sc"] = var.get(("42", "11711"), {})

    ins = tenta("insumos", lambda: ler_sidra(sidra("t/8886/n1/all/v/12606,11602,11604/p/all", fx, "sidra_8886_hist.json"))) or {}
    S["insumos_indice"] = ins.get(("1", "12606"), {})
    S["insumos_12m"] = ins.get(("1", "11604"), {})

    pib = tenta("pib", lambda: ler_sidra(sidra("t/5932/n1/all/v/6561,6562/p/all/c11255/90694", fx, "sidra_5932.json"))) or {}
    S["pib_tri"] = pib.get(("1", "6561"), {})
    S["pib_4tri"] = pib.get(("1", "6562"), {})

    S["icst"] = tenta("icst", lambda: mensal_ipea(json.load(open(os.path.join(fx, "ipea_icst.json"), encoding="utf-8")) if fx else get(IPEA_ICST))) or {}

    oc = tenta("ocupados", lambda: ler_sidra(sidra("t/6323/n1/all/v/4090,8435/p/all/c888/47949", fx, "sidra_6323_hist.json"))) or {}
    S["ocupados"] = escala(oc.get(("1", "4090"), {}), 1 / 1000, 3)   # mil pessoas -> milhões
    S["ocupados_var"] = oc.get(("1", "8435"), {})

    iv = tenta("ivgr", lambda: mensal_sgs(sgs_desde(21340, 2001, fx))) or {}
    S["ivgr"] = iv
    S["ivgr_12m"] = var12_nivel(iv)

    # Mapa por estado: última leitura do SINAPI em todas as UFs + histórico do m² desde 2015
    ufs = tenta("sinapi_ufs", lambda: ler_sidra(sidra("t/2296/n3/all/v/48,2119,2120,1198/p/all", fx, "sidra_2296_ufs.json"))) or {}
    estados = montar_estados(ufs)
    return S, estados, avisos


def montar_estados(ufs):
    if not ufs:
        return None
    lista, hist, ref = [], {}, None
    for cod, sig in UF.items():
        m2 = ufs.get((cod, "48"), {})
        if not m2:
            continue
        ult = max(m2)
        ref = max(ref or ult, ult)
        lista.append({"uf": sig, "m2": round(m2[ult], 2), "mes": ult,
                      "mat": round(ufs.get((cod, "2119"), {}).get(ult, 0), 2) or None,
                      "mo": round(ufs.get((cod, "2120"), {}).get(ult, 0), 2) or None,
                      "var12": ufs.get((cod, "1198"), {}).get(ult)})
        hist[sig] = [[k, round(v, 2)] for k, v in m2.items() if k >= "2015-01"]
    lista.sort(key=lambda x: -x["m2"])
    return {"ref": ref, "lista": lista, "hist": hist}


# Cada série do catálogo: grupo, nome, unidade, casas, fonte, explicação. "ce": calculado pelo ConstruExpert.
CATALOGO = [
    ("sinapi_m2_br", "custo", "Custo do m² no Brasil", "R$/m²", 2, "IBGE · SINAPI (SIDRA 2296)", "Custo médio de construir 1 m² de um projeto residencial padrão, com material e mão de obra. Não inclui terreno, projeto, fundações especiais nem lucro do construtor."),
    ("sinapi_mat_br", "custo", "Custo do m²: parte do material", "R$/m²", 2, "IBGE · SINAPI (SIDRA 2296)", "Quanto do custo do m² é material."),
    ("sinapi_mo_br", "custo", "Custo do m²: parte da mão de obra", "R$/m²", 2, "IBGE · SINAPI (SIDRA 2296)", "Quanto do custo do m² é mão de obra."),
    ("sinapi_12m_br", "custo", "Custo do m² em 12 meses", "%", 2, "IBGE · SINAPI (SIDRA 2296)", "Quanto o custo do m² subiu em 12 meses no Brasil."),
    ("incc_12m", "custo", "INCC-M em 12 meses", "%", 2, "FGV IBRE via Banco Central (SGS 7456)", "Índice Nacional de Custo da Construção, acumulado em 12 meses. É o índice que corrige contratos de imóvel na planta."),
    ("incc_mes", "custo", "INCC-M no mês", "%", 2, "FGV IBRE via Banco Central (SGS 7456)", "Variação do INCC-M em cada mês."),
    ("ipca_12m", "custo", "IPCA em 12 meses", "%", 2, "IBGE via Banco Central (SGS 13522)", "Inflação oficial ao consumidor, para comparar com o custo da obra."),
    ("custo_real", "custo", "Custo da obra acima da inflação", "%", 2, "Cálculo ConstruExpert com SINAPI e IPCA", "Quanto o custo do m² subiu além da inflação em 12 meses. Positivo: construir ficou mais caro que o resto da economia."),
    ("selic", "credito", "Selic", "% a.a.", 2, "Banco Central (SGS 432)", "Juro básico da economia. Puxa o custo de todo crédito, inclusive o da obra e o do comprador."),
    ("juro_fin", "credito", "Juro do financiamento imobiliário", "% a.a.", 2, "Banco Central (SGS 20774)", "Taxa média das novas contratações de financiamento imobiliário para pessoas físicas, todas as linhas."),
    ("juro_mercado", "credito", "Juro do financiamento: taxas de mercado", "% a.a.", 2, "Banco Central (SGS 20772)", "Financiamentos com taxas de mercado (SFI e parte do SBPE)."),
    ("juro_regulado", "credito", "Juro do financiamento: taxas reguladas", "% a.a.", 2, "Banco Central (SGS 20773)", "Financiamentos com taxas reguladas (SFH, FGTS, Minha Casa Minha Vida)."),
    ("juro_real", "credito", "Juro real do financiamento", "% a.a.", 2, "Cálculo ConstruExpert com BC (SGS 20774) e IPCA", "Juro do financiamento imobiliário descontada a inflação dos últimos 12 meses: o custo de verdade para o comprador."),
    ("fin_mes", "credito", "Financiamento imobiliário no mês", "R$ bi", 2, "Banco Central (SGS 20704)", "Novos financiamentos imobiliários a pessoas físicas contratados no mês."),
    ("fin_12m", "credito", "Financiamento imobiliário em 12 meses", "R$ bi", 1, "Banco Central (SGS 20704)", "Soma dos novos financiamentos dos últimos 12 meses."),
    ("fin_var", "credito", "Financiamento: 12 meses contra os 12 anteriores", "%", 2, "Banco Central (SGS 20704)", "Crescimento do dinheiro novo para compra de imóvel."),
    ("fin_saldo", "credito", "Saldo do financiamento imobiliário", "R$ bi", 1, "Banco Central (SGS 20612)", "Tudo o que as famílias devem em financiamento imobiliário."),
    ("varejo_indice", "atividade", "Vendas de material de construção", "índice", 1, "IBGE · PMC (SIDRA 8883)", "Volume vendido pelo varejo de material de construção, com ajuste sazonal (2022 = 100)."),
    ("varejo_ano", "atividade", "Vendas de material: contra o mesmo mês do ano anterior", "%", 1, "IBGE · PMC (SIDRA 8883)", "Volume do mês contra o mesmo mês do ano anterior."),
    ("varejo_12m", "atividade", "Vendas de material em 12 meses", "%", 2, "IBGE · PMC (SIDRA 8883)", "Volume dos últimos 12 meses contra os 12 anteriores."),
    ("insumos_indice", "atividade", "Produção de insumos da construção", "índice", 1, "IBGE · PIM-PF (SIDRA 8886)", "Produção industrial de insumos típicos da construção civil (2022 = 100)."),
    ("insumos_12m", "atividade", "Produção de insumos em 12 meses", "%", 2, "IBGE · PIM-PF (SIDRA 8886)", "Produção dos últimos 12 meses contra os 12 anteriores."),
    ("pib_tri", "atividade", "PIB da construção no trimestre", "%", 1, "IBGE · Contas Nacionais (SIDRA 5932)", "Crescimento do PIB da construção contra o mesmo trimestre do ano anterior."),
    ("pib_4tri", "atividade", "PIB da construção em 4 trimestres", "%", 1, "IBGE · Contas Nacionais (SIDRA 5932)", "Crescimento acumulado em quatro trimestres."),
    ("icst", "atividade", "Confiança da construção (ICST)", "pts", 1, "FGV IBRE via Ipeadata", "Humor dos empresários da construção. Acima de 100, otimismo; abaixo, pessimismo."),
    ("ocupados", "emprego", "Pessoas trabalhando na construção", "milhões", 2, "IBGE · PNAD Contínua (SIDRA 6323)", "Ocupados na construção, com e sem carteira, em trimestres móveis."),
    ("ocupados_var", "emprego", "Ocupados na construção contra um ano antes", "%", 1, "IBGE · PNAD Contínua (SIDRA 6323)", "Variação contra o mesmo trimestre móvel do ano anterior."),
    ("ivgr", "imovel", "Valor dos imóveis financiados (IVG-R)", "índice", 1, "Banco Central (SGS 21340)", "Tendência de longo prazo do valor dos imóveis residenciais dados em garantia de financiamento (mar/2001 = 100)."),
    ("ivgr_12m", "imovel", "Valor dos imóveis em 12 meses", "%", 2, "Cálculo ConstruExpert com BC (SGS 21340)", "Quanto o valor dos imóveis financiados subiu em 12 meses."),
    ("sinapi_m2_rs", "sul", "Custo do m² no RS", "R$/m²", 2, "IBGE · SINAPI (SIDRA 2296)", "Custo médio do m² no Rio Grande do Sul."),
    ("sinapi_m2_sc", "sul", "Custo do m² em SC", "R$/m²", 2, "IBGE · SINAPI (SIDRA 2296)", "Custo médio do m² em Santa Catarina."),
    ("sinapi_12m_rs", "sul", "Custo do m² no RS em 12 meses", "%", 2, "IBGE · SINAPI (SIDRA 2296)", "Alta do custo do m² no RS em 12 meses."),
    ("sinapi_12m_sc", "sul", "Custo do m² em SC em 12 meses", "%", 2, "IBGE · SINAPI (SIDRA 2296)", "Alta do custo do m² em SC em 12 meses."),
    ("varejo_12m_rs", "sul", "Vendas de material no RS em 12 meses", "%", 2, "IBGE · PMC (SIDRA 8883)", "Volume vendido pelo varejo de material de construção no RS, 12 meses contra os 12 anteriores."),
    ("varejo_12m_sc", "sul", "Vendas de material em SC em 12 meses", "%", 2, "IBGE · PMC (SIDRA 8883)", "Volume vendido pelo varejo de material de construção em SC, 12 meses contra os 12 anteriores."),
]
TRIMESTRAIS = {"pib_tri", "pib_4tri"}
CALCULADOS_CE = {"custo_real", "juro_real", "ivgr_12m"}


def montar(S, estados, avisos):
    series = {}
    for sid, g, nome, un, casas, fonte, explica in CATALOGO:
        s = S.get(sid) or {}
        if not s:
            avisos.append(f"{sid}: sem dados")
            continue
        series[sid] = {"g": g, "n": nome, "u": un, "c": casas, "f": fonte, "e": explica,
                       "fr": "t" if sid in TRIMESTRAIS else "m", "ce": sid in CALCULADOS_CE,
                       "p": [[k, round(v, casas + 2)] for k, v in sorted(s.items())]}
    return {"gerado_em": datetime.now(timezone.utc).isoformat(timespec="minutes"),
            "grupos": GRUPOS, "series": series, "estados": estados, "avisos": avisos}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--fixtures")
    ap.add_argument("--saida", default="inteligencia/dados.json")
    a = ap.parse_args()
    S, estados, avisos = coletar(a.fixtures)
    d = montar(S, estados, avisos)
    if len(d["series"]) < 5:
        sys.exit(f"só {len(d['series'])} séries vieram; arquivo anterior mantido. Avisos: {avisos}")
    os.makedirs(os.path.dirname(os.path.abspath(a.saida)), exist_ok=True)
    with open(a.saida, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, separators=(",", ":"))
    print(f"ok: {len(d['series'])} séries · {len(estados['lista']) if estados else 0} estados · avisos: {len(avisos)}")
    for x in avisos:
        print("  aviso:", x)
