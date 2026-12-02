-- ConstruExpert · plataforma da escola (migration 2/3)
-- Catálogo por profissão, produtos (grátis e pagos), módulos e aulas, acessos, progresso,
-- certificados, pedidos e eventos de pagamento, patrocinadores com painel só de agregados.
--
-- Regras de segurança (RLS):
--   * visitante (anon) e aluno (authenticated) só LEEM o catálogo publicado;
--   * conteúdo das aulas (vídeo, texto, arquivo) só com acesso ativo ao produto (ou aula marcada como prévia);
--   * cada aluno lê só o próprio perfil, acessos, progresso, certificados e pedidos;
--   * nada é gravado direto nas tabelas pelo site: toda escrita passa por funções (RPC) que conferem as regras;
--   * pagamentos, clientes do gateway e liberação por compra só pela chave service_role (funções do servidor);
--   * patrocinador vê só agregados e leads com consentimento da trilha dele, por funções que conferem o vínculo.
-- O cadastro de cursos, aulas, trilhas e patrocinadores é feito pelo dono no painel do Supabase (Table Editor).

-- =====================================================================
-- 1. Catálogo
-- =====================================================================
create table if not exists public.profissoes (
  id        text primary key check (id ~ '^[a-z0-9-]+$'),
  nome      text not null,
  descricao text,
  ordem     integer not null default 0
);
comment on table public.profissoes is 'Abas do catálogo da escola. id é o identificador usado na URL (ex.: pedreiro-pintor).';

create table if not exists public.patrocinadores (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null,
  slug       text not null unique check (slug ~ '^[a-z0-9-]+$'),
  site       text,
  logo_url   text,
  ativo      boolean not null default true,
  exemplo    boolean not null default false,
  created_at timestamptz not null default now()
);
comment on table public.patrocinadores is 'Marcas que apresentam trilhas. O acesso ao painel é dado em profiles (papel = patrocinador + patrocinador_id).';

create table if not exists public.produtos (
  id                    uuid primary key default gen_random_uuid(),
  slug                  text not null unique check (slug ~ '^[a-z0-9-]+$'),
  tipo                  text not null check (tipo in ('ebook','relatorio','minicurso','curso','trilha','kit')),
  titulo                text not null,
  subtitulo             text,
  descricao             text,
  capa_url              text,
  link_externo          text,             -- se preenchido, o card do catálogo leva para este endereço (ex.: ../relatorio/)
  gratuito              boolean not null default true,
  preco_centavos        integer not null default 0 check (preco_centavos >= 0),
  parcelas_max          smallint not null default 1 check (parcelas_max between 1 and 12),
  patrocinador_id       uuid references public.patrocinadores(id) on delete set null,
  emite_certificado     boolean not null default false,
  entidade_chanceladora text,             -- nome da entidade que chancela o certificado (opcional)
  carga_horaria_horas   numeric(5,1),
  oferta                jsonb not null default '{}'::jsonb,
  -- oferta: {"recebe":["..."], "para_quem":["..."], "nao_e_para":["..."], "faq":[{"p":"...","r":"..."}], "prova":["..."]}
  publicado             boolean not null default false,
  ordem                 integer not null default 0,
  exemplo               boolean not null default false,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint produtos_preco_coerente check (
    (gratuito and preco_centavos = 0) or (not gratuito and preco_centavos > 0)
  )
);
comment on column public.produtos.preco_centavos is 'Preço à vista no Pix, em centavos (R$ 47,00 = 4700). Zero quando gratuito.';
comment on column public.produtos.parcelas_max is 'Máximo de parcelas no cartão (1 = só à vista).';

create table if not exists public.produto_profissoes (
  produto_id   uuid not null references public.produtos(id) on delete cascade,
  profissao_id text not null references public.profissoes(id) on delete cascade,
  primary key (produto_id, profissao_id)
);

create table if not exists public.modulos (
  id         uuid primary key default gen_random_uuid(),
  produto_id uuid not null references public.produtos(id) on delete cascade,
  titulo     text not null,
  ordem      integer not null default 0
);

create table if not exists public.aulas (
  id          uuid primary key default gen_random_uuid(),
  produto_id  uuid not null references public.produtos(id) on delete cascade,
  modulo_id   uuid references public.modulos(id) on delete set null,
  titulo      text not null,
  ordem       integer not null default 0,
  tipo        text not null default 'video' check (tipo in ('video','texto','arquivo')),
  duracao_min integer,
  previa      boolean not null default false,   -- aula aberta como amostra, sem acesso
  publicado   boolean not null default true
);
comment on table public.aulas is 'Dados públicos da aula (título, ordem, duração). O conteúdo fica em aulas_conteudo, protegido.';

create table if not exists public.aulas_conteudo (
  aula_id         uuid primary key references public.aulas(id) on delete cascade,
  video_provedor  text check (video_provedor in ('panda','bunny')),
  video_embed_url text,      -- URL de embed do player (Panda Video ou Bunny Stream)
  texto           text,      -- texto da aula (parágrafos, "## título", "- item")
  arquivo_path    text,      -- caminho no bucket privado "conteudo" do Storage (ex.: ebooks/como-orcar.pdf)
  arquivo_nome    text,      -- nome amigável do arquivo para o download
  aviso           text       -- aviso exibido no topo da aula (ex.: vídeo em gravação)
);

create index if not exists aulas_produto_idx on public.aulas (produto_id, ordem);
create index if not exists modulos_produto_idx on public.modulos (produto_id, ordem);

