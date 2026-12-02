# ConstruExpert · site

Páginas:
- `index.html`: página inicial no visual claro (posicionamento, cards de oferta, seções numeradas: o que é, Relatório, Termômetro ao vivo, aprender, para marcas, contato).
- `relatorio/`: página do Relatório de Mercado do mês. Formulário curto que grava o lead no Supabase e libera o PDF na hora (sem checkout). Lista de edições em `relatorio/edicoes.json`, PDFs em `relatorio/pdf/`.
- `termometro/`: só os dados do Termômetro.
- `materiais/`: os seis e-books; antes do download aparece o convite ao cadastro grátis na Eduzz (dá para pular).
- `para-marcas/`: página comercial das trilhas patrocinadas.
- `metodologia/`: como a nota é calculada.
- `assets/comercial.css`, `assets/comercial.js`, `assets/relatorio.js`, `assets/config.js`: visual e comportamento das páginas novas (início e relatório); chaves do Supabase e endereço dos PDFs em `config.js`.
- `assets/site.css` e `assets/site.js`: identidade escura, cabeçalho, rodapé e a janela dos e-books das demais páginas.
- `supabase/schema.sql`: tabela `leads` com RLS (o site só insere).
- `docs/SITE-COMERCIAL.md`: passo a passo do Supabase, do PDF, das edições novas e da exportação dos leads.

Escola e minicursos: `https://construexpert.alpaclass.com`. Cadastro gratuito antigo (Eduzz): `https://chk.eduzz.com/89AXY5GE0D`, ainda usado nos botões "Acesso grátis" das páginas escuras.

## Termômetro

Termômetro ConstruExpert, metodologia v1.1 (a mesma da edição mensal do dia 15): nota de 0 a 100, cinco pilares com peso, cada indicador comparado ao mínimo e ao máximo dos últimos 60 meses. Faixas: 0–39 vermelho, 40–59 amarelo, 60–100 verde.

- `termometro/`: a página. Ela lê `termometro/dados.json`.
- `scripts/coleta_ce.py`: busca tudo automaticamente: Banco Central (Selic, INCC-M, financiamento imobiliário), Ipeadata (ICST da FGV) e IBGE SIDRA (SINAPI RS e SC, varejo de material de construção, produção de insumos da construção, ocupados na construção pela PNAD) e calcula a nota.
- v1.1 (14/11/2026): CUB, SBPE, SNIC e Caged, sem consulta automática aberta, foram trocados por SINAPI, BC 20704, PIM-PF e PNAD.
- `manual.json`: reservado para séries lançadas à mão (hoje vazio).
- `.github/workflows/atualizar.yml`: roda todo dia às 7h23 (Brasília). Para atualizar na hora: aba **Actions** → *Atualizar termômetro* → **Run workflow**.

É uma leitura analítica do ciclo e não uma recomendação de investimento.
