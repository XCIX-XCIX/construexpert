# Mudança para domínio próprio e Cloudflare Pages

Motivo: os termos do GitHub Pages proíbem usar o serviço para comércio eletrônico. O Cloudflare Pages é gratuito,
não tem limite de tráfego, permite venda e publica sozinho a cada commit na `main`, inclusive o commit diário do Termômetro.

Nada muda no código do site: os caminhos são relativos. A etapa `scripts/montar_site.py` copia só os arquivos do site
para `_site/`, troca o endereço antigo pelo domínio novo (canonical, og:url, og:image) e gera `robots.txt`,
`sitemap.xml` e `_headers` (cabeçalhos de segurança; as áreas de aluno, aula, admin e patrocinador ficam fora do Google).

## Situação em 04/12/2026
- FEITO: domínio construexpert.org (GoDaddy) com servidores de nomes do Cloudflare; projeto Pages `construexpert`
  (construexpert.pages.dev) ligado ao GitHub só no repositório construexpert, branch main; construexpert.org ativo com SSL;
  www.construexpert.org em verificação; Supabase Auth com Site URL https://construexpert.org/ e Redirect URLs do .org, www e
  github.io; SITE_ORIGINS = construexpert.org, www, construexpert.pages.dev e xcix-xcix.github.io.
- FALTA: redirecionar o endereço antigo (GitHub Pages) para o .org; trocar o endereço no Substack e redes.

## O que o fundador faz (contas, pagamento e senhas são sempre dele)

1. ~~Registrar o domínio~~ **Feito em 04/12: `construexpert.org`, registrado na GoDaddy.**
2. **Criar a conta grátis no Cloudflare** (https://dash.cloudflare.com/sign-up) com contato.construexpert@gmail.com.
3. **Pôr o domínio no Cloudflare**: Add a domain → `construexpert.org` → plano Free → Continue. O Cloudflare mostra
   2 servidores de nomes (algo como `ana.ns.cloudflare.com` e `bob.ns.cloudflare.com`).
   Na GoDaddy: Meus produtos → `construexpert.org` → DNS → aba **Servidores de nomes** → Alterar servidores de nomes →
   "Usarei meus próprios servidores de nomes" → colar os 2 do Cloudflare → Salvar.
   Leva de minutos a algumas horas; o Cloudflare manda um e-mail quando o domínio fica ativo.
   (Se a GoDaddy oferecer "proteção de domínio" ou bloqueio que impeça a troca, desligue só para essa alteração.)
4. **Criar o projeto Pages**: Workers & Pages → Create → Pages → Connect to Git → autorizar o GitHub →
   repositório `XCIX-XCIX/construexpert`, branch `main`.
   - Framework preset: None
   - Build command: `python3 scripts/montar_site.py`
   - Build output directory: `_site`
   - Environment variables: `SITE_URL` = `https://construexpert.org/`
5. **Ligar o domínio ao projeto**: no projeto Pages → Custom domains → adicionar `construexpert.org` e
   `www.construexpert.org`.
6. **Supabase → Edge Functions → Secrets**: trocar `SITE_ORIGINS` para
   `https://construexpert.org,https://www.construexpert.org,https://xcix-xcix.github.io`
   (o endereço antigo fica até o fim da transição). O conector do Claude não grava segredos.

## O que o Claude faz depois (com o fundador avisando que os passos acima estão prontos)

1. Conferir o site no domínio novo: páginas, login, checkout, aulas, certificado.
2. **Supabase → Authentication → URL Configuration**: Site URL `https://construexpert.org/` e Redirect URLs
   `https://construexpert.org/**`, `https://www.construexpert.org/**` (mantendo o endereço antigo por um tempo).
   Pelo navegador do app, com o fundador logado.
3. Testar compra por Pix no domínio novo.
4. **Endereço antigo**: trocar a fonte do GitHub Pages para uma branch `redirecionar` só com `index.html` e `404.html`
   gerados de `scripts/redirecionar/modelo.html` (troca `{{SITE_URL}}`). Quem clicar num link antigo (e-mails do
   Substack, posts) cai na mesma página no domínio novo.
5. Trocar o endereço nos lugares de fora: Substack (botões e rodapé), bio do Instagram e LinkedIn, mensagens do funil,
   modelos de e-mail do Supabase (usam `{{ .ConfirmationURL }}`, não precisam mudar).
6. Asaas: nada muda (o webhook aponta para o Supabase).

## Testar a montagem no computador

    SITE_URL=https://construexpert.org/ python3 scripts/montar_site.py
    python3 -m http.server -d _site 8080