-- =====================================================================
-- 2. Pessoas
-- =====================================================================
create table if not exists public.profiles (
  id                    uuid primary key references auth.users(id) on delete cascade,
  email                 text not null,
  nome                  text check (nome is null or char_length(nome) <= 120),
  whatsapp              text check (whatsapp is null or char_length(whatsapp) <= 20),
  perfil                text check (perfil is null or perfil in ('pedreiro-pintor','eletricista-encanador','mestre-obras','engenheiro-arquiteto','loja-industria','outro')),
  uf                    text check (uf is null or uf ~ '^[A-Z]{2}$'),
  consent_ce            boolean not null default false,  -- receber conteúdos do ConstruExpert
  consent_parceiros     boolean not null default false,  -- ser contatado por marcas parceiras (separado, desmarcado por padrão)
  consent_atualizado_em timestamptz,
  origem                text,
  utm_source            text,
  utm_medium            text,
  utm_campaign          text,
  referrer              text,
  papel                 text not null default 'aluno' check (papel in ('aluno','patrocinador','admin')),
  patrocinador_id       uuid references public.patrocinadores(id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint profiles_patrocinador_coerente check (papel <> 'patrocinador' or patrocinador_id is not null)
);
create index if not exists profiles_email_idx on public.profiles (lower(email));
comment on column public.profiles.papel is 'aluno (padrão) ou patrocinador (com patrocinador_id). Só o dono altera, pelo painel.';

-- =====================================================================
-- 3. Acessos, progresso, certificados
-- =====================================================================
create table if not exists public.acessos (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  produto_id    uuid not null references public.produtos(id) on delete cascade,
  origem        text not null check (origem in ('gratis','compra','patrocinio','cortesia')),
  status        text not null default 'ativo' check (status in ('ativo','revogado')),
  pagamento_ref text,
  created_at    timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  revogado_em   timestamptz,
  unique (user_id, produto_id)
);
create index if not exists acessos_produto_idx on public.acessos (produto_id, status);

create table if not exists public.progresso (
  user_id      uuid not null references auth.users(id) on delete cascade,
  aula_id      uuid not null references public.aulas(id) on delete cascade,
  produto_id   uuid not null references public.produtos(id) on delete cascade,
  concluida_em timestamptz not null default now(),
  primary key (user_id, aula_id)
);
create index if not exists progresso_produto_idx on public.progresso (user_id, produto_id);

create table if not exists public.certificados (
  id                    uuid primary key default gen_random_uuid(),
  codigo                text not null unique,
  user_id               uuid not null references auth.users(id) on delete cascade,
  produto_id            uuid not null references public.produtos(id) on delete cascade,
  nome_aluno            text not null,
  produto_titulo        text not null,
  carga_horaria_horas   numeric(5,1),
  entidade_chanceladora text,
  emitido_em            timestamptz not null default now(),
  unique (user_id, produto_id)
);

-- =====================================================================
-- 4. Pagamentos (escritos só pelas funções do servidor)
-- =====================================================================
create table if not exists public.clientes_gateway (
  user_id     uuid not null references auth.users(id) on delete cascade,
  provedor    text not null,
  cliente_ref text not null,
  created_at  timestamptz not null default now(),
  primary key (user_id, provedor)
);
comment on table public.clientes_gateway is 'Id do cliente no gateway (ex.: cus_... do Asaas). CPF/CNPJ fica só no gateway.';

create table if not exists public.pedidos (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references auth.users(id) on delete cascade,
  produto_id         uuid not null references public.produtos(id),
  valor_centavos     integer not null check (valor_centavos > 0),
  forma              text not null check (forma in ('PIX','CREDIT_CARD')),
  parcelas           smallint not null default 1 check (parcelas between 1 and 12),
  provedor           text not null default 'asaas',
  cliente_ref        text,
  cobranca_ref       text,
  parcelamento_ref   text,
  link_pagamento     text,
  pix_payload        text,
  pix_expira_em      timestamptz,
  status             text not null default 'criado' check (status in ('criado','aguardando','pago','estornado','cancelado','erro')),
  nota_fiscal_status text not null default 'pendente' check (nota_fiscal_status in ('pendente','nao_aplicavel','emitida','erro')),
  created_at         timestamptz not null default now(),
  atualizado_em      timestamptz not null default now()
);
create index if not exists pedidos_user_idx on public.pedidos (user_id, created_at desc);
create index if not exists pedidos_cobranca_idx on public.pedidos (provedor, cobranca_ref);
comment on column public.pedidos.nota_fiscal_status is 'NOTA FISCAL: ponto de integração futura (definição do contador). Hoje fica "pendente".';

create table if not exists public.pagamentos (
  id             uuid primary key default gen_random_uuid(),
  provedor       text not null,
  evento_id      text not null,
  evento         text not null,
  acao           text not null default 'nenhuma' check (acao in ('liberar','revogar','nenhuma')),
  cobranca_ref   text,
  pedido_id      uuid references public.pedidos(id),
  valor_centavos integer,
  payload        jsonb,
  processado     boolean not null default false,
  resultado      text,
  recebido_em    timestamptz not null default now(),
  processado_em  timestamptz,
  unique (provedor, evento_id)
);
comment on table public.pagamentos is 'Todo evento recebido do gateway (webhook). Idempotente por (provedor, evento_id).';

-- =====================================================================
-- 5. Funções auxiliares
-- =====================================================================
create or replace function public.tem_acesso(p_produto uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.acessos
    where user_id = auth.uid() and produto_id = p_produto and status = 'ativo'
  );
$$;

create or replace function public.meu_patrocinador()
returns uuid language sql stable security definer set search_path = public, pg_temp as $$
  select patrocinador_id from public.profiles
  where id = auth.uid() and papel = 'patrocinador';
$$;

create or replace function public.pode_ler_arquivo(p_path text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1
    from public.aulas_conteudo c
    join public.aulas a on a.id = c.aula_id
    join public.produtos p on p.id = a.produto_id
    where c.arquivo_path = p_path
      and a.publicado and p.publicado
      and (a.previa or public.tem_acesso(a.produto_id))
  );
$$;

create or replace function public.tocar_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

drop trigger if exists produtos_updated on public.produtos;
create trigger produtos_updated before update on public.produtos for each row execute function public.tocar_updated_at();
drop trigger if exists profiles_updated on public.profiles;
create trigger profiles_updated before update on public.profiles for each row execute function public.tocar_updated_at();

-- Novo usuário (link mágico): cria o perfil com os dados enviados no cadastro (options.data)
-- e completa com o lead do Relatório de Mercado de mesmo e-mail, se existir.
create or replace function public.criar_perfil_novo_usuario()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  l record;
  v_perfil text := m->>'perfil';
  v_uf text := upper(coalesce(m->>'uf',''));
begin
  select nome, whatsapp, uf, consentimento into l
  from public.leads where lower(email) = lower(new.email)
  order by created_at desc limit 1;

  if v_perfil not in ('pedreiro-pintor','eletricista-encanador','mestre-obras','engenheiro-arquiteto','loja-industria','outro') then v_perfil := null; end if;
  if v_uf !~ '^[A-Z]{2}$' then v_uf := null; end if;

  insert into public.profiles (id, email, nome, whatsapp, perfil, uf, consent_ce, consent_parceiros, consent_atualizado_em,
                               origem, utm_source, utm_medium, utm_campaign, referrer)
  values (
    new.id,
    lower(new.email),
    left(nullif(trim(coalesce(m->>'nome', l.nome, '')), ''), 120),
    left(nullif(trim(coalesce(m->>'whatsapp', l.whatsapp, '')), ''), 20),
    v_perfil,
    coalesce(v_uf, l.uf),
    coalesce((m->>'consent_ce')::boolean, l.consentimento, false),
    coalesce((m->>'consent_parceiros')::boolean, false),
    case when m ? 'consent_ce' or m ? 'consent_parceiros' then now() end,
    left(m->>'origem', 60), left(m->>'utm_source', 120), left(m->>'utm_medium', 120),
    left(m->>'utm_campaign', 120), left(m->>'referrer', 300)
  )
  on conflict (id) do nothing;
  return new;
exception when others then
  -- nunca impedir o login por causa do perfil: cria o mínimo
  insert into public.profiles (id, email) values (new.id, lower(new.email)) on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario after insert on auth.users
  for each row execute function public.criar_perfil_novo_usuario();

-- =====================================================================
-- 6. RLS
-- =====================================================================
alter table public.profissoes         enable row level security;
alter table public.patrocinadores     enable row level security;
alter table public.produtos           enable row level security;
alter table public.produto_profissoes enable row level security;
alter table public.modulos            enable row level security;
alter table public.aulas              enable row level security;
alter table public.aulas_conteudo     enable row level security;
alter table public.profiles           enable row level security;
alter table public.acessos            enable row level security;
alter table public.progresso          enable row level security;
alter table public.certificados       enable row level security;
alter table public.clientes_gateway   enable row level security;
alter table public.pedidos            enable row level security;
alter table public.pagamentos         enable row level security;

-- Permissões de tabela: leitura apenas; escrita só por função. (O Supabase dá ALL por padrão; tiramos.)
revoke all on public.profissoes, public.patrocinadores, public.produtos, public.produto_profissoes,
              public.modulos, public.aulas, public.aulas_conteudo, public.profiles, public.acessos,
              public.progresso, public.certificados, public.clientes_gateway, public.pedidos, public.pagamentos
  from anon, authenticated;
grant select on public.profissoes, public.patrocinadores, public.produtos, public.produto_profissoes,
               public.modulos, public.aulas to anon, authenticated;
grant select on public.aulas_conteudo, public.profiles, public.acessos, public.progresso,
               public.certificados, public.pedidos to authenticated;
grant update (nome, whatsapp, perfil, uf, consent_ce, consent_parceiros) on public.profiles to authenticated;

drop policy if exists "catalogo: profissoes" on public.profissoes;
create policy "catalogo: profissoes" on public.profissoes for select to anon, authenticated using (true);
drop policy if exists "catalogo: patrocinadores ativos" on public.patrocinadores;
create policy "catalogo: patrocinadores ativos" on public.patrocinadores for select to anon, authenticated using (ativo);
drop policy if exists "catalogo: produtos publicados" on public.produtos;
create policy "catalogo: produtos publicados" on public.produtos for select to anon, authenticated using (publicado);
drop policy if exists "catalogo: produto_profissoes" on public.produto_profissoes;
create policy "catalogo: produto_profissoes" on public.produto_profissoes for select to anon, authenticated
  using (exists (select 1 from public.produtos p where p.id = produto_id and p.publicado));
drop policy if exists "catalogo: modulos" on public.modulos;
create policy "catalogo: modulos" on public.modulos for select to anon, authenticated
  using (exists (select 1 from public.produtos p where p.id = produto_id and p.publicado));
drop policy if exists "catalogo: aulas" on public.aulas;
create policy "catalogo: aulas" on public.aulas for select to anon, authenticated
  using (publicado and exists (select 1 from public.produtos p where p.id = produto_id and p.publicado));
drop policy if exists "conteudo: com acesso ativo" on public.aulas_conteudo;
create policy "conteudo: com acesso ativo" on public.aulas_conteudo for select to authenticated
  using (exists (select 1 from public.aulas a join public.produtos p on p.id = a.produto_id
                 where a.id = aula_id and a.publicado and p.publicado
                   and (a.previa or public.tem_acesso(a.produto_id))));

drop policy if exists "perfil: o próprio" on public.profiles;
create policy "perfil: o próprio" on public.profiles for select to authenticated using (id = auth.uid());
drop policy if exists "perfil: atualiza o próprio" on public.profiles;
create policy "perfil: atualiza o próprio" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
drop policy if exists "acessos: os próprios" on public.acessos;
create policy "acessos: os próprios" on public.acessos for select to authenticated using (user_id = auth.uid());
drop policy if exists "progresso: o próprio" on public.progresso;
create policy "progresso: o próprio" on public.progresso for select to authenticated using (user_id = auth.uid());
drop policy if exists "certificados: os próprios" on public.certificados;
create policy "certificados: os próprios" on public.certificados for select to authenticated using (user_id = auth.uid());
drop policy if exists "pedidos: os próprios" on public.pedidos;
create policy "pedidos: os próprios" on public.pedidos for select to authenticated using (user_id = auth.uid());
-- clientes_gateway e pagamentos: sem política = ninguém de fora lê.

-- =====================================================================
-- 7. Funções chamadas pelo site (RPC). Todas devolvem jsonb.
-- =====================================================================

-- Cartão de produto para o catálogo
create or replace function public._produto_card(p public.produtos)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'id', p.id, 'slug', p.slug, 'tipo', p.tipo, 'titulo', p.titulo, 'subtitulo', p.subtitulo,
    'capa_url', p.capa_url, 'link_externo', p.link_externo, 'gratuito', p.gratuito,
    'preco_centavos', p.preco_centavos, 'parcelas_max', p.parcelas_max,
    'carga_horaria_horas', p.carga_horaria_horas, 'emite_certificado', p.emite_certificado,
    'exemplo', p.exemplo, 'ordem', p.ordem,
    'aulas', (select count(*) from public.aulas a where a.produto_id = p.id and a.publicado),
    'profissoes', coalesce((select jsonb_agg(pp.profissao_id order by pp.profissao_id) from public.produto_profissoes pp where pp.produto_id = p.id), '[]'::jsonb),
    'patrocinador', (select jsonb_build_object('nome', s.nome, 'slug', s.slug, 'site', s.site, 'logo_url', s.logo_url, 'exemplo', s.exemplo)
                     from public.patrocinadores s where s.id = p.patrocinador_id and s.ativo)
  );
