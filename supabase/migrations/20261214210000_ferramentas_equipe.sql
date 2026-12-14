-- Ferramentas da equipe na Área do fundador (/admin/), além do Mapa de Dores:
--   1. Anotar uma dor (equipe): fila de perguntas do WhatsApp, da feira e de leitores, que a sincronização leva ao Banco de Ideias.
--   2. Calendário de pautas e 3. Kit de redes (equipe): cópia das Pautas do ConstruExpert (Notion), atualizada pela sincronização diária.
--   4. Funil de patrocinadores (SÓ O FUNDADOR): cópia do funil do Notion; mudanças feitas no site voltam ao Notion na sincronização.
--   5. Metas do lançamento (equipe): alvo e prazo definidos pelo fundador; o número atual sai do banco.
--   6. Feira de bolso (equipe): roteiro, marcas expositoras (sem contato nem valores) e anotações de conversa na feira.
-- Tabelas sem política de RLS: só as funções abaixo leem e gravam. A sincronização grava com o conector do Supabase (serviço).

-- 1. Dores anotadas pela equipe
create table if not exists public.dores_equipe (
  id          uuid primary key default gen_random_uuid(),
  pergunta    text not null check (length(trim(pergunta)) between 8 and 600),
  origem      text not null check (origem in ('WhatsApp', 'Feira', 'Leitor', 'Fundador')),
  contexto    text,                         -- onde, quem perguntou, profissão
  tipo        text check (tipo in ('Conta de obra', 'Entenda', 'Como fazer', 'Negócio')),
  autor_id    uuid,
  autor_email text,
  status      text not null default 'fila' check (status in ('fila', 'no_banco', 'repetida')),
  notion_url  text,                         -- página criada no Banco de Ideias
  criado_em   timestamptz not null default now(),
  levado_em   timestamptz
);

-- 2 e 3. Pautas (calendário) com o kit de redes
create table if not exists public.pautas_equipe (
  numero        int primary key,
  data          date,
  escritor      text,
  tipo          text,
  titulo        text not null,
  tese          text,
  status        text,
  produto       text,
  publico       text,
  link_substack text,
  notion_url    text,
  kit           jsonb,                      -- {gerado_em, capa, alternativas[], legenda_feed, reels, tiktok, shorts_titulo, stories, chamada, midia_url, metricool[]}
  atualizado_em timestamptz not null default now()
);

-- 4. Funil de patrocinadores (só fundador)
create table if not exists public.funil_marcas (
  notion_id        text primary key,        -- id da página no Notion
  marca            text not null,
  onda             text, prioridade text, status text, tipo text, trilha text, outras_trilhas text, pacote text, feira text,
  o_que_vende      text, contato text, whatsapp text, email text,
  proximo_passo    text, data_proximo date, ultima_conversa date,
  valor_previsto   numeric, valor_fechado numeric, observacoes text,
  alterado_no_site boolean not null default false,   -- a sincronização leva ao Notion e volta para false
  atualizado_em    timestamptz not null default now()
);

-- 6. Anotações de conversa com marca (feira ou não)
create table if not exists public.anotacoes_marca (
  id          uuid primary key default gen_random_uuid(),
  notion_id   text,                         -- marca do funil, se houver
  marca       text not null,
  texto       text not null check (length(trim(texto)) between 3 and 1000),
  contato     text,
  autor_email text,
  levada_ao_notion boolean not null default false,
  criado_em   timestamptz not null default now()
);

-- 5. Metas
create table if not exists public.metas_equipe (
  chave   text primary key,
  rotulo  text not null,
  alvo    numeric,                          -- vazio = meta ainda não definida pelo fundador
  prazo   date,
  ordem   int not null default 50,
  atual_manual numeric,                     -- para metas sem número no banco (ex.: assinantes vindos do Instagram)
  fonte   text                              -- 'auto' ou 'manual'
);
insert into public.metas_equipe (chave, rotulo, alvo, prazo, ordem, fonte) values
  ('marcas_contatadas', 'marcas das ondas 1 e 2 contatadas', 30, '2026-12-18', 10, 'auto'),
  ('alunos',            'alunos cadastrados na escola',      300, '2026-12-31', 20, 'auto'),
  ('parceiros_fechados','parceiros fundadores fechados',     2,  '2027-02-15', 30, 'auto'),
  ('cadastros_relatorio','cadastros do Relatório de Mercado', null, null, 40, 'auto'),
  ('assinantes_instagram','assinantes novos vindos do Instagram', null, null, 50, 'manual')
on conflict (chave) do nothing;

alter table public.dores_equipe   enable row level security;
alter table public.pautas_equipe  enable row level security;
alter table public.funil_marcas   enable row level security;
alter table public.anotacoes_marca enable row level security;
alter table public.metas_equipe   enable row level security;
revoke all on public.dores_equipe, public.pautas_equipe, public.funil_marcas, public.anotacoes_marca, public.metas_equipe from anon, authenticated;

