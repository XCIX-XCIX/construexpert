/* Relatório do patrocinador (/admin/patrocinador/?p=<id>&de=AAAA-MM-DD&ate=AAAA-MM-DD).
   Só o fundador gera (admin_relatorio_patrocinador confere o papel no servidor).
   Só números somados: nenhum nome, e-mail ou telefone aparece aqui. "Salvar em PDF" usa a impressão do navegador. */
(function(){
  "use strict";
  var CE = window.CE, el = CE.el, raiz = document.getElementById("rel");
  if(!CE.configurado()){ CE.avisoNaoConfigurado(raiz); return; }

  var MESES = ["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
  var ROTULOS_UF = {nao_informado:"Não informado", outros:"Outros (grupos pequenos)"};
  var ERROS = {sem_permissao:"Só o fundador e a equipe de marketing geram relatórios de patrocinador.", patrocinador_nao_encontrado:"Marca não encontrada.",
               periodo_invalido:"A data inicial precisa ser antes da final.", periodo_longo:"Escolha um período de até 3 anos."};

  function q(n){ return new URLSearchParams(location.search).get(n) || ""; }
  function n(v){ return Number(v || 0).toLocaleString("pt-BR"); }
  function pct(a, b){ return b ? Math.round(100 * a / b) + "%" : "–"; }
  function dataBR(iso){ return iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "–"; }
  function iso(d){ return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function mesCurto(m){ var p = m.split("-"); return MESES[+p[1] - 1] + "/" + p[0].slice(2); }
  function msgErro(e){ var c = (e && (e.codigo || e.message)) || ""; for(var k in ERROS) if(c.indexOf(k) >= 0) return ERROS[k]; return "Não foi possível gerar o relatório: " + c; }
  function rotuloPerfil(k){ return CE.PERFIS[k] || k; }
  function rotuloUf(k){ return ROTULOS_UF[k] || k; }

  /* períodos prontos */
  function atalhos(){
    var h = new Date(), y = h.getFullYear(), m = h.getMonth();
    return [
      ["Este mês", iso(new Date(y, m, 1)), iso(h)],
      ["Mês passado", iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))],
      ["Últimos 90 dias", iso(new Date(y, m, h.getDate() - 89)), iso(h)],
      ["Trimestre passado", iso(new Date(y, Math.floor(m / 3) * 3 - 3, 1)), iso(new Date(y, Math.floor(m / 3) * 3, 0))],
      ["Este ano", iso(new Date(y, 0, 1)), iso(h)]
    ];
  }

  /* ---------- peças do relatório ---------- */
  function kpi(valor, rotulo, nota){ return el("div", {class:"rp-kpi"}, [el("b", {text:valor}), el("span", {text:rotulo}), nota ? el("small", {text:nota}) : null]); }

  function colunas(titulo, meses, campo){
    var max = Math.max.apply(null, meses.map(function(x){ return x[campo]; }).concat([1]));
    return el("div", {class:"rp-graf"}, [
      el("h3", {text:titulo}),
      el("div", {class:"rp-cols", role:"img", "aria-label":titulo + ": " + meses.map(function(x){ return mesCurto(x.mes) + " " + x[campo]; }).join(", ")},
        meses.map(function(x){
          var v = x[campo];
          return el("div", {class:"rp-col", title:mesCurto(x.mes) + ": " + n(v)}, [
            el("em", {text:n(v)}),
            el("i", {style:"height:" + (v ? Math.max(2, Math.round(96 * v / max)) : 0) + "px"})
          ]);
        })),
      el("div", {class:"rp-eixo", "aria-hidden":"true"}, meses.map(function(x){ return el("span", {text:mesCurto(x.mes)}); }))
    ]);
  }

  function barras(lista, rotulo, campo, extra){
    campo = campo || "inscritos";
    if(!lista.length) return el("p", {class:"suave", text:"Sem dados no período."});
    var max = Math.max.apply(null, lista.map(function(x){ return x[campo]; }).concat([1]));
    return el("div", {class:"rp-barras" + (extra ? " " + extra : "")}, lista.map(function(x){
      var nome = rotulo(x);
      return el("div", {title:nome + ": " + n(x[campo])}, [el("span", {text:nome}), el("i", {style:"width:" + Math.round(100 * x[campo] / max) + "%", "aria-hidden":"true"}), el("b", {text:n(x[campo])})]);
    }));
  }

  function tabelaSimples(cab, linhas, numericas){
    numericas = numericas || [];
    return el("div", {class:"rp-tab-wrap"}, [el("table", {class:"rp-tab"}, [
      el("thead", {}, [el("tr", {}, cab.map(function(h, i){ return el("th", {scope:"col", class:numericas.indexOf(i) >= 0 ? "num" : null, text:h}); }))]),
      el("tbody", {}, linhas.map(function(l){ return el("tr", {class:l.destaque ? "rp-destaque" : null}, (l.celulas || l).map(function(v, i){ return el("td", {class:numericas.indexOf(i) >= 0 ? "num" : null, text:v == null || v === "" ? "–" : String(v)}); })); }))
    ])]);
  }

  function destaques(d){
    var itens = [], pe = d.pessoas;
    if(pe.novas_periodo) itens.push(n(pe.novas_periodo) + (pe.novas_periodo === 1 ? " profissional novo entrou" : " profissionais novos entraram") + " nas trilhas da marca no período.");
    if(pe.ativas_periodo) itens.push(n(pe.ativas_periodo) + (pe.ativas_periodo === 1 ? " pessoa estudou" : " pessoas estudaram") + " (concluiu ao menos uma aula) no período.");
    var topo = d.por_perfil.filter(function(x){ return x.chave !== "outros" && x.chave !== "nao_informado"; })[0];
    if(topo && pe.total) itens.push("Público principal: " + rotuloPerfil(topo.chave).toLowerCase() + " (" + pct(topo.inscritos, pe.total) + " das pessoas).");
    var difs = [];
    d.produtos.forEach(function(p){ p.perguntas.forEach(function(g){ if(g.acerto_pct != null) difs.push(g); }); });
    difs.sort(function(a, b){ return a.acerto_pct - b.acerto_pct; });
    if(difs.length && difs[0].acerto_pct < 70) itens.push("Ponto que o público mais erra: \"" + difs[0].enunciado + "\" (" + difs[0].acerto_pct + "% de acerto na primeira tentativa). Bom tema para o próximo conteúdo da marca.");
    if(pe.autorizaram_contato) itens.push(n(pe.autorizaram_contato) + (pe.autorizaram_contato === 1 ? " pessoa autorizou" : " pessoas autorizaram") + " contato da marca (lista entregue à parte, pelo painel do patrocinador).");
    return itens;
  }

  function produto(p, varios){
    var taxa = pct(p.certificados_total, p.inscritos_total);
    var quizPct = p.quiz.respostas ? pct(p.quiz.acertos, p.quiz.respostas) : "–";
    var sec = el("section", {class:"rp-produto", "aria-label":p.titulo}, [
      el("p", {class:"rotulo", text:(CE.TIPOS[p.tipo] || p.tipo) + (p.publicado ? "" : " · não publicado")}),
      el("h3", {class:"rp-titulo", text:p.titulo}),
      el("div", {class:"rp-kpis"}, [
        kpi(n(p.inscritos_periodo), "inscrições no período", n(p.inscritos_total) + " no total"),
        kpi(n(p.aulas_concluidas_periodo), "aulas concluídas no período", n(p.alunos_ativos_periodo) + " pessoa(s) estudando"),
        kpi(n(p.certificados_periodo), "certificados no período", n(p.certificados_total) + " no total · conclusão " + taxa),
        kpi(quizPct, "acerto no quiz (1ª tentativa)", p.quiz.alunos ? n(p.quiz.alunos) + " pessoa(s) responderam no período" : "sem respostas no período"),
        kpi(n(p.autorizaram_contato), "autorizaram contato", "consentimento LGPD"),
        kpi(n(p.aulas_publicadas), "aulas publicadas", null)
      ])
    ]);
    if(p.aulas.length){
      var lista = p.aulas.map(function(a, i){ return {chave:(i + 1) + ". " + a.titulo, inscritos:a.concluidas_total}; });
      sec.appendChild(el("div", {class:"rp-sec"}, [
        el("h3", {style:"font-size:.95rem;font-weight:700;margin-bottom:4px", text:"Até onde as pessoas chegam"}),
        el("p", {class:"suave pequeno", style:"margin-bottom:10px", text:"Pessoas que concluíram cada aula, do início até o fim do período."}),
        barras(lista, function(x){ return x.chave; }, null, "rp-largo"),
        el("details", {class:"rp-tabela"}, [el("summary", {text:"Ver como tabela"}),
          tabelaSimples(["Aula", "Concluíram (total)", "No período"], p.aulas.map(function(a, i){ return [(i + 1) + ". " + a.titulo, n(a.concluidas_total), n(a.concluidas_periodo)]; }), [1, 2])])
      ]));
    }
    if(p.perguntas.length){
      var menor = Math.min.apply(null, p.perguntas.map(function(g){ return g.acerto_pct == null ? 101 : g.acerto_pct; }));
      sec.appendChild(el("div", {class:"rp-sec"}, [
        el("h3", {style:"font-size:.95rem;font-weight:700;margin-bottom:4px", text:"O que o público sabe e o que ainda erra"}),
        el("p", {class:"suave pequeno", style:"margin-bottom:10px", text:"Acerto na primeira tentativa de cada pergunta do quiz, no período. Perguntas com menos de 3 respostas não mostram percentual."}),
        tabelaSimples(["Aula", "Pergunta", "Respostas", "Acerto"], p.perguntas.map(function(g){
          return {destaque: g.acerto_pct != null && g.acerto_pct === menor && menor < 70,
                  celulas:[g.aula, g.enunciado, n(g.respostas), g.acerto_pct == null ? "poucas respostas" : g.acerto_pct + "%"]};
        }), [2, 3])
      ]));
    }
    if(varios) sec.appendChild(el("div", {class:"rp-sec rp-duas"}, [
      el("div", {}, [el("h3", {text:"Por profissão"}), barras(p.por_perfil, function(x){ return rotuloPerfil(x.chave); })]),
      el("div", {}, [el("h3", {text:"Por estado"}), barras(p.por_uf, function(x){ return rotuloUf(x.chave); })])
    ]));
    return sec;
  }

  function relatorio(d){
    var pa = d.patrocinador, pe = d.pessoas, per = d.periodo;
    var inscPer = 0, aulasPer = 0, certPer = 0, certTot = 0, inscTot = 0;
    d.produtos.forEach(function(p){ inscPer += p.inscritos_periodo; aulasPer += p.aulas_concluidas_periodo; certPer += p.certificados_periodo; certTot += p.certificados_total; inscTot += p.inscritos_total; });
    var wrap = el("article", {class:"rp"});
    wrap.appendChild(el("header", {class:"rp-capa"}, [
      el("div", {}, [
        el("p", {class:"rotulo", text:"Relatório de resultados · Escola ConstruExpert"}),
        el("h1", {id:"t-rel", text:pa.nome}),
        el("p", {class:"rp-periodo", text:"Período: " + dataBR(per.de) + " a " + dataBR(per.ate) + " · gerado em " + dataBR(d.gerado_em)}),
        pa.exemplo ? el("p", {style:"margin-top:8px"}, [el("span", {class:"selo selo-exemplo", text:"Exemplo"}), " Marca fictícia, para demonstração."]) : null,
        pa.logo_url ? el("img", {class:"rp-logo-marca", src:pa.logo_url, alt:"Logo " + pa.nome}) : null
      ]),
      el("img", {class:"rp-logo-ce", src:"../../marca/logo.svg", alt:"ConstruExpert", width:"140", height:"39"})
    ]));

    var itens = destaques(d);
    if(itens.length) wrap.appendChild(el("section", {class:"rp-sec"}, [el("h2", {text:"Destaques do período"}), el("ul", {style:"padding-left:1.2em;display:grid;gap:6px"}, itens.map(function(t){ return el("li", {text:t}); }))]));

    wrap.appendChild(el("section", {class:"rp-sec"}, [
      el("h2", {text:"Resumo"}),
      el("p", {class:"suave", text:"Pessoas contadas uma vez só, mesmo se estiverem em mais de uma trilha da marca."}),
      el("div", {class:"rp-kpis"}, [
        kpi(n(pe.total), "profissionais alcançados", "inscritos até o fim do período"),
        kpi(n(pe.novas_periodo), "novos no período", n(inscPer) + " inscrição(ões) nas trilhas"),
        kpi(n(pe.ativas_periodo), "estudaram no período", n(aulasPer) + " aula(s) concluída(s)"),
        kpi(n(certPer), "certificados no período", n(certTot) + " no total"),
        kpi(pct(certTot, inscTot), "taxa de conclusão", "certificados ÷ inscrições, acumulado"),
        kpi(n(pe.autorizaram_contato), "autorizaram contato da marca", "com consentimento (LGPD)")
      ])
    ]));

    if(d.meses.length){
      wrap.appendChild(el("section", {class:"rp-sec"}, [
        el("h2", {text:"Mês a mês"}),
        el("p", {class:"suave", text:"Cada gráfico tem a sua escala; compare a forma, não a altura entre eles."}),
        el("div", {class:"rp-multi"}, [colunas("Inscrições", d.meses, "inscricoes"), colunas("Aulas concluídas", d.meses, "aulas"), colunas("Certificados", d.meses, "certificados")]),
        el("details", {class:"rp-tabela"}, [el("summary", {text:"Ver como tabela"}),
          tabelaSimples(["Mês", "Inscrições", "Aulas concluídas", "Certificados"], d.meses.map(function(x){ return [mesCurto(x.mes), n(x.inscricoes), n(x.aulas), n(x.certificados)]; }), [1, 2, 3])])
      ]));
    }

    wrap.appendChild(el("section", {class:"rp-sec"}, [
      el("h2", {text:"Quem é o público"}),
      el("p", {class:"suave", text:"Grupos com menos de 3 pessoas aparecem somados em \"Outros\", para ninguém ser identificado."}),
      el("div", {class:"rp-duas"}, [
        el("div", {}, [el("h3", {text:"Por profissão"}), barras(d.por_perfil, function(x){ return rotuloPerfil(x.chave); })]),
        el("div", {}, [el("h3", {text:"Por estado"}), barras(d.por_uf, function(x){ return rotuloUf(x.chave); })])
      ])
    ]));

    if(!d.produtos.length) wrap.appendChild(el("p", {class:"vazio", style:"margin-top:24px", text:"Nenhuma trilha ligada a esta marca ainda. Ligue a marca a um produto em Cursos e materiais."}));
    d.produtos.forEach(function(p){ wrap.appendChild(produto(p, d.produtos.length > 1)); });

    wrap.appendChild(el("footer", {class:"rp-notas"}, [
      el("p", {text:"Como contamos: inscrição = acesso ativo à trilha; estudou = concluiu ao menos uma aula no período; taxa de conclusão = certificados emitidos ÷ inscrições, do início até o fim do período; acerto no quiz = só a primeira tentativa de cada pessoa. Datas pelo horário de Brasília."}),
      el("p", {text:"Privacidade: este relatório só traz números somados. Nome e contato só chegam à marca quando a própria pessoa autoriza, e cada um pode retirar a autorização quando quiser (LGPD). O conteúdo das aulas é independente; a marca apresenta a trilha."}),
      el("p", {}, ["ConstruExpert · construexpert.org · ", el("span", {"data-empresa":"email", text:"contato.construexpert@gmail.com"}), " · uma marca da SUL EVENTOS FEIRAS PROFISSIONAIS LTDA"])
    ]));
    return wrap;
  }

  function baixarCsv(d){
    var L = [], pe = d.pessoas;
    var esc = function(v){ v = v == null ? "" : String(v); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    L.push(["Relatório de resultados", d.patrocinador.nome]); L.push(["Período", dataBR(d.periodo.de) + " a " + dataBR(d.periodo.ate)]); L.push([]);
    L.push(["Resumo", "valor"]);
    L.push(["Profissionais alcançados", pe.total], ["Novos no período", pe.novas_periodo], ["Estudaram no período", pe.ativas_periodo], ["Autorizaram contato", pe.autorizaram_contato]); L.push([]);
    L.push(["Mês", "Inscrições", "Aulas concluídas", "Certificados"]); d.meses.forEach(function(x){ L.push([x.mes, x.inscricoes, x.aulas, x.certificados]); }); L.push([]);
    L.push(["Profissão", "Pessoas"]); d.por_perfil.forEach(function(x){ L.push([rotuloPerfil(x.chave), x.inscritos]); }); L.push([]);
    L.push(["Estado", "Pessoas"]); d.por_uf.forEach(function(x){ L.push([rotuloUf(x.chave), x.inscritos]); }); L.push([]);
    L.push(["Trilha", "Inscrições no período", "Inscrições total", "Estudando no período", "Aulas concluídas no período", "Certificados no período", "Certificados total", "Acerto quiz 1ª tentativa (%)", "Autorizaram contato"]);
    d.produtos.forEach(function(p){ L.push([p.titulo, p.inscritos_periodo, p.inscritos_total, p.alunos_ativos_periodo, p.aulas_concluidas_periodo, p.certificados_periodo, p.certificados_total, p.quiz.respostas ? Math.round(100 * p.quiz.acertos / p.quiz.respostas) : "", p.autorizaram_contato]); });
    d.produtos.forEach(function(p){
      if(!p.perguntas.length) return;
      L.push([]); L.push(["Quiz · " + p.titulo, "Aula", "Respostas", "Acerto (%)"]);
      p.perguntas.forEach(function(g){ L.push([g.enunciado, g.aula, g.respostas, g.acerto_pct == null ? "poucas respostas" : g.acerto_pct]); });
    });
    var txt = L.map(function(r){ return r.map(esc).join(";"); }).join("\r\n");
    var a = el("a", {href:URL.createObjectURL(new Blob(["﻿" + txt], {type:"text/csv;charset=utf-8"})), download:"relatorio-" + d.patrocinador.slug + "-" + d.periodo.de + "-a-" + d.periodo.ate + ".csv"});
    document.body.appendChild(a); a.click(); a.remove();
  }

  /* ---------- tela ---------- */
  function ferramentas(lista, id, de, ate, dados){
    var sp = el("select", {"aria-label":"Marca"});
    lista.forEach(function(p){ var o = el("option", {value:p.id, text:p.nome + (p.ativo ? "" : " (inativa)")}); if(p.id === id) o.selected = true; sp.appendChild(o); });
    var iDe = el("input", {type:"date", value:de}), iAte = el("input", {type:"date", value:ate});
    function ir(){ location.search = "?p=" + encodeURIComponent(sp.value) + "&de=" + iDe.value + "&ate=" + iAte.value; }
    return el("div", {class:"rp-ferramentas nao-imprimir"}, [
      el("label", {}, ["Marca", sp]), el("label", {}, ["De", iDe]), el("label", {}, ["Até", iAte]),
      el("button", {type:"button", class:"btn btn-preto btn-sm", text:"Gerar", onclick:ir}),
      el("div", {class:"rp-atalhos", role:"group", "aria-label":"Períodos prontos"}, atalhos().map(function(a){
        return el("button", {type:"button", text:a[0], onclick:function(){ iDe.value = a[1]; iAte.value = a[2]; ir(); }});
      })),
      el("span", {class:"rp-sep"}),
      dados ? el("button", {type:"button", class:"btn btn-preto btn-sm", text:"Salvar em PDF", onclick:function(){ CE.track("relatorio_patrocinador_pdf", {marca:dados.patrocinador.slug}); window.print(); }}) : null,
      dados ? el("button", {type:"button", class:"btn btn-contorno btn-sm", text:"Baixar planilha (CSV)", onclick:function(){ baixarCsv(dados); }}) : null,
      el("a", {class:"btn btn-contorno btn-sm", href:"../#patrocinadores", text:"← Voltar"})
    ]);
  }

  function iniciar(){
    var hoje = new Date(), id = q("p");
    var de = q("de") || iso(new Date(hoje.getFullYear(), hoje.getMonth(), 1)), ate = q("ate") || iso(hoje);
    return CE.rpc("admin_patrocinadores").then(function(lista){
      raiz.innerHTML = "";
      if(!lista.length){
        raiz.appendChild(el("h1", {class:"t-disp", id:"t-rel", style:"font-size:2rem", text:"Relatório do patrocinador"}));
        raiz.appendChild(el("p", {class:"vazio", text:"Nenhuma marca cadastrada ainda."}));
        return;
      }
      if(!id || !lista.some(function(p){ return p.id === id; })) id = lista[0].id;
      raiz.appendChild(ferramentas(lista, id, de, ate, null));
      var alvo = el("div", {}, [el("p", {class:"carregando", text:"Gerando o relatório…"})]);
      raiz.appendChild(alvo);
      return CE.rpc("admin_relatorio_patrocinador", {p_patrocinador:id, p_de:de, p_ate:ate}).then(function(d){
        raiz.replaceChild(ferramentas(lista, id, d.periodo.de, d.periodo.ate, d), raiz.firstChild);
        alvo.innerHTML = ""; alvo.appendChild(relatorio(d));
        document.title = "Relatório " + d.patrocinador.nome + " " + dataBR(d.periodo.de) + " a " + dataBR(d.periodo.ate) + " · ConstruExpert";
        CE.track("relatorio_patrocinador", {marca:d.patrocinador.slug});
      }).catch(function(e){ alvo.innerHTML = ""; CE.aviso(alvo, msgErro(e), "erro"); });
    });
  }

  CE.sessao().then(function(s){
    if(!s){ CE.irParaLogin(location.pathname + location.search); return; }
    return iniciar();
  }).catch(function(e){
    raiz.innerHTML = "";
    if(e && e.codigo === "login_necessario") return CE.irParaLogin(location.pathname + location.search);
    CE.aviso(raiz, msgErro(e), "erro"); console.warn(e);
  });
})();