$$;

create or replace function public.catalogo()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'profissoes', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'descricao', descricao) order by ordem, nome) from public.profissoes), '[]'::jsonb),
    'produtos', coalesce((select jsonb_agg(public._produto_card(p) order by p.ordem, p.titulo) from public.produtos p where p.publicado), '[]'::jsonb)
  );
$$;

create or replace function public.produto_detalhe(p_slug text)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  p public.produtos;
  v_uid uuid := auth.uid();
  v jsonb;
begin
  select * into p from public.produtos where slug = p_slug and publicado;
  if not found then return jsonb_build_object('erro', 'nao_encontrado'); end if;
  v := public._produto_card(p) || jsonb_build_object(
    'descricao', p.descricao,
    'oferta', p.oferta,
    'entidade_chanceladora', p.entidade_chanceladora,
    'modulos', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'titulo', m.titulo, 'aulas', coalesce((
        select jsonb_agg(jsonb_build_object('id', a.id, 'titulo', a.titulo, 'tipo', a.tipo, 'duracao_min', a.duracao_min, 'previa', a.previa) order by a.ordem)
        from public.aulas a where a.modulo_id = m.id and a.publicado), '[]'::jsonb)) order by m.ordem)
      from public.modulos m where m.produto_id = p.id), '[]'::jsonb),
    'aulas_sem_modulo', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'titulo', a.titulo, 'tipo', a.tipo, 'duracao_min', a.duracao_min, 'previa', a.previa) order by a.ordem)
      from public.aulas a where a.produto_id = p.id and a.modulo_id is null and a.publicado), '[]'::jsonb),
    'primeira_aula', (select a.id from public.aulas a where a.produto_id = p.id and a.publicado order by a.ordem limit 1),
    'logado', v_uid is not null,
    'meu_acesso', case when v_uid is null then null else
      (select jsonb_build_object('status', ac.status, 'origem', ac.origem) from public.acessos ac where ac.user_id = v_uid and ac.produto_id = p.id) end,
    'pedido_aberto', case when v_uid is null then null else
      (select jsonb_build_object('id', pe.id, 'forma', pe.forma, 'status', pe.status, 'link', pe.link_pagamento, 'pix_payload', pe.pix_payload)
       from public.pedidos pe where pe.user_id = v_uid and pe.produto_id = p.id and pe.status = 'aguardando'
       order by pe.created_at desc limit 1) end
  );
  return v;