-- ---------- 1. Anotar uma dor ----------
create or replace function public.equipe_anotar_dor(p_pergunta text, p_origem text, p_contexto text default null, p_tipo text default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  perform public._exigir_equipe();
  if coalesce(length(trim(p_pergunta)), 0) < 8 then raise exception 'pergunta_curta'; end if;
  insert into public.dores_equipe (pergunta, origem, contexto, tipo, autor_id, autor_email)
  values (trim(p_pergunta), p_origem, nullif(trim(p_contexto), ''), nullif(p_tipo, ''), auth.uid(), (select email from public.profiles where id = auth.uid()))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.equipe_dores_anotadas(p_limite int default 30)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._exigir_equipe();
  return coalesce((select jsonb_agg(to_jsonb(d) - 'autor_id' order by d.criado_em desc)
    from (select * from public.dores_equipe order by criado_em desc limit least(coalesce(p_limite, 30), 200)) d), '[]'::jsonb);
end $$;

-- ---------- 2 e 3. Pautas e kit ----------
create or replace function public.equipe_pautas()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._exigir_equipe();
  return jsonb_build_object(
    'pautas', coalesce((select jsonb_agg(to_jsonb(p) order by p.data nulls last, p.numero) from public.pautas_equipe p), '[]'::jsonb),
    'atualizado_em', (select max(atualizado_em) from public.pautas_equipe));
end $$;

-- ---------- 4. Funil (só fundador) ----------
create or replace function public.admin_funil()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._exigir_admin();
  return jsonb_build_object(
    'marcas', coalesce((select jsonb_agg(to_jsonb(f) order by f.onda nulls last, f.prioridade nulls last, f.marca) from public.funil_marcas f), '[]'::jsonb),
    'anotacoes', coalesce((select jsonb_agg(to_jsonb(a) order by a.criado_em desc) from public.anotacoes_marca a), '[]'::jsonb),
    'atualizado_em', (select max(atualizado_em) from public.funil_marcas));
end $$;

create or replace function public.admin_funil_atualizar(p_notion_id text, p_status text, p_ultima_conversa date, p_proximo_passo text, p_data_proximo date)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public._exigir_admin();
  if p_status not in ('A contatar', 'Depois', 'Mensagem enviada', 'Reunião marcada', 'Proposta enviada', 'Fechado', 'Perdido') then raise exception 'status_invalido'; end if;
  update public.funil_marcas set status = p_status, ultima_conversa = p_ultima_conversa, proximo_passo = nullif(trim(p_proximo_passo), ''),
    data_proximo = p_data_proximo, alterado_no_site = true, atualizado_em = now()
  where notion_id = p_notion_id;
  if not found then raise exception 'marca_nao_encontrada'; end if;
end $$;

-- ---------- 5. Metas ----------
create or replace function public.equipe_metas()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._exigir_equipe();
  return coalesce((select jsonb_agg(jsonb_build_object('chave', m.chave, 'rotulo', m.rotulo, 'alvo', m.alvo, 'prazo', m.prazo, 'fonte', m.fonte,
    'atual', case m.chave
      when 'marcas_contatadas' then (select count(*) from public.funil_marcas where onda in ('Onda 1', 'Onda 2') and status not in ('A contatar', 'Depois'))
      when 'parceiros_fechados' then (select count(*) from public.funil_marcas where status = 'Fechado')
      when 'alunos' then (select count(*) from public.profiles where papel = 'aluno')
      when 'cadastros_relatorio' then (select count(*) from public.leads)
      else m.atual_manual end) order by m.ordem) from public.metas_equipe m), '[]'::jsonb);
end $$;

create or replace function public.admin_salvar_meta(p_chave text, p_alvo numeric, p_prazo date, p_atual_manual numeric default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public._exigir_admin();
  update public.metas_equipe set alvo = p_alvo, prazo = p_prazo,
    atual_manual = case when fonte = 'manual' then p_atual_manual else atual_manual end
  where chave = p_chave;
  if not found then raise exception 'meta_nao_encontrada'; end if;
end $$;

-- ---------- 6. Feira de bolso ----------
create or replace function public.equipe_feira()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._exigir_equipe();
  return jsonb_build_object(
    'marcas', coalesce((select jsonb_agg(jsonb_build_object('notion_id', f.notion_id, 'marca', f.marca, 'feira', f.feira, 'o_que_vende', f.o_que_vende, 'trilha', f.trilha) order by f.marca)
      from public.funil_marcas f where f.feira is not null and coalesce(f.status, '') <> 'Perdido'), '[]'::jsonb),
    'minhas_anotacoes', coalesce((select jsonb_agg(jsonb_build_object('marca', a.marca, 'texto', a.texto, 'contato', a.contato, 'criado_em', a.criado_em) order by a.criado_em desc)
      from public.anotacoes_marca a where a.autor_email = (select email from public.profiles where id = auth.uid())), '[]'::jsonb));
end $$;

create or replace function public.equipe_anotar_marca(p_notion_id text, p_marca text, p_texto text, p_contato text default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_marca text := nullif(trim(p_marca), '');
begin
  perform public._exigir_equipe();
  if p_notion_id is not null then select marca into v_marca from public.funil_marcas where notion_id = p_notion_id; end if;
  if v_marca is null then raise exception 'marca_obrigatoria'; end if;
  insert into public.anotacoes_marca (notion_id, marca, texto, contato, autor_email)
  values (p_notion_id, v_marca, trim(p_texto), nullif(trim(p_contato), ''), (select email from public.profiles where id = auth.uid()))
  returning id into v_id;
  return v_id;
end $$;

revoke execute on function public.equipe_anotar_dor(text, text, text, text), public.equipe_dores_anotadas(int), public.equipe_pautas(),
  public.admin_funil(), public.admin_funil_atualizar(text, text, date, text, date), public.equipe_metas(), public.admin_salvar_meta(text, numeric, date, numeric),
  public.equipe_feira(), public.equipe_anotar_marca(text, text, text, text) from public, anon;
grant execute on function public.equipe_anotar_dor(text, text, text, text), public.equipe_dores_anotadas(int), public.equipe_pautas(),
  public.admin_funil(), public.admin_funil_atualizar(text, text, date, text, date), public.equipe_metas(), public.admin_salvar_meta(text, numeric, date, numeric),
  public.equipe_feira(), public.equipe_anotar_marca(text, text, text, text) to authenticated;
