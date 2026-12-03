# Testes de tela da escola com o banco simulado (Playwright). Rodar: python3 supabase/tests/telas_teste.py
# Testes de tela com o banco simulado: intercepta as chamadas ao Supabase e responde com dados de teste.
import json, re, sys, threading, http.server, functools
from playwright.sync_api import sync_playwright

import os
RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SAIDA = os.environ.get("SAIDA_TELAS", "/tmp")
PORTA = 8765
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=RAIZ)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORTA), functools.partial(Q, directory=RAIZ))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f"http://127.0.0.1:{PORTA}"
SB = "https://tassxxolhdgziyeusdmf.supabase.co"

A1 = "d0000000-0000-4000-8000-000000000101"
AULAS = [{"id": A1, "titulo": "O problema do preço", "tipo": "texto", "concluida": False},
         {"id": "a2", "titulo": "Quanto a sua diária", "tipo": "video", "concluida": False}]
PERGUNTAS = [{"id": "q1", "enunciado": "Qual o risco do preço baixo?", "opcoes": ["Nada", "Prejuízo depois", "Cliente some"]},
             {"id": "q2", "enunciado": "E do preço alto?", "opcoes": ["Cliente chama outro", "Aceita"]}]
ESTADO = {"aparelho_recebido": None, "respostas": None, "salvar_diag": None, "rpcs": []}

def aula(protecao=None, url=None, audios=None, quiz=2):
    return {"aula": {"id": A1, "titulo": "O problema do preço", "tipo": "video" if url or protecao else "texto", "previa": False,
                     "video_provedor": "bunny" if protecao else None, "video_embed_url": url, "texto": "Texto da aula.\n## Tarefa\n- Anote",
                     "arquivo_path": None, "audios": audios or [], "quiz": quiz, "protecao": protecao, "concluida": False},
            "produto": {"id": "p1", "slug": "como-orcar-e-cobrar", "titulo": "Como orçar e cobrar", "tipo": "minicurso", "emite_certificado": True, "patrocinador": None},
            "aulas": AULAS, "certificado": None}

CENARIO = {"aula": aula()}