end $$;

create or replace function public.meu_perfil()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select case when auth.uid() is null then null else (
    select jsonb_build_object('id', id, 'email', email, 'nome', nome, 'whatsapp', whatsapp, 'perfil', perfil, 'uf', uf,
                              'consent_ce', consent_ce, 'consent_parceiros', consent_parceiros, 'papel', papel,
                              'completo', (nome is not null and perfil is not null))
    from public.profiles where id = auth.uid()) end;
$$;

create or replace function public.atualizar_perfil(
  p_nome text, p_perfil text, p_whatsapp text default null, p_uf text default null,
  p_consent_ce boolean default false, p_consent_parceiros boolean default false)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'login_necessario' using errcode = '28000'; end if;
  if nullif(trim(p_nome), '') is null then raise exception 'nome_obrigatorio' using errcode = '22023'; end if;
  update public.profiles set
    nome = left(trim(p_nome), 120),
    perfil = p_perfil,
    whatsapp = left(nullif(trim(coalesce(p_whatsapp, '')), ''), 20),
    uf = nullif(upper(trim(coalesce(p_uf, ''))), ''),
    consent_atualizado_em = case when consent_ce is distinct from coalesce(p_consent_ce, false)
                                   or consent_parceiros is distinct from coalesce(p_consent_parceiros, false)
                                 then now() else consent_atualizado_em end,
    consent_ce = coalesce(p_consent_ce, false),
    consent_parceiros = coalesce(p_consent_parceiros, false)
  where id = v_uid;
  return public.meu_perfil();
