# Escola ConstruExpert · passo a passo para o fundador

A escola roda inteira no próprio site (GitHub Pages) com o Supabase por trás:

- **Login sem senha:** link mágico por e-mail.
- **Catálogo por profissão:** grátis e pago.
- **Pagamento:** Pix e cartão parcelado pelo Asaas.
- **Área do aluno:** cursos, progresso e certificados com código de verificação.
- **Painel do patrocinador:** só números gerais e contatos de quem autorizou.

Nada disso funciona antes das chaves. Sem elas, as páginas da escola mostram "A escola está em configuração" e nada quebra. Mas os e-books saíram de `materiais/`, então **não publique esta branch antes de concluir os passos 1 a 6**.

## Mapa

| Onde | O quê |
|---|---|
| `escola/` | Catálogo com abas por profissão (`?p=pedreiro-pintor`) |
| `curso/?p=slug` | Página de oferta: o que você recebe, para quem é, aulas, preço, FAQ, CTA. Grátis → login e acesso na hora. Pago → login e checkout |
| `entrar/` | Link mágico; no primeiro acesso pede nome, perfil, WhatsApp, UF e os dois consentimentos. `?completar=1` edita os dados |
| `aluno/` | Meus cursos, progresso, certificados, pagamentos em aberto |
| `aula/?a=id` | Player (Panda ou Bunny), texto, arquivo, "marcar como concluída", próxima aula |
| `certificado/?c=código` | Verificação pública |
| `patrocinador/` | Painel da marca: inscritos, por perfil e UF, conclusões, contatos autorizados e CSV |
| `supabase/migrations/` | Banco: leads, plataforma, Storage privado |
| `supabase/seed.sql` | Dados de exemplo (marcados `exemplo = true`) |
| `supabase/functions/checkout` | Cria a cobrança no Asaas |
| `supabase/functions/asaas-webhook` | Recebe a confirmação e libera ou revoga o acesso |
| `supabase/functions/_shared/pagamento/` | Gateway isolado (interface + Asaas). Trocar de provedor = novo arquivo aqui |
| `supabase/functions/_shared/nota-fiscal.ts` | **Ponto da nota fiscal** (hoje não emite) |

---

## 1. Projeto no Supabase

1. supabase.com → **New project** → região **South America (São Paulo)**. Guarde a senha do banco num cofre.
2. Instale a CLI no seu computador (`npm i -g supabase` ou `brew install supabase/tap/supabase`).
3. Na pasta do repositório:

```bash
supabase login
supabase link --project-ref SEU_PROJECT_REF      # o ref está na URL do painel
supabase db push                                  # roda supabase/migrations em ordem
```

4. Dados de exemplo (opcional, recomendado para ver tudo funcionando): no painel, **SQL Editor** → cole `supabase/seed.sql` → **Run**.
   Antes de divulgar, troque ou apague o que tem o selo **Exemplo**: Kit de gestão, trilha e patrocinador fictícios. Nos e-books e no minicurso, os textos são reais.

Sem a CLI dá para fazer o mesmo colando no SQL Editor, nesta ordem: `20261202120000_leads.sql`, `20261203090000_plataforma.sql`, `20261203090100_storage.sql`, depois `seed.sql`.

## 2. Chaves no site

Em **Project Settings → API**, copie a **Project URL** e a chave **anon public** (ou **publishable**) para `assets/config.js`:

```js
SUPABASE_URL: "https://SEU_REF.supabase.co",
SUPABASE_ANON_KEY: "a-chave-anon-public",
```

**Nunca** coloque no site a chave `service_role`/`secret`. Ela só vai nas funções (passo 5), que o Supabase já preenche sozinho.

## 3. Link mágico e e-mail

1. **Authentication → Sign In / Providers → Email**: deixe **Enable email provider** ligado. **Confirm email** pode ficar ligado (o link mágico já confirma).
2. **Authentication → URL Configuration**:
   - **Site URL**: o endereço do site (hoje `https://xcix-xcix.github.io/construexpert/`, depois o domínio próprio).
   - **Redirect URLs**: acrescente `https://xcix-xcix.github.io/construexpert/entrar/**` (e o mesmo para o domínio próprio).
3. **Authentication → Emails → Magic Link**: troque o texto para português. Sugestão: assunto "Seu link de acesso à Escola ConstruExpert"; corpo com o botão `{{ .ConfirmationURL }}`.
4. **Remetente próprio (obrigatório antes de abrir ao público):** o e-mail padrão do Supabase tem limite baixo de envios por hora e serve só para teste. Em **Authentication → Emails → SMTP Settings**, ligue o **Custom SMTP** com um serviço como Resend, Brevo ou Amazon SES, usando um remetente do domínio próprio (ex.: `escola@construexpert.org`). No provedor, valide SPF e DKIM do domínio.
5. Se usar um domínio próprio no site, configure o CNAME no GitHub Pages e atualize Site URL e Redirect URLs.

