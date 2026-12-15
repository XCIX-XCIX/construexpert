/* Inteligência de Mercado ConstruExpert
   Lê inteligencia/dados.json (séries públicas da construção, gravadas pelo robô diário) e termometro/dados.json.
   Gráficos com TradingView Lightweight Charts (Apache 2.0, assets/vendor/lightweight-charts.js).
   Páginas: <body data-ie="visao|estudio|estados" data-base="caminho até /inteligencia/">. */
(function () {
  "use strict";
  var LWC = window.LightweightCharts;
  var CORES = ["#FF9F1C", "#6CB6FF", "#3fb950", "#d2a8ff"];
  var MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  var BODY = document.body;
  var BASE = BODY.getAttribute("data-base") || "./";
  var D = null, T = null;

  /* Camadas: aberto (isca) para todos; o resto grátis com cadastro na Escola (login por link mágico).
     A trava é de exibição: as séries são públicas. Visitante vê os últimos 5 anos. */
  var ABERTAS = { sinapi_m2_br: 1, sinapi_12m_br: 1, incc_12m: 1, ipca_12m: 1, custo_real: 1, selic: 1, juro_fin: 1, juro_real: 1,
    fin_12m: 1, varejo_12m: 1, icst: 1, ocupados: 1, ocupados_var: 1, sinapi_m2_rs: 1, sinapi_m2_sc: 1 };
  var LOGADO = (function () { try { return !!localStorage.getItem("ce-sessao"); } catch (e) { return false; } })();
  var LIMITE = 60;
  function aberta(id) { return LOGADO || !!ABERTAS[id]; }
  function linkEntrar() { return BASE + "../entrar/?volta=" + encodeURIComponent(location.pathname + location.search); }
  function trava(titulo, texto) {
    return '<div class="trava"><div class="trava-in"><span class="rotulo">Grátis com cadastro</span><b>' + esc(titulo) + "</b><p>" + esc(texto) +
      '</p><a class="btn btn-y btn-sm" href="' + linkEntrar() + '">Criar acesso grátis</a><a class="trava-entrar" href="' + linkEntrar() + '">Já tenho acesso: entrar</a></div></div>';
  }
  function corta(s) {
    if (LOGADO || !s || !s.p.length) return s;
    var fim = s.p[s.p.length - 1][0], a = +fim.slice(0, 4) - LIMITE / 12, de = a + fim.slice(4);
    var c = {}; for (var k in s) c[k] = s[k];
    c.p = s.p.filter(function (x) { return x[0] > de; });
    return c;
  }

  /* ------------------------------------------------------------ formatos */
  function num(v, c) {
    if (v == null || isNaN(v)) return "–";
    return Number(v).toLocaleString("pt-BR", { minimumFractionDigits: c, maximumFractionDigits: c });
  }
  function fmt(v, s) {
    if (v == null || isNaN(v)) return "–";
    var u = s.u, c = s.c;
    if (u === "R$/m²") return "R$ " + num(v, 2);
    if (u === "R$ bi") return "R$ " + num(v, c) + " bi";
    if (u === "%") return num(v, c) + "%";
    if (u === "% a.a.") return num(v, c) + "% a.a.";
    if (u === "milhões") return num(v, c) + " mi";
    if (u === "pts") return num(v, c) + " pts";
    return num(v, c);
  }
  function curto(v, s) { var t = fmt(v, s); return t.replace(" a.a.", ""); }
  function mesTxt(m, fr) {
    if (!m) return "";
    var a = m.slice(0, 4), mm = +m.slice(5, 7);
    if (fr === "t") return (mm / 3) + "º tri/" + a;
    return MESES[mm - 1] + "/" + a;
  }
  function tempo(m) { return m + "-01"; }
  function deTempo(t) {
    if (typeof t === "string") return t.slice(0, 7);
    if (t && t.year) return t.year + "-" + String(t.month).padStart(2, "0");
    var d = new Date(t * 1000); return d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0");
  }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  /* ------------------------------------------------------------ dados */
  function carregar() {
    var a = fetch(BASE + "dados.json", { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    var b = fetch(BASE + "../termometro/dados.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    return Promise.all([a, b]).then(function (x) { D = x[0]; T = x[1]; return D; });
  }
  function serie(id) { return D && D.series[id]; }
  function ultimo(s) { return s && s.p.length ? s.p[s.p.length - 1] : null; }
  function valorEm(s, m) { for (var i = s.p.length - 1; i >= 0; i--) if (s.p[i][0] === m) return s.p[i][1]; return null; }
  function anoAntes(m) { return (+m.slice(0, 4) - 1) + m.slice(4); }
  function media(p, n) {
    if (!n || n < 2) return p;
    var out = [], soma = 0;
    for (var i = 0; i < p.length; i++) {
      soma += p[i][1]; if (i >= n) soma -= p[i - n][1];
      if (i >= n - 1) out.push([p[i][0], soma / n]);
    }
    return out;
  }

  /* ------------------------------------------------------------ gráfico */
  function tickFmt(t, tipo) {
    var m = deTempo(t);
    if (tipo === 0) return m.slice(0, 4);
    return MESES[+m.slice(5, 7) - 1] + "/" + m.slice(2, 4);
  }
  function grafico(el, cfg) {
    el.innerHTML = "";
    var chart = LWC.createChart(el, {
      autoSize: true,
      layout: { background: { type: "solid", color: "transparent" }, textColor: "#a8a8a8", fontFamily: "Inter, system-ui, sans-serif", fontSize: 11, attributionLogo: true },
      grid: { vertLines: { color: "#1f1f1f" }, horzLines: { color: "#232323" } },
      rightPriceScale: { borderColor: "#2c2c2c", mode: cfg.log ? 1 : 0, scaleMargins: { top: 0.1, bottom: 0.08 } },
      leftPriceScale: { borderColor: "#2c2c2c", visible: false },
      timeScale: { borderColor: "#2c2c2c", tickMarkFormatter: tickFmt, fixLeftEdge: true, fixRightEdge: true, lockVisibleTimeRangeOnResize: true },
      crosshair: { mode: 0 },
      localization: { locale: "pt-BR", timeFormatter: function (t) { return mesTxt(deTempo(t)); } },
      handleScroll: cfg.interativo !== false ? { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false } : false,
      handleScale: cfg.interativo !== false ? { mouseWheel: !!cfg.roda, pinch: true, axisPressedMouseMove: true } : false
    });
    if (cfg.marca !== false && LWC.createTextWatermark) {
      LWC.createTextWatermark(chart.panes()[0], { horzAlign: "center", vertAlign: "center", lines: [{ text: "ConstruExpert", color: "rgba(255,159,28,0.07)", fontSize: 34, fontStyle: "800" }] });
    }
    var primeiraUn = null, usouEsq = false, objs = [];
    (cfg.series || []).forEach(function (it, i) {
      var s = it.s, cor = it.cor || CORES[i % CORES.length];
      var eixo = "right";
      if (primeiraUn === null) primeiraUn = s.u; else if (s.u !== primeiraUn) { eixo = "left"; usouEsq = true; }
      var pts = media(s.p, it.mm || 0);
      var tipo = it.tipo || "linha";
      var fmtp = { type: "custom", minMove: Math.pow(10, -(s.c + 1)), formatter: function (v) { return curto(v, s); } };
      var ser;
      if (tipo === "colunas") {
        ser = chart.addSeries(LWC.HistogramSeries, { priceScaleId: eixo, priceFormat: fmtp, lastValueVisible: true, priceLineVisible: false });
        ser.setData(pts.map(function (p) { return { time: tempo(p[0]), value: p[1], color: p[1] >= 0 ? (i ? "#6CB6FF" : "#FF9F1C") : (i ? "#3c6e99" : "#a35d10") }; }));
      } else if (tipo === "area") {
        ser = chart.addSeries(LWC.AreaSeries, { priceScaleId: eixo, priceFormat: fmtp, lineColor: cor, topColor: cor + "55", bottomColor: cor + "05", lineWidth: 2, priceLineVisible: false });
        ser.setData(pts.map(function (p) { return { time: tempo(p[0]), value: p[1] }; }));
      } else {
        ser = chart.addSeries(LWC.LineSeries, { priceScaleId: eixo, priceFormat: fmtp, color: cor, lineWidth: 2, lineStyle: eixo === "left" ? 2 : 0, priceLineVisible: false });
        ser.setData(pts.map(function (p) { return { time: tempo(p[0]), value: p[1] }; }));
      }
      if (it.zero) ser.createPriceLine({ price: 0, color: "#555", lineWidth: 1, lineStyle: 1, axisLabelVisible: false });
      if (it.linha != null) ser.createPriceLine({ price: it.linha, color: "#777", lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: it.linhaTit || "" });
      objs.push({ ser: ser, s: s, pts: pts, cor: tipo === "colunas" ? (i ? "#6CB6FF" : "#FF9F1C") : cor });
    });
    if (usouEsq) chart.applyOptions({ leftPriceScale: { visible: true, mode: 0 } });
    periodo(chart, objs, cfg.per);
    if (cfg.legenda) {
      chart.subscribeCrosshairMove(function (p) {
        var m = p && p.time ? deTempo(p.time) : null;
        cfg.legenda(objs.map(function (o) {
          var v = null;
          if (m) { for (var i = o.pts.length - 1; i >= 0; i--) if (o.pts[i][0] <= m) { if (o.pts[i][0] === m) v = o.pts[i][1]; break; } }
          var u = m && v != null ? [m, v] : o.pts[o.pts.length - 1];
          return { s: o.s, cor: o.cor, m: u ? u[0] : null, v: u ? u[1] : null };
        }));
      });
      cfg.legenda(objs.map(function (o) { var u = o.pts[o.pts.length - 1]; return { s: o.s, cor: o.cor, m: u && u[0], v: u && u[1] }; }));
    }
    return { chart: chart, objs: objs, periodo: function (n) { periodo(chart, objs, n); } };
  }
  function periodo(chart, objs, meses) {
    var fim = null, ini = null;
    objs.forEach(function (o) { if (o.pts.length) { var a = o.pts[0][0], b = o.pts[o.pts.length - 1][0]; if (!fim || b > fim) fim = b; if (!ini || a < ini) ini = a; } });
    if (!fim) return;
    if (!meses) { chart.timeScale().fitContent(); return; }
    var a = +fim.slice(0, 4), m = +fim.slice(5, 7) - meses;
    while (m < 1) { m += 12; a--; }
    var de = a + "-" + String(m).padStart(2, "0");
    if (de < ini) de = ini;
    try { chart.timeScale().setVisibleRange({ from: tempo(de), to: tempo(fim) }); } catch (e) { chart.timeScale().fitContent(); }
  }

  /* PNG com título, período, fonte e endereço */
  function baixarPNG(g, titulo, fonte) {
    var c = g.chart.takeScreenshot(), W = c.width, H = c.height, esc_ = W / c.clientWidth || 1;
    var cab = Math.round(64 * esc_), rod = Math.round(40 * esc_);
    var out = document.createElement("canvas"); out.width = W; out.height = H + cab + rod;
    var x = out.getContext("2d");
    x.fillStyle = "#0B0B0B"; x.fillRect(0, 0, out.width, out.height);
    x.drawImage(c, 0, cab);
    x.fillStyle = "#FF9F1C"; x.fillRect(0, 0, Math.round(6 * esc_), cab);
    x.fillStyle = "#ffffff"; x.font = "800 " + Math.round(20 * esc_) + "px Outfit, Inter, sans-serif";
    x.fillText(titulo, Math.round(20 * esc_), Math.round(30 * esc_));
    x.fillStyle = "#a8a8a8"; x.font = "500 " + Math.round(12 * esc_) + "px Inter, sans-serif";
    x.fillText("Inteligência de Mercado ConstruExpert", Math.round(20 * esc_), Math.round(52 * esc_));
    x.fillText("Fonte: " + fonte + " · Gráfico: TradingView Lightweight Charts", Math.round(20 * esc_), H + cab + Math.round(25 * esc_));
    x.fillStyle = "#FF9F1C"; x.textAlign = "right";
    x.fillText("construexpert.org/inteligencia", W - Math.round(16 * esc_), H + cab + Math.round(25 * esc_));
    var a = document.createElement("a");
    a.download = "construexpert-" + titulo.toLowerCase().normalize("NFD").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") + ".png";
    a.href = out.toDataURL("image/png"); a.click();
  }

  function spark(s, n) {
    var p = s.p.slice(-(n || 36)); if (p.length < 2) return "";
    var vs = p.map(function (x) { return x[1]; }), lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs), r = hi - lo || 1;
    var pts = p.map(function (x, i) { return (i / (p.length - 1) * 100).toFixed(1) + "," + (34 - (x[1] - lo) / r * 30).toFixed(1); }).join(" ");
    return '<svg viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden="true"><polyline points="' + pts + '" fill="none" stroke="#FF9F1C" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>';
  }

  /* ------------------------------------------------------------ cartão de gráfico (painéis) */
  var PERIODOS = [[24, "2A"], [60, "5A"], [120, "10A"], [0, "Tudo"]];
  function cartao(alvo, def) {
    var bloq = def.s.some(function (id) { return serie(id) && !aberta(id); });
    var ss = def.s.map(serie).filter(Boolean).map(corta);
    if (!ss.length) return;
    var perPadrao = def.per != null ? def.per : 120;
    if (!LOGADO && (perPadrao === 0 || perPadrao > LIMITE)) perPadrao = LIMITE;
    var el = document.createElement("article"); el.className = "gcard";
    var fontes = ss.map(function (s) { return s.f; }).filter(function (f, i, a) { return a.indexOf(f) === i; }).join(" · ");
    var abrir = "graficos/?m=" + def.s[0] + (def.s[1] ? "&cmp=" + def.s[1] : "");
    el.innerHTML = '<div class="gcard-top"><h3>' + esc(def.t) + (ss.some(function (s) { return s.ce; }) ? ' <span class="chip-ce">ConstruExpert</span>' : "") + '</h3>' +
      '<div class="barra">' + PERIODOS.map(function (p) {
        if (!LOGADO && (p[0] === 0 || p[0] > LIMITE)) return '<a class="bt cad" href="' + linkEntrar() + '" title="Histórico completo: grátis com cadastro">' + p[1] + " 🔒</a>";
        return '<button type="button" data-per="' + p[0] + '" aria-pressed="' + (p[0] === perPadrao) + '">' + p[1] + "</button>"; }).join("") +
      '<span class="sep"></span><a class="bt" href="' + abrir + '" title="Abrir no estúdio de gráficos">Abrir</a><button type="button" data-png title="Baixar imagem">PNG</button></div></div><div class="g-leg"></div>' +
      '<div class="gbox"></div><p class="g-fonte">Fonte: ' + esc(fontes) + "</p>";
    alvo.appendChild(el);
    var leg = el.querySelector(".g-leg");
    var g = grafico(el.querySelector(".gbox"), {
      per: perPadrao, interativo: !bloq,
      series: ss.map(function (s, i) { return { s: s, tipo: (def.tipos && def.tipos[i]) || def.tipo || "linha", zero: def.zero, linha: def.linha, linhaTit: def.linhaTit }; }),
      legenda: function (it) {
        leg.innerHTML = it.map(function (x) { return '<span><i style="background:' + x.cor + '"></i>' + esc(x.s.n) + ": <b>" + fmt(x.v, x.s) + "</b> " + mesTxt(x.m, x.s.fr) + "</span>"; }).join("");
      }
    });
    el.querySelectorAll("[data-per]").forEach(function (b) {
      b.addEventListener("click", function () {
        el.querySelectorAll("[data-per]").forEach(function (x) { x.setAttribute("aria-pressed", x === b); });
        g.periodo(+b.getAttribute("data-per"));
      });
    });
    el.querySelector("[data-png]").addEventListener("click", function () { if (!LOGADO) { location.href = linkEntrar(); return; } baixarPNG(g, def.t, fontes); });
    if (bloq) { el.classList.add("bloq"); el.insertAdjacentHTML("beforeend", trava(def.t, "Crie seu acesso grátis na Escola ConstruExpert para ver este gráfico e o histórico completo das 35 séries.")); }
  }

  var PAINEIS = {
    custo: [
      { t: "Custo do m² no Brasil: material e mão de obra", s: ["sinapi_m2_br", "sinapi_mat_br", "sinapi_mo_br"] },
      { t: "Custo do m² contra a inflação, em 12 meses", s: ["sinapi_12m_br", "ipca_12m"], zero: true },
      { t: "INCC-M em 12 meses", s: ["incc_12m"], tipo: "area" },
      { t: "Custo da obra acima da inflação", s: ["custo_real"], tipo: "colunas" }
    ],
    credito: [
      { t: "Juro do financiamento imobiliário e Selic", s: ["juro_fin", "selic"] },
      { t: "Juro real do financiamento", s: ["juro_real"], tipo: "colunas" },
      { t: "Financiamento imobiliário contratado em 12 meses", s: ["fin_12m"], tipo: "area" },
      { t: "Financiamento: 12 meses contra os 12 anteriores", s: ["fin_var"], tipo: "colunas" }
    ],
    atividade: [
      { t: "Vendas de material de construção (volume)", s: ["varejo_indice"], tipo: "area" },
      { t: "Vendas de material e produção de insumos em 12 meses", s: ["varejo_12m", "insumos_12m"], zero: true },
      { t: "PIB da construção", s: ["pib_tri"], tipo: "colunas", per: 0 },
      { t: "Confiança da construção (ICST)", s: ["icst"], linha: 100, linhaTit: "neutro" }
    ],
    emprego: [
      { t: "Pessoas trabalhando na construção", s: ["ocupados"], tipo: "area", per: 0 },
      { t: "Ocupados contra um ano antes", s: ["ocupados_var"], tipo: "colunas", per: 0 }
    ],
    imovel: [
      { t: "Valor dos imóveis e custo da obra, em 12 meses", s: ["ivgr_12m", "sinapi_12m_br"], zero: true },
      { t: "Valor dos imóveis financiados (IVG-R)", s: ["ivgr"], tipo: "area", per: 0 }
    ],
    sul: [
      { t: "Custo do m²: RS, SC e Brasil", s: ["sinapi_m2_rs", "sinapi_m2_sc", "sinapi_m2_br"] },
      { t: "Custo do m² em 12 meses: RS e SC", s: ["sinapi_12m_rs", "sinapi_12m_sc"] },
      { t: "Vendas de material em 12 meses: RS e SC", s: ["varejo_12m_rs", "varejo_12m_sc"], zero: true }
    ]
  };

  /* ------------------------------------------------------------ visão geral */
  function kpi(id, nome, det, link) {
    var s = serie(id); if (!s) return "";
    var u = ultimo(s), a = valorEm(s, anoAntes(u[0]));
    var d = det ? det(s, u, a) : "";
    return '<a class="kpi" href="' + (link || "graficos/?m=" + id) + '"><span class="k-nome">' + esc(nome) + (s.ce ? ' <span class="chip-ce">CE</span>' : "") + '</span><span class="k-val">' + fmt(u[1], s) + '</span><span class="k-det">' + mesTxt(u[0], s.fr) + (d ? " · " + d : "") + "</span>" + spark(s) + "</a>";
  }
  function difPP(s, u, a) { if (a == null) return ""; var x = u[1] - a; return '<b class="' + (x >= 0 ? "sobe" : "desce") + '">' + (x >= 0 ? "+" : "") + num(x, 1) + " p.p.</b> em 1 ano"; }
  function difPct(s, u, a) { if (!a) return ""; var x = (u[1] / a - 1) * 100; return '<b class="' + (x >= 0 ? "sobe" : "desce") + '">' + (x >= 0 ? "+" : "") + num(x, 1) + "%</b> em 1 ano"; }

  function visao() {
    var k = document.getElementById("kpis"), html = "";
    if (T && T.termometro != null) {
      var cl = T.faixa === "Verde" ? "faixa-g" : T.faixa === "Amarelo" ? "faixa-a" : "faixa-v";
      var hs = { u: "pts", c: 0, p: (T.historico || []).map(function (h) { return [h[0], h[1]]; }) };
      html += '<a class="kpi" href="../termometro/"><span class="k-nome">Termômetro da construção</span><span class="k-val"><span class="' + cl + '">' + num(T.termometro, 0) + '</span>/100</span><span class="k-det">' + esc(T.faixa || "") + " · " + mesTxt(T.mes_ref) + "</span>" + spark(hs, 36) + "</a>";
    }
    html += kpi("sinapi_m2_br", "Custo do m² no Brasil", difPct);
    html += kpi("custo_real", "Custo da obra acima da inflação (12 meses)", difPP);
    html += kpi("incc_12m", "INCC-M em 12 meses", difPP);
    html += kpi("juro_fin", "Juro do financiamento imobiliário", difPP);
    html += kpi("fin_12m", "Financiamento imobiliário em 12 meses", difPct);
    html += kpi("varejo_12m", "Vendas de material em 12 meses", difPP);
    html += kpi("ocupados", "Pessoas trabalhando na construção", difPct);
    k.innerHTML = html;
    leitura();
    D.grupos.forEach(function (g) {
      var alvo = document.getElementById("p-" + g.id); if (!alvo) return;
      (PAINEIS[g.id] || []).forEach(function (def) { cartao(alvo, def); });
    });
    atualizado();
  }

  function leitura() {
    var el = document.getElementById("leitura"); if (!el) return;
    var out = [];
    var m2 = serie("sinapi_m2_br"), s12 = serie("sinapi_12m_br"), ip = serie("ipca_12m");
    if (m2 && s12) {
      var u = ultimo(m2), v12 = valorEm(s12, u[0]), ipc = ip && valorEm(ip, u[0]);
      out.push("Construir 1 m² no Brasil custou " + fmt(u[1], m2) + " em " + mesTxt(u[0]) + (v12 != null ? ", " + num(v12, 1) + "% a mais que um ano antes" : "") +
        (ipc != null ? (v12 > ipc ? ". O custo subiu mais que a inflação, que foi de " : ". O custo subiu menos que a inflação, que foi de ") + num(ipc, 1) + "%." : "."));
    }
    var jf = serie("juro_fin"), jr = serie("juro_real");
    if (jf) {
      var uj = ultimo(jf), ur = jr && valorEm(jr, uj[0]);
      out.push("Quem financia um imóvel pagou em média " + fmt(uj[1], jf) + " em " + mesTxt(uj[0]) + (ur != null ? ", ou " + num(ur, 1) + "% ao ano acima da inflação." : "."));
    }
    var vj = serie("varejo_12m"), oc = serie("ocupados_var");
    if (vj) {
      var uv = ultimo(vj);
      out.push("As lojas de material de construção venderam " + (uv[1] >= 0 ? num(uv[1], 1) + "% a mais" : num(-uv[1], 1) + "% a menos") + " nos 12 meses até " + mesTxt(uv[0]) + " do que nos 12 anteriores" +
        (oc ? (function () { var uo = ultimo(oc); return ", e o número de pessoas trabalhando na construção " + (uo[1] >= 0 ? "subiu " : "caiu ") + num(Math.abs(uo[1]), 1) + "% em um ano (" + mesTxt(uo[0]) + ")."; })() : "."));
    }
    var rs = serie("sinapi_m2_rs"), sc = serie("sinapi_m2_sc");
    if (rs && sc) {
      var ur_ = ultimo(rs), us = ultimo(sc);
      out.push("No Sul, o m² custa " + fmt(ur_[1], rs) + " no RS e " + fmt(us[1], sc) + " em SC (" + mesTxt(ur_[0]) + ").");
    }
    el.innerHTML = '<p class="rotulo">Leitura do mês · gerada dos números, sem opinião</p>' + out.map(function (t) { return "<p>" + esc(t) + "</p>"; }).join("");
  }

  function atualizado() {
    document.querySelectorAll("[data-atualizado]").forEach(function (e) {
      e.innerHTML = "Dados buscados nas fontes oficiais em <b>" + new Date(D.gerado_em).toLocaleDateString("pt-BR") + "</b> · " + Object.keys(D.series).length + " séries";
    });
  }

  /* ------------------------------------------------------------ estúdio de gráficos */
  function estudio() {
    var q = new URLSearchParams(location.search);
    var st = { m: q.get("m"), cmp: q.get("cmp") || "", per: q.has("per") ? +q.get("per") : 120, log: q.get("esc") === "log", est: q.get("est") || "", mm: +(q.get("mm") || 0), tab: false };
    if (!serie(st.m)) st.m = "sinapi_m2_br";
    var lista = document.getElementById("lista-series"), busca = document.getElementById("busca");
    function montarLista(f) {
      f = (f || "").toLowerCase();
      lista.innerHTML = D.grupos.map(function (g) {
        var its = Object.keys(D.series).filter(function (id) { var s = D.series[id]; return s.g === g.id && (!f || (s.n + " " + s.f).toLowerCase().indexOf(f) >= 0); });
        if (!its.length) return "";
        return "<h4>" + esc(g.nome) + "</h4>" + its.map(function (id) { return '<button type="button" data-id="' + id + '"' + (id === st.m ? ' aria-current="true"' : "") + ">" + esc(D.series[id].n) + (D.series[id].ce ? ' <span class="chip-ce">CE</span>' : "") + (aberta(id) ? "" : ' <span class="cad" title="Grátis com cadastro">🔒</span>') + "</button>"; }).join("");
      }).join("") || '<p class="carregando">Nada encontrado.</p>';
    }
    montarLista();
    busca.addEventListener("input", function () { montarLista(busca.value); });
    document.addEventListener("keydown", function (e) { if (e.key === "/" && document.activeElement !== busca) { e.preventDefault(); busca.focus(); } });
    lista.addEventListener("click", function (e) {
      var b = e.target.closest("button[data-id]"); if (!b) return;
      st.m = b.getAttribute("data-id"); if (st.cmp === st.m) st.cmp = "";
      document.querySelector(".estudio").classList.remove("lista-aberta");
      montarLista(busca.value); desenhar(); window.scrollTo({ top: 0, behavior: "smooth" });
    });
    var sel = document.getElementById("cmp");
    sel.innerHTML = '<option value="">Comparar com…</option>' + D.grupos.map(function (g) {
      return '<optgroup label="' + esc(g.nome) + '">' + Object.keys(D.series).filter(function (id) { return D.series[id].g === g.id; }).map(function (id) { return '<option value="' + id + '">' + esc(D.series[id].n) + "</option>"; }).join("") + "</optgroup>";
    }).join("");
    sel.addEventListener("change", function () { st.cmp = sel.value; desenhar(); });
    document.querySelectorAll("[data-op]").forEach(function (b) {
      b.addEventListener("click", function () {
        var op = b.getAttribute("data-op"), v = b.getAttribute("data-v");
        if (op === "per" && !LOGADO && (+v === 0 || +v > LIMITE)) { location.href = linkEntrar(); return; }
        if (op === "per") st.per = +v; else if (op === "esc") st.log = v === "log"; else if (op === "est") st.est = v; else if (op === "mm") st.mm = +v;
        desenhar();
      });
    });
    document.getElementById("tab").addEventListener("click", function () { if (!LOGADO) { location.href = linkEntrar(); return; } st.tab = !st.tab; desenhar(); });
    document.getElementById("png").addEventListener("click", function () { if (!LOGADO) { location.href = linkEntrar(); return; } var s = serie(st.m); baixarPNG(g, s.n + (st.cmp ? " × " + serie(st.cmp).n : ""), s.f + (st.cmp && serie(st.cmp).f !== s.f ? " · " + serie(st.cmp).f : "")); });
    document.getElementById("abrir-lista").addEventListener("click", function () { document.querySelector(".estudio").classList.toggle("lista-aberta"); });
    var g = null;
    function desenhar() {
      var s = corta(serie(st.m)), c = st.cmp && corta(serie(st.cmp));
      if (!LOGADO && (st.per === 0 || st.per > LIMITE)) st.per = LIMITE;
      var bloq = !aberta(st.m) || (st.cmp && !aberta(st.cmp));
      sel.value = st.cmp || "";
      var padrao = /12m|_var|tri|real|ano/.test(st.m) && s.u === "%" ? "colunas" : "linha";
      var est = st.est || padrao;
      document.querySelectorAll("[data-op]").forEach(function (b) {
        var op = b.getAttribute("data-op"), v = b.getAttribute("data-v");
        var on = (op === "per" && +v === st.per) || (op === "esc" && (v === "log") === st.log) || (op === "est" && v === est) || (op === "mm" && +v === st.mm);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
      document.title = s.n + " · Inteligência de Mercado ConstruExpert";
      document.getElementById("p-titulo").innerHTML = esc(s.n) + (s.ce ? ' <span class="chip-ce">Indicador ConstruExpert</span>' : "");
      document.getElementById("p-exp").textContent = s.e;
      var u = ultimo(s), ant = s.p.length > 1 ? s.p[s.p.length - 2] : null, a = valorEm(s, anoAntes(u[0]));
      var nivel = s.u !== "%" && s.u !== "% a.a.";
      var nums = '<div><small>Último dado</small><b>' + fmt(u[1], s) + "</b><small>" + mesTxt(u[0], s.fr) + "</small></div>";
      if (ant) nums += "<div><small>Leitura anterior</small><b>" + fmt(ant[1], s) + "</b><small>" + mesTxt(ant[0], s.fr) + "</small></div>";
      if (a != null) nums += "<div><small>Um ano antes</small><b>" + fmt(a, s) + "</b><small>" + (nivel && a ? (u[1] >= a ? "+" : "") + num((u[1] / a - 1) * 100, 1) + "% em 1 ano" : (u[1] - a >= 0 ? "+" : "") + num(u[1] - a, 2) + " p.p. em 1 ano") + "</small></div>";
      nums += "<div><small>Histórico desde</small><b>" + mesTxt(s.p[0][0], s.fr) + "</b><small>" + s.p.length + " leituras</small></div>";
      document.getElementById("p-nums").innerHTML = bloq ? "" : nums;
      document.getElementById("p-fonte").textContent = "Fonte: " + s.f + (c && c.f !== s.f ? " · " + c.f : "") + ". Gráfico: TradingView Lightweight Charts.";
      var leg = document.getElementById("p-leg");
      var caixa = document.getElementById("gbox");
      g = grafico(caixa, {
        per: st.per, log: st.log, roda: true, interativo: !bloq,
        series: [{ s: s, tipo: est, mm: st.mm, zero: s.u === "%" }].concat(c ? [{ s: c, tipo: "linha", mm: st.mm }] : []),
        legenda: function (it) { leg.innerHTML = it.map(function (x) { return '<span><i style="background:' + x.cor + '"></i>' + esc(x.s.n) + (st.mm ? " (média " + st.mm + "m)" : "") + ": <b>" + fmt(x.v, x.s) + "</b> " + mesTxt(x.m, x.s.fr) + "</span>"; }).join(""); }
      });
      if (bloq) caixa.insertAdjacentHTML("beforeend", trava(s.n, "Esta série é grátis com cadastro. Com o acesso você vê as 35 séries, o histórico completo, a tabela e baixa os gráficos."));
      var tb = document.getElementById("tabela");
      tb.hidden = !st.tab || bloq;
      document.getElementById("tab").setAttribute("aria-pressed", st.tab ? "true" : "false");
      if (st.tab) {
        var linhas = s.p.slice().reverse();
        tb.innerHTML = "<table><thead><tr><th>Mês</th><th>" + esc(s.n) + "</th>" + (c ? "<th>" + esc(c.n) + "</th>" : "") + "</tr></thead><tbody>" +
          linhas.map(function (p) { return "<tr><td>" + mesTxt(p[0], s.fr) + "</td><td>" + fmt(p[1], s) + "</td>" + (c ? "<td>" + fmt(valorEm(c, p[0]), c) + "</td>" : "") + "</tr>"; }).join("") + "</tbody></table>";
      }
      var p = new URLSearchParams(); p.set("m", st.m); if (st.cmp) p.set("cmp", st.cmp); if (st.per !== 120) p.set("per", st.per);
      if (st.log) p.set("esc", "log"); if (st.est) p.set("est", st.est); if (st.mm) p.set("mm", st.mm);
      history.replaceState(null, "", "?" + p.toString());
    }
    desenhar();
    atualizado();
  }

  /* ------------------------------------------------------------ custo por estado */
  var NOMES = { AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia", CE: "Ceará", DF: "Distrito Federal", ES: "Espírito Santo", GO: "Goiás", MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul", MG: "Minas Gerais", PA: "Pará", PB: "Paraíba", PR: "Paraná", PE: "Pernambuco", PI: "Piauí", RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RS: "Rio Grande do Sul", RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina", SP: "São Paulo", SE: "Sergipe", TO: "Tocantins" };
  var PREP = { BA: "na", PB: "na", AL: "em", GO: "em", MG: "em", PE: "em", RO: "em", RR: "em", SC: "em", SP: "em", SE: "em" };
  function noUF(uf, sigla) { return (PREP[uf] || "no") + " " + (sigla ? uf : NOMES[uf]); }
  function estados() {
    var E = D.estados; if (!E) { document.getElementById("uf-app").innerHTML = '<p class="carregando">O custo por estado ainda não foi carregado.</p>'; return; }
    var q = new URLSearchParams(location.search);
    var st = { uf: (q.get("uf") || "RS").toUpperCase(), area: +(q.get("area") || 70) };
    if (!E.lista.some(function (x) { return x.uf === st.uf; })) st.uf = E.lista[0].uf;
    var sel = document.getElementById("uf"), inp = document.getElementById("area");
    sel.innerHTML = E.lista.slice().sort(function (a, b) { return NOMES[a.uf] > NOMES[b.uf] ? 1 : -1; }).map(function (x) { return '<option value="' + x.uf + '">' + NOMES[x.uf] + "</option>"; }).join("");
    sel.value = st.uf; inp.value = st.area;
    sel.addEventListener("change", function () { st.uf = sel.value; calc(); });
    inp.addEventListener("input", function () { var v = +inp.value; if (v > 0 && v < 5000) { st.area = v; calc(true); } });
    document.querySelectorAll(".areas button").forEach(function (b) { b.addEventListener("click", function () { st.area = +b.getAttribute("data-a"); inp.value = st.area; calc(); }); });
    var br = serie("sinapi_m2_br"), ubr = br && ultimo(br);
    var max = E.lista[0].m2;
    document.getElementById("ranking").innerHTML = '<div class="rk rk-cab"><span>UF</span><span>Custo do m²</span><span>R$/m²</span><span>12 meses</span></div>' +
      E.lista.map(function (x, i) { return '<div class="rk" data-uf="' + x.uf + '" title="' + NOMES[x.uf] + '"><span>' + (i + 1) + "º " + x.uf + '</span><div class="b" style="width:' + (x.m2 / max * 100).toFixed(1) + '%"></div><span>R$ ' + num(x.m2, 2) + "</span><span>" + (x.var12 != null ? num(x.var12, 1) + "%" : "–") + "</span></div>"; }).join("");
    document.getElementById("ranking").addEventListener("click", function (e) { var r = e.target.closest("[data-uf]"); if (r) { st.uf = r.getAttribute("data-uf"); sel.value = st.uf; calc(); document.getElementById("uf-app").scrollIntoView({ behavior: "smooth" }); } });
    var g = null;
    function calc(semGrafico) {
      var x = E.lista.filter(function (y) { return y.uf === st.uf; })[0];
      document.querySelectorAll(".areas button").forEach(function (b) { b.setAttribute("aria-pressed", +b.getAttribute("data-a") === st.area ? "true" : "false"); });
      var tot = x.m2 * st.area, pos = E.lista.indexOf(x) + 1;
      document.getElementById("res").innerHTML =
        '<div class="res-total"><p>Construir uma casa de <b>' + num(st.area, 0) + " m²</b> " + noUF(x.uf) + " custa cerca de</p>" +
        '<p class="v">R$ ' + num(tot, 0) + "</p><p>em material e mão de obra, pelo SINAPI de " + mesTxt(x.mes) + ".</p>" +
        (LOGADO ? '<div class="partes"><div>Material<b>R$ ' + num((x.mat || 0) * st.area, 0) + '</b></div><div>Mão de obra<b>R$ ' + num((x.mo || 0) * st.area, 0) + "</b></div></div>"
          : '<p class="partes-cad">Quanto disso é material e quanto é mão de obra: <a href="' + linkEntrar() + '">grátis com cadastro</a>.</p>') + "</div>" +
        '<div class="res-lado"><div class="linha"><span>Custo do m² ' + noUF(x.uf, true) + "</span><b>R$ " + num(x.m2, 2) + "</b></div>" +
        (ubr ? '<div class="linha"><span>Custo do m² no Brasil</span><b>R$ ' + num(ubr[1], 2) + "</b></div>" : "") +
        (ubr ? '<div class="linha"><span>' + x.uf + " contra o Brasil</span><b>" + (x.m2 >= ubr[1] ? "+" : "") + num((x.m2 / ubr[1] - 1) * 100, 1) + "%</b></div>" : "") +
        '<div class="linha"><span>Alta em 12 meses</span><b>' + (x.var12 != null ? num(x.var12, 1) + "%" : "–") + "</b></div>" +
        '<div class="linha"><span>Posição entre os 27</span><b>' + pos + "º mais caro</b></div></div>";
      document.querySelectorAll(".rk[data-uf]").forEach(function (r) { r.classList.toggle("sel", r.getAttribute("data-uf") === st.uf); });
      history.replaceState(null, "", "?uf=" + st.uf + "&area=" + st.area);
      document.getElementById("t-hist").textContent = "Custo do m² " + noUF(x.uf) + " e no Brasil";
      if (semGrafico && g) return;
      var h = corta({ n: "Custo do m² " + noUF(x.uf, true), u: "R$/m²", c: 2, fr: "m", p: E.hist[x.uf] || [] });
      var leg = document.getElementById("leg-hist");
      g = grafico(document.getElementById("gbox-uf"), {
        per: 0, series: [{ s: h, tipo: "linha" }].concat(br ? [{ s: corta({ n: "Brasil", u: "R$/m²", c: 2, fr: "m", p: br.p.filter(function (p) { return p[0] >= "2015-01"; }) }), tipo: "linha" }] : []),
        legenda: function (it) { leg.innerHTML = it.map(function (y) { return '<span><i style="background:' + y.cor + '"></i>' + esc(y.s.n) + ": <b>" + fmt(y.v, y.s) + "</b> " + mesTxt(y.m) + "</span>"; }).join(""); }
      });
    }
    calc();
    if (!LOGADO) {
      var rk = document.getElementById("ranking"); rk.classList.add("bloq-rk");
      rk.insertAdjacentHTML("beforeend", trava("Ranking dos 27 estados", "Veja o custo do m² de todos os estados, a alta em 12 meses e o histórico desde 2015."));
      document.getElementById("t-rk-hist").textContent = "Últimos 5 anos";
    }
    document.getElementById("png-uf").addEventListener("click", function () { if (!LOGADO) { location.href = linkEntrar(); return; } baixarPNG(g, document.getElementById("t-hist").textContent, "IBGE · SINAPI"); });
    atualizado();
  }

  /* ------------------------------------------------------------ início */
  var pag = BODY.getAttribute("data-ie");
  carregar().then(function () {
    if (pag === "visao") visao(); else if (pag === "estudio") estudio(); else if (pag === "estados") estados();
  }).catch(function (e) {
    document.querySelectorAll("[data-falha]").forEach(function (el) { el.innerHTML = '<p class="carregando">Os dados não carregaram agora (' + esc(e.message || e) + "). Tente de novo em instantes.</p>"; });
  });
})();