end $$;

-- Inscrição em produto gratuito (inclui trilhas patrocinadas): acesso na hora.
create or replace function public.inscrever_gratis(p_produto uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  p public.produtos;
begin
  if v_uid is null then raise exception 'login_necessario' using errcode = '28000'; end if;
  select * into p from public.produtos where id = p_produto and publicado;
  if not found then raise exception 'produto_nao_encontrado' using errcode = 'P0002'; end if;
  if not p.gratuito then raise exception 'produto_pago' using errcode = '42501'; end if;
  insert into public.acessos (user_id, produto_id, origem, status)
  values (v_uid, p.id, case when p.patrocinador_id is not null then 'patrocinio' else 'gratis' end, 'ativo')
  on conflict (user_id, produto_id) do update
    set status = 'ativo', revogado_em = null, atualizado_em = now()
    where public.acessos.origem in ('gratis','patrocinio');   -- não reativa compra estornada como grátis
  return jsonb_build_object('ok', true, 'produto', p.slug,
    'primeira_aula', (select a.id from public.aulas a where a.produto_id = p.id and a.publicado order by a.ordem limit 1));
end $$;

-- Área do aluno
create or replace function public.minha_area()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'login_necessario' using errcode = '28000'; end if;
  return jsonb_build_object(
    'perfil', public.meu_perfil(),
    'cursos', coalesce((
      select jsonb_agg(x order by x->>'inscrito_em' desc) from (
        select public._produto_card(p) || jsonb_build_object(
          'inscrito_em', ac.created_at,
          'origem', ac.origem,
          'total', (select count(*) from public.aulas a where a.produto_id = p.id and a.publicado),
          'concluidas', (select count(*) from public.progresso g join public.aulas a on a.id = g.aula_id
                          where g.user_id = v_uid and g.produto_id = p.id and a.publicado),
          'proxima_aula', coalesce(
             (select a.id from public.aulas a where a.produto_id = p.id and a.publicado
                and not exists (select 1 from public.progresso g where g.user_id = v_uid and g.aula_id = a.id)
              order by a.ordem limit 1),
             (select a.id from public.aulas a where a.produto_id = p.id and a.publicado order by a.ordem limit 1)),
          'certificado', (select c.codigo from public.certificados c where c.user_id = v_uid and c.produto_id = p.id)
        ) as x
        from public.acessos ac join public.produtos p on p.id = ac.produto_id
        where ac.user_id = v_uid and ac.status = 'ativo'
      ) s), '[]'::jsonb),
    'certificados', coalesce((
      select jsonb_agg(jsonb_build_object('codigo', c.codigo, 'produto', c.produto_titulo, 'emitido_em', c.emitido_em) order by c.emitido_em desc)
      from public.certificados c where c.user_id = v_uid), '[]'::jsonb),
    'pedidos_abertos', coalesce((
      select jsonb_agg(jsonb_build_object('id', pe.id, 'produto', p.titulo, 'slug', p.slug, 'forma', pe.forma, 'link', pe.link_pagamento, 'criado_em', pe.created_at))
      from public.pedidos pe join public.produtos p on p.id = pe.produto_id
      where pe.user_id = v_uid and pe.status = 'aguardando'
        and not exists (select 1 from public.acessos ac where ac.user_id = v_uid and ac.produto_id = pe.produto_id and ac.status = 'ativo')), '[]'::jsonb)
  );
end $$;

-- Aula: conteúdo só com acesso ativo (ou prévia)
create or replace function public.aula_detalhe(p_aula uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  a public.aulas;
  p public.produtos;
  c public.aulas_conteudo;
  v_liberada boolean;
begin
  select * into a from public.aulas where id = p_aula and publicado;
  if not found then return jsonb_build_object('erro', 'nao_encontrada'); end if;
  select * into p from public.produtos where id = a.produto_id and publicado;
  if not found then return jsonb_build_object('erro', 'nao_encontrada'); end if;
  v_liberada := a.previa or (v_uid is not null and public.tem_acesso(p.id));
  if not v_liberada then
    return jsonb_build_object('erro', case when v_uid is null then 'login_necessario' else 'sem_acesso' end, 'produto_slug', p.slug);
  end if;
  select * into c from public.aulas_conteudo where aula_id = a.id;
  return jsonb_build_object(
    'aula', jsonb_build_object('id', a.id, 'titulo', a.titulo, 'tipo', a.tipo, 'duracao_min', a.duracao_min, 'previa', a.previa,
              'video_provedor', c.video_provedor, 'video_embed_url', c.video_embed_url, 'texto', c.texto,
              'arquivo_path', c.arquivo_path, 'arquivo_nome', c.arquivo_nome, 'aviso', c.aviso,
              'concluida', exists (select 1 from public.progresso g where g.user_id = v_uid and g.aula_id = a.id)),
    'produto', jsonb_build_object('id', p.id, 'slug', p.slug, 'titulo', p.titulo, 'tipo', p.tipo, 'emite_certificado', p.emite_certificado,
              'patrocinador', (select jsonb_build_object('nome', s.nome, 'exemplo', s.exemplo) from public.patrocinadores s where s.id = p.patrocinador_id)),
    'aulas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'titulo', x.titulo, 'tipo', x.tipo, 'duracao_min', x.duracao_min,
                         'concluida', exists (select 1 from public.progresso g where g.user_id = v_uid and g.aula_id = x.id)) order by x.ordem)
                       from public.aulas x where x.produto_id = p.id and x.publicado), '[]'::jsonb),
    'certificado', (select c2.codigo from public.certificados c2 where c2.user_id = v_uid and c2.produto_id = p.id)
  );