def responder(route, request):
    url = request.url
    if "/rest/v1/rpc/" in url:
        fn = url.split("/rest/v1/rpc/")[1].split("?")[0]
        args = json.loads(request.post_data or "{}")
        ESTADO["rpcs"].append(fn)
        dados = {
            "config_publica": {"marca_dagua": "protegidos", "limite_aparelhos": 2, "indicacao": {"ativo": True, "meta": 3}},
            "aula_detalhe": CENARIO["aula"],
            "quiz_da_aula": {"perguntas": PERGUNTAS, "ultima": None, "ja_pontuou": False},
            "responder_quiz": {"acertos": 1, "total": 2, "pontos": 10, "primeira": True, "meus_pontos": 15,
                               "correcao": [{"pergunta": "q1", "escolha": 1, "correta": 1, "acertou": True, "explicacao": "Explicação um."},
                                            {"pergunta": "q2", "escolha": 1, "correta": 0, "acertou": False, "explicacao": "Explicação dois."}]},
            "concluir_aula": {"concluidas": 1, "total": 2, "certificado": None, "proxima_aula": "a2"},
            "ranking": {"escopo": args.get("p_escopo", "geral"), "periodo": "mes", "meu_perfil": "pedreiro-pintor", "minha_uf": "RS", "ranking_publico": True,
                        "lista": [{"posicao": 1, "nome": "Ana S.", "perfil": "pedreiro-pintor", "uf": "RS", "pontos": 40, "eu": False},
                                  {"posicao": 2, "nome": "Bruno T.", "perfil": "pedreiro-pintor", "uf": "RS", "pontos": 25, "eu": True}],
                        "eu": {"posicao": 2, "pontos": 25, "participantes": 2}},
            "definir_ranking_publico": {"ok": True},
            "recomendar_trilhas": [{"slug": "ebook-seguranca", "titulo": "Checklist de segurança", "tipo": "ebook", "gratuito": True, "preco_centavos": 0, "parcelas_max": 1, "motivo": "Ataca direto o que você quer melhorar"},
                                   {"slug": "como-orcar-e-cobrar", "titulo": "Como orçar e cobrar", "tipo": "minicurso", "gratuito": True, "preco_centavos": 0, "parcelas_max": 1, "motivo": "Feito para a sua profissão"}],
            "minha_area": {"perfil": {"nome": "Bruno Teste", "email": "b@x.com", "completo": True, "papel": "aluno"}, "cursos": [], "certificados": [], "pedidos_abertos": []},
            "minhas_indicacoes": {"ativo": True, "codigo": "3KYWNG", "convidados": 2, "valendo": 1, "meta": 3, "premio_texto": "Indique 3 colegas e ganhe o Kit.", "premios": []},
            "meu_diagnostico": None,
            "salvar_diagnostico": {"ok": True, "recomendados": []},
            "verificar_certificado": {"valido": True, "codigo": "CE-ABCDE-12345", "nome": "Bruno Teste", "produto": "Como orçar e cobrar", "carga_horaria_horas": 2, "emitido_em": "2026-12-02T10:00:00Z", "tipo": "minicurso"},
            "e_admin": True,
            "admin_config": {"protecao": {"limite_aparelhos": 2, "marca_dagua": "protegidos"}, "indicacao": {"ativo": True, "meta": 3, "aulas_para_valer": 1, "premio_produto_id": None, "premio_texto": "x"}, "bunny_assinatura": False},
            "admin_produtos": {"profissoes": [{"id": "pedreiro-pintor", "nome": "Pedreiro e pintor"}], "patrocinadores": [],
                               "produtos": [{"id": "p1", "slug": "como-orcar-e-cobrar", "tipo": "minicurso", "titulo": "Como orçar e cobrar", "gratuito": True, "preco_centavos": 0, "parcelas_max": 1, "publicado": True, "ordem": 1, "objetivos": ["cobrar-melhor"], "profissoes": [], "oferta": {}, "modulos": [], "alunos": 3,
                                             "aulas": [{"id": A1, "titulo": "O problema do preço", "ordem": 1, "tipo": "texto", "texto": "x", "publicado": True, "quiz": 2, "audios": [{"voz": "a", "nome": "Ana", "path": "audios/x/a.mp3"}]}]}]},
            "admin_quiz": [{"id": "q1", "ordem": 10, "enunciado": "Qual o risco do preço baixo?", "opcoes": ["Nada", "Prejuízo depois"], "correta": 1, "explicacao": "x", "publicado": True, "respostas": 4}],
            "admin_resumo": {"alunos": 2, "alunos_7d": 1, "cadastros_relatorio": 0, "cadastros_relatorio_7d": 0, "vendas_pagas": 1, "receita_centavos": 500, "certificados": 1, "aulas_concluidas": 7, "quiz_respondidos": 3, "quiz_acerto_pct": 67, "diagnosticos": 1, "indicacoes": 2, "indicacoes_valendo": 1},
        }
        if fn == "aula_detalhe": ESTADO["aparelho_recebido"] = args.get("p_aparelho")
        if fn == "responder_quiz": ESTADO["respostas"] = args
        if fn == "salvar_diagnostico": ESTADO["salvar_diag"] = args
        if fn not in dados:
            return route.fulfill(status=404, content_type="application/json", body=json.dumps({"message": "sem " + fn}))
        return route.fulfill(status=200, content_type="application/json", body=json.dumps(dados[fn]))
    if "/storage/v1/object/sign/" in url:
        return route.fulfill(status=200, content_type="application/json", body=json.dumps({"signedURL": "/object/sign/conteudo/a.mp3?token=t"}))
    if "/auth/v1/otp" in url:
        ESTADO["otp"] = json.loads(request.post_data or "{}")
        return route.fulfill(status=200, content_type="application/json", body="{}")
    return route.fulfill(status=200, body="")

falhas = []
def checa(cond, msg):
    print(("  ok  " if cond else "  FALHOU  ") + msg)
    if not cond: falhas.append(msg)

SESSAO = json.dumps({"access_token": "eyJteste", "refresh_token": "r", "expires_at": 4102444800, "user": {"id": "u", "email": "bruno@exemplo.com"}})