## 4. Arquivos privados (e-books e materiais)

1. **Storage**: o bucket `conteudo` (privado) é criado pela migration.
2. Envie os 6 e-books para a pasta `ebooks/` do bucket, com estes nomes:
   - `como-orcar-e-cobrar-o-servico.pdf`
   - `7-erros-que-fazem-o-profissional-perder-dinheiro.pdf`
   - `checklist-antes-de-comecar-o-servico.pdf`
   - `checklist-de-seguranca-basica-no-canteiro.pdf`
   - `como-ler-planta-e-projeto-no-canteiro.pdf`
   - `como-ser-encontrado.pdf`

   Os PDFs saíram do site, mas continuam no histórico do git. Para recuperá-los: `git show main:materiais/como-ser-encontrado.pdf > como-ser-encontrado.pdf` (um por arquivo).
3. Kit Orçar, Cobrar e Controlar a Obra (slug `kit-de-gestao`): a planilha sobe pela Área do fundador (aula 1, Material); os links de duplicar do Notion vão no texto das aulas 2 e 3 e viram link clicável.

O site nunca recebe o endereço permanente. Ele pede uma URL assinada que vale 60 segundos, e o Storage só assina para quem tem acesso ativo ao produto.

## 5. Funções e Asaas

### Conta Asaas sandbox (testes)
1. Crie uma conta em sandbox.asaas.com.
2. Em **Integrações → Chave de API**, gere a chave de sandbox.
3. Grave os segredos e publique as funções:

```bash
supabase secrets set ASAAS_API_KEY='$aact_...sandbox...' ASAAS_AMBIENTE=sandbox \
  ASAAS_WEBHOOK_TOKEN='um-token-longo-aleatorio' SITE_ORIGINS='https://xcix-xcix.github.io'
supabase functions deploy checkout
supabase functions deploy asaas-webhook --no-verify-jwt
```

4. No Asaas: **Integrações → Webhooks → Adicionar**:
   - URL: `https://SEU_REF.supabase.co/functions/v1/asaas-webhook`
   - Token de autenticação: o mesmo `ASAAS_WEBHOOK_TOKEN`
   - Versão da API: v3
   - Fila: sequencial
   - Eventos de cobrança: pelo menos `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`, `PAYMENT_REFUNDED` e `PAYMENT_CHARGEBACK_REQUESTED` (pode marcar todos; os demais ficam registrados e não mudam acesso).
5. Teste: compre o Kit de exemplo com o CPF de teste e pague o Pix pelo painel sandbox (**Cobranças → … → Confirmar recebimento**). A tela do Pix confirma sozinha em até 5 segundos.

### Produção
1. Com a conta Asaas aprovada, gere a chave de produção.
2. Rode `supabase secrets set ASAAS_API_KEY='$aact_...prod...' ASAAS_AMBIENTE=producao`.
3. Cadastre o webhook de novo na conta de produção, com a mesma URL e o mesmo token.
4. Faça uma compra real de valor baixo e estorne para conferir a revogação.

Como o pagamento funciona:
- **Pix:** à vista, com QR e copia e cola na própria página.
- **Cartão:** parcelado até o máximo do produto, e os dados do cartão são digitados **na página do Asaas**, nunca no site.
- **CPF/CNPJ:** fica só no Asaas.
- **Liberação:** o acesso só é liberado pelo webhook.
- **Eventos repetidos:** o mesmo evento nunca é aplicado duas vezes (tabela `pagamentos`).
- **Estorno e chargeback:** revogam o acesso de compra.

### Nota fiscal (fica para depois)
A emissão entra em `supabase/functions/_shared/nota-fiscal.ts`, chamada pelo webhook logo após liberar o acesso. O campo `pedidos.nota_fiscal_status` já existe (hoje `pendente`). Quando o contador definir o modelo, implemente ali sem mexer no resto. Opções: NFS-e do próprio Asaas, emissor da prefeitura, eNotas, Focus NFe.

## 6. Vídeos (Panda Video ou Bunny Stream)

1. Envie o vídeo ao provedor e copie a **URL de embed** do player:
   - Panda: `https://player-vz-....tv.pandavideo.com.br/embed/?v=...`
   - Bunny: `https://iframe.mediadelivery.net/embed/LIB/ID`
2. No Supabase, **Table Editor → `aulas_conteudo`**: na linha da aula, preencha `video_provedor` (`panda` ou `bunny`) e `video_embed_url`. Na tabela `aulas`, deixe `tipo = video`.
3. No provedor, restrinja o player ao domínio do site (Panda: "domínios permitidos"; Bunny: "Allowed referrers"). A chave de API do provedor **não** vai para o site: só a URL de embed.
4. Os players aceitos estão em `VIDEO_HOSTS` em `assets/config.js`. Endereços de outros domínios não são exibidos.

