# ConstruExpert · site

Páginas:
- `index.html`: página inicial (igual à da main; não muda nesta fase).
- `relatorio/`: Relatório de Mercado do mês, com formulário que grava o lead no Supabase e libera o PDF na hora. Edições em `relatorio/edicoes.json`, PDFs em `relatorio/pdf/`.
- `escola/`: catálogo da escola por profissão. `curso/?p=slug`: página de oferta. `entrar/`: link mágico. `aluno/`: área do aluno. `aula/?a=id`: aula. `certificado/?c=código`: verificação pública. `patrocinador/`: painel das marcas.
- `materiais/`: redireciona para a escola (os PDFs saíram do site; `404.html` leva os endereços antigos dos PDFs à página de cada e-book).
- `termometro/`, `para-marcas/`, `metodologia/`: páginas escuras de antes (assets/site.css).
- `assets/config.js`: chaves públicas do Supabase (anon) e endereço dos PDFs do relatório. `assets/comercial.*`, `assets/plataforma.*` e `assets/escola/*.js`: visual e comportamento das páginas novas.
- `supabase/`: migrations (leads, plataforma, Storage), `seed.sql` (dados de exemplo), funções `checkout` e `asaas-webhook` (Deno) com o gateway isolado em `functions/_shared/pagamento/`.
- `docs/SITE-COMERCIAL.md` (relatório e leads) e `docs/PLATAFORMA.md` (escola, pagamentos, patrocinadores).

Escola e cadastro: tudo pela escola própria (Supabase); o site não tem mais links da Eduzz.

Páginas legais: `termos/` e `privacidade/` (textos-fonte em `scripts/legal/`, gerar com `python3 scripts/legal/gerar.py`). Dados da empresa (razão social, CNPJ, endereço) num lugar só: `assets/empresa.js`.

Hospedagem: Cloudflare Pages com `python3 scripts/montar_site.py` (pasta `_site/`). Passo a passo em `docs/HOSPEDAGEM.md`. Revisão do site: `python3 supabase/tests/site_teste.py`.

## Termômetro

Termômetro ConstruExpert, metodologia v1.1 (a mesma da edição mensal do dia 15): nota de 0 a 100, cinco pilares com peso, cada indicador comparado ao mínimo e ao máximo dos últimos 60 meses. Faixas: 0–39 vermelho, 40–59 amarelo, 60–100 verde.

- `termometro/`: a página. Ela lê `termometro/dados.json`.
- `scripts/coleta_ce.py`: busca tudo automaticamente: Banco Central (Selic, INCC-M, financiamento imobiliário), Ipeadata (ICST da FGV) e IBGE SIDRA (SINAPI RS e SC, varejo de material de construção, produção de insumos da construção, ocupados na construção pela PNAD) e calcula a nota.
- v1.1 (14/11/2026): CUB, SBPE, SNIC e Caged, sem consulta automática aberta, foram trocados por SINAPI, BC 20704, PIM-PF e PNAD.
- `manual.json`: reservado para séries lançadas à mão (hoje vazio).
- `.github/workflows/atualizar.yml`: roda todo dia às 7h23 (Brasília). Para atualizar na hora: aba **Actions** → *Atualizar termômetro* → **Run workflow**.

É uma leitura analítica do ciclo e não uma recomendação de investimento.