end $$;

-- Certificado: emitido quando 100% das aulas publicadas estão concluídas e o aluno tem nome.
create or replace function public.emitir_certificado(p_produto uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  p public.produtos;
  v_total int; v_feitas int; v_nome text; v_codigo text;
begin
  if v_uid is null then raise exception 'login_necessario' using errcode = '28000'; end if;
  select * into p from public.produtos where id = p_produto;
  if not found or not p.emite_certificado then return jsonb_build_object('ok', false, 'motivo', 'sem_certificado'); end if;
  if not public.tem_acesso(p.id) then return jsonb_build_object('ok', false, 'motivo', 'sem_acesso'); end if;
  select codigo into v_codigo from public.certificados where user_id = v_uid and produto_id = p.id;
  if v_codigo is not null then return jsonb_build_object('ok', true, 'codigo', v_codigo); end if;
  select count(*) into v_total from public.aulas where produto_id = p.id and publicado;
  select count(*) into v_feitas from public.progresso g join public.aulas a on a.id = g.aula_id
    where g.user_id = v_uid and g.produto_id = p.id and a.publicado;
  if v_total = 0 or v_feitas < v_total then return jsonb_build_object('ok', false, 'motivo', 'incompleto', 'concluidas', v_feitas, 'total', v_total); end if;
  select nome into v_nome from public.profiles where id = v_uid;
  if nullif(trim(coalesce(v_nome, '')), '') is null then return jsonb_build_object('ok', false, 'motivo', 'precisa_nome'); end if;
  loop
    v_codigo := 'CE-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5)) || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));
    exit when not exists (select 1 from public.certificados where codigo = v_codigo);
  end loop;
  insert into public.certificados (codigo, user_id, produto_id, nome_aluno, produto_titulo, carga_horaria_horas, entidade_chanceladora)
  values (v_codigo, v_uid, p.id, v_nome, p.titulo, p.carga_horaria_horas, p.entidade_chanceladora);
  return jsonb_build_object('ok', true, 'codigo', v_codigo, 'novo', true);
end $$;

create or replace function public.concluir_aula(p_aula uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  a public.aulas;
  v_total int; v_feitas int; v_cert jsonb;
begin
  if v_uid is null then raise exception 'login_necessario' using errcode = '28000'; end if;
  select * into a from public.aulas where id = p_aula and publicado;
  if not found then raise exception 'aula_nao_encontrada' using errcode = 'P0002'; end if;
  if not public.tem_acesso(a.produto_id) then raise exception 'sem_acesso' using errcode = '42501'; end if;
  insert into public.progresso (user_id, aula_id, produto_id) values (v_uid, a.id, a.produto_id)
  on conflict (user_id, aula_id) do nothing;
  select count(*) into v_total from public.aulas where produto_id = a.produto_id and publicado;
  select count(*) into v_feitas from public.progresso g join public.aulas x on x.id = g.aula_id
    where g.user_id = v_uid and g.produto_id = a.produto_id and x.publicado;
  if v_feitas >= v_total then v_cert := public.emitir_certificado(a.produto_id); end if;
  return jsonb_build_object('concluidas', v_feitas, 'total', v_total, 'certificado', v_cert,
    'proxima_aula', (select x.id from public.aulas x where x.produto_id = a.produto_id and x.publicado and x.ordem > a.ordem order by x.ordem limit 1));
end $$;

-- Verificação pública do certificado (sem e-mail nem dados de contato)
create or replace function public.verificar_certificado(p_codigo text)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((
    select jsonb_build_object('valido', true, 'codigo', c.codigo, 'nome', c.nome_aluno, 'produto', c.produto_titulo,
                              'carga_horaria_horas', c.carga_horaria_horas, 'entidade_chanceladora', c.entidade_chanceladora,
                              'emitido_em', c.emitido_em, 'produto_slug', p.slug, 'tipo', p.tipo)
    from public.certificados c join public.produtos p on p.id = c.produto_id
    where c.codigo = upper(trim(p_codigo))), jsonb_build_object('valido', false));
$$;

-- Pedido de compra: chamado pela função checkout com o token do aluno (confere preço e parcelas no banco).
create or replace function public.criar_pedido(p_produto uuid, p_forma text, p_parcelas integer default 1)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  p public.produtos;
  v_parc int := coalesce(p_parcelas, 1);
  v_id uuid;
begin
  if v_uid is null then raise exception 'login_necessario' using errcode = '28000'; end if;
  select * into p from public.produtos where id = p_produto and publicado;
  if not found then raise exception 'produto_nao_encontrado' using errcode = 'P0002'; end if;
  if p.gratuito then raise exception 'produto_gratuito' using errcode = '22023'; end if;
  if public.tem_acesso(p.id) then return jsonb_build_object('ja_tem_acesso', true, 'produto', p.slug); end if;
  if p_forma not in ('PIX','CREDIT_CARD') then raise exception 'forma_invalida' using errcode = '22023'; end if;
  if p_forma = 'PIX' then v_parc := 1; end if;
  if v_parc < 1 or v_parc > p.parcelas_max then raise exception 'parcelas_invalidas' using errcode = '22023'; end if;
  insert into public.pedidos (user_id, produto_id, valor_centavos, forma, parcelas)
  values (v_uid, p.id, p.preco_centavos, p_forma, v_parc) returning id into v_id;
  return jsonb_build_object('pedido_id', v_id, 'produto_id', p.id, 'produto', p.titulo, 'slug', p.slug,
    'valor_centavos', p.preco_centavos, 'forma', p_forma, 'parcelas', v_parc,
    'email', (select email from public.profiles where id = v_uid),
    'nome', (select nome from public.profiles where id = v_uid),
    'whatsapp', (select whatsapp from public.profiles where id = v_uid));
end $$;

-- ---------- Só para o servidor (service_role) ----------
create or replace function public.obter_cliente_gateway(p_user uuid, p_provedor text)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('cliente_ref', (select cliente_ref from public.clientes_gateway where user_id = p_user and provedor = p_provedor));
$$;

create or replace function public.salvar_cliente_gateway(p_user uuid, p_provedor text, p_cliente_ref text)
returns jsonb language sql security definer set search_path = public, pg_temp as $$
  insert into public.clientes_gateway (user_id, provedor, cliente_ref) values (p_user, p_provedor, p_cliente_ref)
  on conflict (user_id, provedor) do update set cliente_ref = excluded.cliente_ref
  returning jsonb_build_object('ok', true);
$$;

create or replace function public.registrar_cobranca(
  p_pedido uuid, p_provedor text, p_cliente_ref text, p_cobranca_ref text, p_parcelamento_ref text default null,
  p_link text default null, p_pix_payload text default null, p_pix_expira_em timestamptz default null, p_erro boolean default false)
returns jsonb language sql security definer set search_path = public, pg_temp as $$
  update public.pedidos set
    provedor = p_provedor, cliente_ref = p_cliente_ref, cobranca_ref = p_cobranca_ref, parcelamento_ref = p_parcelamento_ref,
    link_pagamento = p_link, pix_payload = p_pix_payload, pix_expira_em = p_pix_expira_em,
    status = case when p_erro then 'erro' else 'aguardando' end, atualizado_em = now()
  where id = p_pedido
  returning jsonb_build_object('ok', true, 'pedido_id', id, 'status', status);
$$;

-- Evento do gateway (webhook). Idempotente: o mesmo evento_id nunca é aplicado duas vezes.
-- p_acao vem do módulo do gateway: 'liberar' (pago), 'revogar' (estorno/chargeback) ou 'nenhuma'.
create or replace function public.registrar_evento_pagamento(
  p_provedor text, p_evento_id text, p_evento text, p_acao text,
  p_cobranca_ref text default null, p_referencia text default null, p_valor_centavos integer default null, p_payload jsonb default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_ev public.pagamentos;
  v_ped public.pedidos;
  v_res text;
begin
  if p_acao not in ('liberar','revogar','nenhuma') then raise exception 'acao_invalida' using errcode = '22023'; end if;

  insert into public.pagamentos (provedor, evento_id, evento, acao, cobranca_ref, valor_centavos, payload)
  values (p_provedor, p_evento_id, p_evento, p_acao, p_cobranca_ref, p_valor_centavos, p_payload)
  on conflict (provedor, evento_id) do nothing
  returning * into v_ev;

  if v_ev.id is null then
    select * into v_ev from public.pagamentos where provedor = p_provedor and evento_id = p_evento_id for update;
    if v_ev.processado then
      return jsonb_build_object('resultado', 'duplicado', 'evento_id', p_evento_id, 'anterior', v_ev.resultado);
    end if;
  end if;

  -- localizar o pedido: primeiro pela referência (id do pedido), depois pela cobrança
  if p_referencia ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select * into v_ped from public.pedidos where id = p_referencia::uuid;
  end if;
  if v_ped.id is null and p_cobranca_ref is not null then
    select * into v_ped from public.pedidos where provedor = p_provedor and (cobranca_ref = p_cobranca_ref or parcelamento_ref = p_cobranca_ref)
    order by created_at desc limit 1;
  end if;

  if p_acao = 'nenhuma' then
    v_res := 'ignorado';
  elsif v_ped.id is null then
    v_res := 'pedido_nao_encontrado';
  elsif p_acao = 'liberar' then
    insert into public.acessos (user_id, produto_id, origem, status, pagamento_ref)
    values (v_ped.user_id, v_ped.produto_id, 'compra', 'ativo', coalesce(p_cobranca_ref, v_ped.cobranca_ref))
    on conflict (user_id, produto_id) do update
      set status = 'ativo', origem = 'compra', revogado_em = null, atualizado_em = now(),
          pagamento_ref = coalesce(excluded.pagamento_ref, public.acessos.pagamento_ref);
    update public.pedidos set status = 'pago', atualizado_em = now() where id = v_ped.id;
    -- NOTA FISCAL: a emissão entra aqui (ou num job que lê pedidos com status 'pago' e nota_fiscal_status 'pendente').
    v_res := 'acesso_liberado';
  elsif p_acao = 'revogar' then
    update public.acessos set status = 'revogado', revogado_em = now(), atualizado_em = now()
      where user_id = v_ped.user_id and produto_id = v_ped.produto_id and origem = 'compra';
    update public.pedidos set status = 'estornado', atualizado_em = now() where id = v_ped.id;
    v_res := 'acesso_revogado';
  end if;

  update public.pagamentos set processado = true, processado_em = now(), resultado = v_res, pedido_id = v_ped.id
  where id = v_ev.id;
  return jsonb_build_object('resultado', v_res, 'evento_id', p_evento_id, 'pedido_id', v_ped.id);
end $$;

-- ---------- Patrocinador: só agregados e leads com consentimento, só da própria trilha ----------
-- Agregado por perfil ou UF de uma trilha. Grupos com menos de 3 pessoas viram "outros",
-- para ninguém ser identificado pelos números.
create or replace function public._agregado_trilha(p_produto uuid, p_campo text)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('chave', k, 'inscritos', n) order by (k = 'outros'), n desc, k), '[]'::jsonb)
  from (
    select k, sum(n)::int as n from (
      select case when count(*) < 3 then 'outros' else k0 end as k, count(*) as n
      from (
        select case when p_campo = 'uf' then coalesce(pr.uf, 'nao_informado') else coalesce(pr.perfil, 'nao_informado') end as k0
        from public.acessos ac join public.profiles pr on pr.id = ac.user_id
        where ac.produto_id = p_produto and ac.status = 'ativo'
      ) b group by k0
    ) t group by k
  ) u;
$$;

create or replace function public.patrocinador_painel()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_pat uuid := public.meu_patrocinador();
begin
  if v_pat is null then raise exception 'sem_permissao' using errcode = '42501'; end if;
  return jsonb_build_object(
    'patrocinador', (select jsonb_build_object('nome', nome, 'slug', slug, 'exemplo', exemplo) from public.patrocinadores where id = v_pat),
    'trilhas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'produto_id', p.id, 'slug', p.slug, 'titulo', p.titulo, 'tipo', p.tipo,
        'inscritos', (select count(*) from public.acessos ac where ac.produto_id = p.id and ac.status = 'ativo'),
        'concluintes', (select count(*) from public.certificados c where c.produto_id = p.id),
        'com_consentimento', (select count(*) from public.acessos ac join public.profiles pr on pr.id = ac.user_id
                              where ac.produto_id = p.id and ac.status = 'ativo' and pr.consent_parceiros),
        -- grupos com menos de 3 pessoas são somados em "Outros" para ninguém ser identificado pelos agregados
        'por_perfil', public._agregado_trilha(p.id, 'perfil'),
        'por_uf', public._agregado_trilha(p.id, 'uf')
      ) order by p.titulo)
      from public.produtos p where p.patrocinador_id = v_pat), '[]'::jsonb)
  );
