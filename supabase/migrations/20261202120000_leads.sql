-- ConstruExpert · leads do Relatório de Mercado
-- Migration 1/3. Rode pela CLI (supabase db push) ou cole no SQL Editor > New query > Run.
-- Pode rodar de novo sem estragar nada (comandos idempotentes).
--
-- Segurança: o site usa só a chave "anon public". Com o RLS abaixo, essa chave
-- consegue APENAS inserir linhas em public.leads. Ela não lê, não altera e não apaga nada.
-- Os leads só aparecem para o dono, no painel do Supabase (Table Editor / SQL Editor).

create extension if not exists pgcrypto;  -- gen_random_uuid() (já vem ligado no Supabase)

create table if not exists public.leads (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  nome          text,
  email         text not null,
  whatsapp      text,
  perfil        text,
  uf            text,
  edicao        text,
  origem        text,
  utm_source    text,
  utm_medium    text,
  utm_campaign  text,
  referrer      text,
  consentimento boolean not null default false,
  -- checagens simples (formato e tamanho), para barrar lixo enviado direto à API
  constraint leads_email_formato check (email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and char_length(email) <= 160),
  constraint leads_nome_tam      check (nome is null or char_length(nome) <= 120),
  constraint leads_whatsapp_tam  check (whatsapp is null or char_length(whatsapp) <= 20),
  constraint leads_perfil_tam    check (perfil is null or char_length(perfil) <= 60),
  constraint leads_uf_formato    check (uf is null or uf ~ '^[A-Z]{2}$'),
  constraint leads_edicao_formato check (edicao is null or edicao ~ '^[0-9]{4}-[0-9]{2}$'),
  constraint leads_textos_tam    check (
    coalesce(char_length(origem),0)       <= 60  and
    coalesce(char_length(utm_source),0)   <= 120 and
    coalesce(char_length(utm_medium),0)   <= 120 and
    coalesce(char_length(utm_campaign),0) <= 120 and
    coalesce(char_length(referrer),0)     <= 300
  )
);

comment on table public.leads is 'Leads do Relatório de Mercado ConstruExpert (formulário do site). Inserção pública via chave anon; leitura só pelo dono.';

-- Um registro por e-mail e edição: o segundo envio do mesmo e-mail para a mesma edição
-- é recusado (erro 409). O site ignora esse erro e libera o PDF do mesmo jeito.
create unique index if not exists leads_email_edicao_uniq on public.leads (lower(email), edicao);
create index if not exists leads_created_at_idx on public.leads (created_at desc);

-- RLS ligado: sem política, ninguém de fora acessa nada.
alter table public.leads enable row level security;

-- Permissões: o papel anon só pode INSERIR, e só nas colunas do formulário
-- (id e created_at são sempre preenchidos pelo banco).
revoke all on table public.leads from anon, authenticated;
grant insert (nome, email, whatsapp, perfil, uf, edicao, origem, utm_source, utm_medium, utm_campaign, referrer, consentimento)
  on table public.leads to anon;

drop policy if exists "anon pode inserir leads" on public.leads;
create policy "anon pode inserir leads"
  on public.leads
  for insert
  to anon
  with check (true);   -- o formato é garantido pelas constraints acima
-- Não existe política de SELECT, UPDATE ou DELETE: a chave anon não lê, não altera e não apaga.

-- Contagens só para o dono, num schema que a API não expõe.
-- Consulte no SQL Editor:  select * from interno.leads_por_edicao;
create schema if not exists interno;
revoke all on schema interno from public, anon, authenticated;

create or replace view interno.leads_por_edicao as
select
  edicao,
  coalesce(origem, '(sem origem)')        as origem,
  coalesce(utm_source, '(direto)')        as utm_source,
  count(*)                                 as leads,
  count(*) filter (where consentimento)    as com_consentimento,
  min(created_at)                          as primeiro,
  max(created_at)                          as ultimo
from public.leads
group by 1, 2, 3
order by 1 desc, 4 desc;

create or replace view interno.leads_por_perfil as
select edicao, coalesce(perfil, '(não informado)') as perfil, coalesce(uf, '–') as uf, count(*) as leads
from public.leads
group by 1, 2, 3
order by 1 desc, 4 desc;

revoke all on all tables in schema interno from public, anon, authenticated;