## 7. Cadastrar sem código (pelo painel do Supabase)

Tudo pelo **Table Editor**:

| Para | Tabela | Campos principais |
|---|---|---|
| Curso, minicurso, e-book, kit ou trilha | `produtos` | `slug` (endereço: `/curso/?p=slug`), `tipo`, `titulo`, `subtitulo`, `descricao`, `capa_url` (opcional), `gratuito`, `preco_centavos` (R$ 47 = 4700), `parcelas_max`, `emite_certificado`, `carga_horaria_horas`, `entidade_chanceladora` (opcional), `oferta` (JSON abaixo), `publicado` (só aparece com `true`), `ordem` |
| Em quais abas aparece | `produto_profissoes` | uma linha por profissão (`pedreiro-pintor`, `mestre-obras`, `engenheiro-arquiteto`, `loja-industria`) |
| Módulos (opcional) | `modulos` | `produto_id`, `titulo`, `ordem` |
| Aulas | `aulas` | `produto_id`, `modulo_id` (opcional), `titulo`, `ordem`, `tipo` (`video`, `texto`, `arquivo`), `duracao_min`, `previa` (amostra aberta) |
| Conteúdo da aula | `aulas_conteudo` | `aula_id`, `video_provedor` + `video_embed_url`, ou `texto` (parágrafos, `## título`, `- item`), ou `arquivo_path` (caminho no bucket) + `arquivo_nome`; `aviso` (opcional) |
| Marca parceira | `patrocinadores` | `nome`, `slug`, `site`, `logo_url` |
| Trilha patrocinada | `produtos` | `tipo = trilha`, `gratuito = true`, `patrocinador_id` = id da marca |
| Login da marca | `profiles` | depois que a pessoa da marca entrar uma vez pelo `/entrar/`, mude na linha dela `papel = patrocinador` e `patrocinador_id` = id da marca. Ela passa a ver `/patrocinador/` só da trilha dela |
| Cortesia (acesso grátis a um curso pago) | `acessos` | `user_id`, `produto_id`, `origem = cortesia`, `status = ativo` |

JSON do campo `oferta` (todos opcionais):

```json
{"prova":["6 aulas curtas","Certificado","Acesso imediato"],
 "recebe":["..."], "para_quem":["..."], "nao_e_para":["..."],
 "faq":[{"p":"Pergunta?","r":"Resposta."}]}
```

Capas: imagens leves (JPG de ~360 px de largura) em `escola/img/capas/` do repositório, ou em um bucket público; `capa_url` relativo começa com `../`.

## 8. Dados e LGPD

- **Consentimentos separados:** `consent_ce` (conteúdos do ConstruExpert) e `consent_parceiros` (contato de marcas parceiras). Os dois vêm desmarcados e podem ser mudados em `/entrar/?completar=1`.
- **O que o patrocinador vê:** só agregados da própria trilha, com grupos menores que 3 pessoas somados em "Outros", e a lista de quem marcou `consent_parceiros`. Retirou o consentimento, sai da lista na hora.
- **Visão única de contatos:** SQL Editor → `select * from interno.contatos;` une os leads do relatório e os perfis da escola pelo e-mail.
- **Exclusão:** apague o usuário em **Authentication → Users** (o perfil, os acessos e o progresso saem junto) e o lead em `leads`.

## 9. Testes que foram feitos (local, com o Supabase simulado)

- **SQL** (Postgres 16 com imitação do Supabase): 61 verificações de RLS por papel: anon, aluno sem acesso, aluno com acesso, patrocinador A × B e service_role.
- **Funções Deno:** 13 testes com Asaas e banco simulados (Pix, cartão 3x, cliente reaproveitado, CPF inválido, webhook com token errado, evento repetido, estorno, chargeback, banco fora do ar).
- **Ponta a ponta (Playwright):** 61 verificações. O site conversa com um Supabase simulado que roda as funções SQL **reais**, mais as funções Deno **reais** e o Asaas simulado: cadastro por link mágico, minicurso até o certificado, download de e-book por URL assinada, compra no Pix confirmada pelo webhook, cartão 3x, painel do patrocinador com CSV e redirecionamentos dos endereços antigos.

## Depois

- Nota fiscal (passo 5).
- Domínio próprio e e-mail transacional com o domínio (passo 3).
- E-mail automático de boas-vindas e de "pagamento confirmado" (Edge Function + Resend).
- Cupons de desconto e área administrativa simples (hoje o cadastro é pelo Table Editor).
- App: a área do aluno já funciona no celular. Um app (PWA instalável ou nativo) pode vir depois, reaproveitando as mesmas funções do banco.