end $$;

create or replace function public.patrocinador_leads(p_produto uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_pat uuid := public.meu_patrocinador();
begin
  if v_pat is null then raise exception 'sem_permissao' using errcode = '42501'; end if;
  if not exists (select 1 from public.produtos where id = p_produto and patrocinador_id = v_pat) then
    raise exception 'sem_permissao' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('nome', pr.nome, 'email', pr.email, 'whatsapp', pr.whatsapp, 'perfil', pr.perfil, 'uf', pr.uf,
                                        'inscrito_em', ac.created_at,
                                        'concluiu', exists (select 1 from public.certificados c where c.user_id = pr.id and c.produto_id = p_produto))
                     order by ac.created_at desc)
    from public.acessos ac join public.profiles pr on pr.id = ac.user_id
    where ac.produto_id = p_produto and ac.status = 'ativo' and pr.consent_parceiros), '[]'::jsonb);
end $$;

-- =====================================================================
-- 8. Quem pode chamar cada função
-- =====================================================================
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.catalogo(), public.produto_detalhe(text), public.verificar_certificado(text),
                         public.aula_detalhe(uuid), public.meu_perfil()
  to anon, authenticated;
grant execute on function public.atualizar_perfil(text, text, text, text, boolean, boolean),
                         public.inscrever_gratis(uuid), public.minha_area(), public.concluir_aula(uuid),
                         public.emitir_certificado(uuid), public.criar_pedido(uuid, text, integer),
                         public.patrocinador_painel(), public.patrocinador_leads(uuid)
  to authenticated;
