# Site comercial · passo a passo para o fundador

O que mudou: a página do Relatório de Mercado ganhou o visual claro (fundo branco, seções numeradas). A página inicial continua a mesma (decisão de 02/12/2026); a escola está em `docs/PLATAFORMA.md`. O download do relatório deixou de passar pelo checkout da Eduzz: agora é um formulário curto no próprio site, que grava o lead no Supabase e libera o PDF na hora.

O site funciona **antes** de você configurar qualquer coisa: com as chaves vazias, o PDF é liberado normalmente e o lead só aparece no console do navegador. Nada se perde no site, mas também nada é gravado. Faça os passos 1 a 3 antes de divulgar.

Arquivos envolvidos:

| Arquivo | Para que serve |
|---|---|
| `relatorio/index.html` | Página do relatório, com formulário na página e em janela |
| `relatorio/edicoes.json` | Lista de edições (uma linha por mês) |
| `relatorio/pdf/` | PDFs das edições, se ficarem no próprio site |
| `assets/config.js` | Chaves do Supabase e endereço do PDF de cada edição |
| `assets/comercial.css`, `assets/comercial.js` | Visual e comportamento comum das páginas novas |
| `assets/relatorio.js` | Formulário, gravação do lead, download, tela de obrigado |
| `supabase/migrations/20261202120000_leads.sql` | Tabela de leads e regras de segurança |

A página inicial e as páginas `termometro/`, `para-marcas/` e `metodologia/` não foram alteradas e seguem com `assets/site.css`. `materiais/` virou um redirecionamento para a escola.

---

## 1. Criar o projeto no Supabase

1. Entre em supabase.com e clique em **New project**.
2. Nome: `construexpert`. Região: **South America (São Paulo)**. Crie uma senha forte para o banco e guarde num cofre de senhas.
3. Espere o projeto ficar pronto (1 a 2 minutos).

## 2. Criar a tabela de leads

1. No menu da esquerda, abra **SQL Editor** → **New query**.
2. Cole todo o conteúdo de `supabase/migrations/20261202120000_leads.sql` e clique em **Run** (ou rode todas as migrations de uma vez, como explica `docs/PLATAFORMA.md`).
3. Confira em **Table Editor** que a tabela `leads` apareceu, com o cadeado de RLS ligado.

O que o schema garante: quem visita o site só consegue **inserir** um lead. Ninguém de fora consegue ler, alterar ou apagar a lista. O mesmo e-mail só entra uma vez por edição.

## 3. Colar as chaves no site

1. Abra **Project Settings** → **API** (ou **API Keys**).
2. Copie a **Project URL** (algo como `https://abcdefgh.supabase.co`).
3. Copie a chave **anon public** (ou **publishable**, nos projetos novos).
4. Abra `assets/config.js` e preencha:

```js
SUPABASE_URL: "https://abcdefgh.supabase.co",
SUPABASE_ANON_KEY: "cole-aqui-a-chave-anon-public",
```

> **Nunca** cole no site a chave **service_role** (ou **secret**). Ela ignora todas as regras de segurança e daria acesso total à lista de leads para qualquer pessoa. A chave anon é feita para ficar pública; a proteção está no RLS do passo 2.

5. Publique (commit no `main`) e teste: abra `/relatorio/`, preencha o formulário com o seu e-mail e veja a linha nova em **Table Editor → leads**.

## 4. O PDF de cada edição

Há duas opções. Escolha uma e use sempre a mesma.

**Opção A · no próprio site (padrão, mais simples).** Coloque o arquivo em `relatorio/pdf/` com o nome `construexpert-relatorio-AAAA-MM.pdf`. A edição de novembro de 2026 já está lá (`relatorio/pdf/construexpert-relatorio-2026-11.pdf`).

**Opção B · Supabase Storage.**
1. **Storage** → **New bucket** → nome `relatorios`, marque **Public bucket**.
2. Envie o PDF.
3. Clique no arquivo → **Get URL** e cole o endereço em `assets/config.js`, em `PDFS`:

```js
PDFS: {
  "2026-11": "https://abcdefgh.supabase.co/storage/v1/object/public/relatorios/construexpert-relatorio-2026-11.pdf"
}
```

Nas duas opções o PDF fica acessível para quem tiver o link direto. O formulário serve para conhecer quem baixa, não para trancar o arquivo, e isso é intencional: o relatório é gratuito e feito para circular.

Ordem de prioridade do endereço do PDF: `PDFS` em `assets/config.js` → campo `pdf` em `relatorio/edicoes.json`.