with sync_playwright() as p:
    nav = p.chromium.launch()
    def pagina(logado=True, largura=1280):
        ctx = nav.new_context(viewport={"width": largura, "height": 900})
        ctx.route(re.compile(r"https://(tassxxolhdgziyeusdmf\.supabase\.co|fonts\.googleapis\.com|fonts\.gstatic\.com|iframe\.mediadelivery\.net|wa\.me).*"), responder)
        if logado: ctx.add_init_script(f"localStorage.setItem('ce-sessao', {json.dumps(SESSAO)});")
        pg = ctx.new_page()
        erros = []
        pg.on("pageerror", lambda e: erros.append(str(e)))
        pg.on("console", lambda m: erros.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
        return ctx, pg, erros

    print("Aula com quiz e áudio")
    CENARIO["aula"] = aula(audios=[{"voz": "a", "nome": "Ana", "path": "audios/x/a.mp3"}, {"voz": "b", "nome": "Bruno", "path": "audios/x/b.mp3"}, {"voz": "c", "nome": "Carla", "path": "audios/x/c.mp3"}])
    ctx, pg, erros = pagina()
    pg.goto(f"{BASE}/aula/?a={A1}"); pg.wait_for_selector("h1")
    checa(ESTADO["aparelho_recebido"] and len(ESTADO["aparelho_recebido"]) >= 8, "aula envia o id do aparelho")
    checa(pg.locator(".voz").count() == 3, "3 vozes no áudio")
    pg.locator(".voz", has_text="Bruno").click()
    checa(pg.locator('.voz[aria-checked="true"]').inner_text() == "Bruno", "troca de voz")
    pg.get_by_text("Fazer o teste").click(); pg.wait_for_selector(".quiz-p")
    checa(pg.locator(".quiz-p").count() == 2, "quiz mostra 2 perguntas")
    pg.get_by_text("Ver o resultado").click()
    checa("Falta" in pg.locator(".quiz .erro-form").inner_text(), "avisa pergunta sem resposta")
    pg.locator(".quiz-p").nth(0).locator(".quiz-op").nth(1).click()
    pg.locator(".quiz-p").nth(1).locator(".quiz-op").nth(1).click()
    pg.get_by_text("Ver o resultado").click(); pg.wait_for_selector(".quiz-placar")
    checa("1 de 2" in pg.locator(".quiz-placar").inner_text() and "+10 pontos" in pg.locator(".quiz-placar").inner_text(), "placar com pontos")
    checa(pg.locator(".op-certa").count() == 2 and pg.locator(".op-errada").count() == 1, "marca certa e errada")
    checa(ESTADO["respostas"]["p_respostas"] == [{"pergunta": "q1", "escolha": 1}, {"pergunta": "q2", "escolha": 1}], "envia as respostas certas")
    pg.screenshot(path=SAIDA + "/aula-quiz.png", full_page=True)
    checa(not erros, "sem erros no console: " + "; ".join(erros[:3]))
    ctx.close()

    print("Vídeo protegido")
    CENARIO["aula"] = aula(protecao={"ativa": True, "marca": "bruno@exemplo.com"}, url="https://iframe.mediadelivery.net/embed/1/32d140e2-e4f4-4eec-9d53-20371e9be607?token=x&expires=1")
    ctx, pg, erros = pagina(largura=390)
    pg.goto(f"{BASE}/aula/?a={A1}"); pg.wait_for_selector(".player iframe")
    checa(pg.locator(".marca-dagua").inner_text() == "bruno@exemplo.com", "marca d'água com o e-mail")
    checa(pg.locator(".player iframe").get_attribute("allowfullscreen") is None, "tela cheia do iframe desligada")
    checa(pg.get_by_text("Tela cheia").count() == 1, "botão de tela cheia do quadro")
    pg.screenshot(path=SAIDA + "/aula-protegida-celular.png", full_page=False)
    ctx.close()
    CENARIO["aula"] = aula(protecao={"ativa": True, "marca": "b@x.com", "erro": "limite_aparelhos", "limite": 2})
    ctx, pg, erros = pagina()
    pg.goto(f"{BASE}/aula/?a={A1}"); pg.wait_for_selector(".player-vazio")
    checa("2 aparelhos" in pg.locator(".player-vazio").inner_text(), "mensagem de limite de aparelhos")
    ctx.close()

    print("Ranking")
    ctx, pg, erros = pagina()
    pg.goto(f"{BASE}/ranking/"); pg.wait_for_selector(".ranking-tabela")
    checa(pg.locator("tr.eu").count() == 1 and "Bruno T." in pg.locator("tr.eu").inner_text(), "destaca a minha linha")
    pg.get_by_role("tab", name="Meu estado").click(); pg.wait_for_timeout(300)
    checa("escopo=uf" in pg.url, "troca para o ranking do estado")
    pg.locator(".check input").uncheck(); pg.wait_for_timeout(200)
    checa("definir_ranking_publico" in ESTADO["rpcs"], "sair do ranking chama o banco")
    pg.screenshot(path=SAIDA + "/ranking.png", full_page=True)
    checa(not erros, "sem erros no console: " + "; ".join(erros[:3]))
    ctx.close()

    print("Diagnóstico sem login")
    ctx, pg, erros = pagina(logado=False, largura=390)
    pg.goto(f"{BASE}/diagnostico/"); pg.wait_for_selector("#t-diag")
    for txt in ["Pedreiro ou pintor", "Trabalhar com segurança", "Mais de 10 anos", "Por conta própria"]:
        pg.get_by_text(txt, exact=True).click(); pg.wait_for_timeout(400)
    pg.select_option("#d-uf", "RS"); pg.get_by_text("Ver o meu caminho").click()
    pg.wait_for_selector(".diag-rec")
    checa(pg.locator(".diag-rec").count() == 2, "mostra as recomendações")
    guardado = pg.evaluate("localStorage.getItem('ce-diagnostico')")
    checa(guardado and json.loads(guardado)["objetivo"] == "seguranca", "guarda as respostas para salvar depois do login")
    href = pg.get_by_text("Entrar e começar").get_attribute("href")
    checa("volta=%2Fcurso%2F%3Fp%3Debook-seguranca" in href, "botão de entrar volta para o 1º curso: " + href)
    pg.screenshot(path=SAIDA + "/diagnostico-celular.png", full_page=True)
    checa(not erros, "sem erros no console: " + "; ".join(erros[:3]))
    ctx.close()

    print("Convite: ?ref vai junto no link mágico")
    ctx, pg, erros = pagina(logado=False)
    pg.goto(f"{BASE}/escola/?ref=3kywng"); pg.wait_for_timeout(300)
    pg.goto(f"{BASE}/entrar/"); pg.fill("#e-email", "novo@exemplo.com"); pg.get_by_text("Receber o link de acesso").click(); pg.wait_for_timeout(500)
    checa(ESTADO.get("otp", {}).get("data", {}).get("ref") == "3KYWNG", "código do convite vai no cadastro")
    ctx.close()

    print("Área do aluno: pontos, convite, diagnóstico pendente")
    ESTADO["salvar_diag"] = None
    ctx, pg, erros = pagina()
    pg.add_init_script("localStorage.setItem('ce-diagnostico', JSON.stringify({perfil:'pedreiro-pintor',objetivo:'seguranca'}));")
    pg.goto(f"{BASE}/aluno/"); pg.wait_for_selector(".extra-card")
    checa(ESTADO["salvar_diag"] is not None, "salva o diagnóstico feito antes do login")
    checa(pg.locator(".extra-card").count() == 3, "pontos, indicação e diagnóstico")
    checa("escola/?ref=3KYWNG" in pg.locator(".extras-aluno").inner_text(), "link de convite")
    pg.screenshot(path=SAIDA + "/aluno.png", full_page=True)
    checa(not erros, "sem erros no console: " + "; ".join(erros[:3]))
    ctx.close()

    print("Certificado com QR")
    ctx, pg, erros = pagina(logado=False)
    pg.goto(f"{BASE}/certificado/?c=CE-ABCDE-12345"); pg.wait_for_selector(".cert")
    checa(pg.locator(".cert-qr svg").count() == 1, "QR code no certificado")
    pg.screenshot(path=SAIDA + "/certificado.png", full_page=True)
    checa(not erros, "sem erros no console: " + "; ".join(erros[:3]))
    ctx.close()

    print("Área do fundador")
    ctx, pg, erros = pagina()
    pg.goto(f"{BASE}/admin/"); pg.wait_for_selector(".adm-num")
    checa("testes respondidos" in pg.locator(".adm-num").inner_text(), "resumo com números novos")
    pg.get_by_role("tab", name="Proteção e indicação").click(); pg.wait_for_selector("text=Indique e ganhe")
    checa(pg.get_by_text("ainda não ligada").count() == 1, "mostra que a assinatura do Bunny falta")
    pg.screenshot(path=SAIDA + "/admin-escola.png", full_page=True)
    pg.get_by_role("tab", name="Cursos e materiais").click(); pg.wait_for_timeout(500)
    pg.get_by_role("button", name="Editar").first.click(); pg.wait_for_timeout(500)
    checa(pg.get_by_text("Objetivos que atende").count() == 1, "objetivos no produto")
    pg.locator("details.adm-aula summary").first.click()
    pg.get_by_text("Abrir o teste").click(); pg.wait_for_selector("text=Pergunta 1")
    checa(pg.get_by_text("Gerar as 3 vozes").count() == 1, "botão de gerar áudio")
    pg.screenshot(path=SAIDA + "/admin-aula.png", full_page=True)
    checa(not erros, "sem erros no console: " + "; ".join(erros[:3]))
    ctx.close()
    nav.close()

print("\n" + ("TUDO OK" if not falhas else f"{len(falhas)} FALHA(S)"))
sys.exit(1 if falhas else 0)