-- auxiliares usadas dentro das políticas de RLS e do Storage
grant execute on function public.tem_acesso(uuid), public.pode_ler_arquivo(text), public.meu_patrocinador() to anon, authenticated;
-- servidor
grant execute on function public.obter_cliente_gateway(uuid, text), public.salvar_cliente_gateway(uuid, text, text),
                         public.registrar_cobranca(uuid, text, text, text, text, text, text, timestamptz, boolean),
                         public.registrar_evento_pagamento(text, text, text, text, text, text, integer, jsonb)
  to service_role;
-- a função de RLS dos leads (migration 1) não usa função; nada a fazer.

-- =====================================================================
-- 9. Visão do dono: leads do relatório + perfis da escola, unidos pelo e-mail
-- =====================================================================
create schema if not exists interno;
revoke all on schema interno from public, anon, authenticated;
create or replace view interno.contatos as
select
  coalesce(pr.email, l.email)                       as email,
  coalesce(pr.nome, l.nome)                         as nome,
  coalesce(pr.whatsapp, l.whatsapp)                 as whatsapp,
  pr.perfil                                         as perfil_escola,
  l.perfil                                          as perfil_relatorio,
  coalesce(pr.uf, l.uf)                             as uf,
  (coalesce(pr.consent_ce, false) or coalesce(l.consentimento, false)) as consent_ce,
  coalesce(pr.consent_parceiros, false)             as consent_parceiros,
  pr.id is not null                                 as tem_cadastro_escola,
  l.edicoes                                         as edicoes_relatorio,
  (select count(*) from public.acessos ac where ac.user_id = pr.id and ac.status = 'ativo') as produtos_ativos,
  least(pr.created_at, l.primeiro)                  as desde
from public.profiles pr
full outer join (
  select lower(email) as email, max(nome) as nome, max(whatsapp) as whatsapp, max(perfil) as perfil, max(uf) as uf,
         bool_or(consentimento) as consentimento, string_agg(distinct edicao, ', ') as edicoes, min(created_at) as primeiro
  from public.leads group by lower(email)
) l on l.email = lower(pr.email);
revoke all on all tables in schema interno from public, anon, authenticated;