## 5. Publicar uma edição nova (todo dia 15)

1. Suba o PDF (passo 4) e as imagens em `relatorio/img/`: `capa-AAAA-MM.jpg` (720 × 1019), `pagina-2-AAAA-MM.jpg` e `pagina-3-AAAA-MM.jpg` (720 × 631), `og-AAAA-MM.png` (1200 × 630).
2. Acrescente **uma linha** em `relatorio/edicoes.json` (a ordem não importa, o site ordena; não esqueça a vírgula no fim da linha anterior):

```json
[
{"edicao":"2026-11","numero":1,"mes":"Novembro de 2026", ...},
{"edicao":"2026-12","numero":2,"mes":"Dezembro de 2026","titulo":"Título da edição","dados_ate":"novembro de 2026","paginas":9,"publicado_em":"2026-12-15","pdf":"pdf/construexpert-relatorio-2026-12.pdf","capa":"img/capa-2026-12.jpg"}
]
```

Só com essa linha a edição nova já aparece na lista **05 Edições** com o selo "Mais recente", e o topo da página mostra o aviso "Já saiu a edição de …" com botão de download.

3. Para trocar a edição em destaque (hero, achados, prévias e imagem de compartilhamento), edite em `relatorio/index.html`:
   - `<body data-edicao="2026-11">` → nova edição (é a edição que o formulário principal entrega);
   - título, tese, `meta`, três achados, imagens das prévias e as tags `og:`/`twitter:` (imagem `og-AAAA-MM.png`).
4. A página inicial antiga não mostra a edição do mês (só o link para `relatorio/`): nada a trocar lá.

## 6. Exportar os leads em CSV

- **Pelo painel:** **Table Editor** → `leads` → botão **Export** → **Export to CSV**.
- **Por SQL** (com filtro): no **SQL Editor**, rode a consulta e use **Export → CSV** no resultado:

```sql
select created_at, nome, email, whatsapp, perfil, uf, edicao, origem,
       utm_source, utm_medium, utm_campaign, consentimento
from public.leads
where edicao = '2026-11'
order by created_at;
```

Resumos prontos: `select * from interno.leads_por_edicao;` e `select * from interno.leads_por_perfil;`.

**LGPD:** envie newsletter, WhatsApp ou e-mail de conteúdo só para quem tem `consentimento = true`. Atenda pedidos de exclusão apagando a linha no Table Editor.

## 7. Eventos para medir (sem pixel instalado)

As páginas novas empilham eventos em `window.dataLayer`, prontos para um Google Tag Manager, GA4 ou Meta Pixel no futuro:

| Evento | Quando |
|---|---|
| `ver_pagina_relatorio` | abriu a página do relatório |
| `abrir_formulario` | clicou num botão de download e o formulário abriu |
| `lead_enviado` | enviou o formulário (com perfil, UF e consentimento, sem e-mail) |
| `pdf_baixado` | o download foi disparado |
| `compartilhar` | clicou em WhatsApp, LinkedIn ou copiar link |
| `convite`, `clique` | clicou em newsletter/grupo, ou num card da home |

Links de divulgação com origem: acrescente `?utm_source=instagram&utm_medium=bio&utm_campaign=relatorio-2026-11` ao endereço **da página do relatório** (`/relatorio/`). A origem fica gravada junto com o lead. A página inicial antiga não guarda UTM, então não use a home como destino de campanha.

---

## Fase 2 sugerida

1. **E-mail automático com o PDF.** Uma Edge Function do Supabase disparada a cada lead novo (Database Webhook em `insert` na tabela `leads`) envia pelo Resend um e-mail com o link do PDF e o convite para a newsletter. Precisa: conta no Resend, domínio verificado (SPF/DKIM) e a chave do Resend guardada como *secret* da função, nunca no site.
2. **Domínio próprio.** Apontar `construexpert.com.br` (ou similar) para o GitHub Pages (arquivo `CNAME` + DNS) e trocar os endereços `xcix-xcix.github.io/construexpert` das tags `canonical` e `og:`. O mesmo domínio serve para o remetente do Resend.
3. **Integração com a newsletter.** Exportar quem tem consentimento para o Substack (importação de lista) uma vez por mês.
4. **Vídeo de 60 a 90 segundos** com os achados da edição no topo da página do relatório.
5. **Política de privacidade** em página própria, com link no rodapé e no formulário.
6. **Migrar para o visual claro** as páginas `para-marcas/` e `metodologia/` (e a home, se o fundador decidir), e trocar nelas o botão "Acesso grátis" da Eduzz pela escola.
