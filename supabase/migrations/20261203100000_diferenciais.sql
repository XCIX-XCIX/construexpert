-- ConstruExpert · diferenciais da escola (03/12/2026), inspirados no vídeo do Nicolas Nunes e no modelo Rafael Toro.
-- Tudo aditivo: tabelas e colunas novas, funções novas; as funções existentes que mudam continuam aceitando
-- as mesmas chamadas do site no ar (aula_detalhe ganhou um parâmetro opcional).
--
--   1. Configuração da escola (proteção e prêmio da indicação)
--   2. Vídeo protegido: assinatura do Bunny Stream (link que expira) e limite de aparelhos por conta
--   3. Áudio de cada aula (até 3 vozes) no bucket privado "conteudo"
--   4. Quiz por aula com pontos e ranking por profissão e estado
--   5. Diagnóstico de entrada (recomenda trilhas por profissão e objetivo)
--   6. Indique e ganhe (código por aluno, indicação conta quando o amigo conclui uma aula)
--   7. Área do fundador: editar perguntas, áudios, aparelhos, prêmio e objetivos dos produtos
--
-- Segredos: a chave de assinatura do Bunny fica no Vault do Supabase com o nome "bunny_token_key".
-- Sem ela, os vídeos do Bunny saem sem assinatura (servem só se a biblioteca não exigir token).

-- =====================================================================
-- 1. Configuração
-- =====================================================================
create table if not exists public.escola_config (
  chave         text primary key check (chave in ('protecao', 'indicacao')),
  valor         jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
);
alter table public.escola_config enable row level security;
revoke all on public.escola_config from anon, authenticated;

insert into public.escola_config (chave, valor) values
  ('protecao',  '{"limite_aparelhos": 2, "marca_dagua": "protegidos"}'::jsonb),
  ('indicacao', '{"ativo": true, "meta": 3, "aulas_para_valer": 1, "premio_produto_id": null, "premio_texto": "Indique 3 colegas. Quando os 3 concluírem a primeira aula, você ganha um material da escola."}'::jsonb)
on conflict (chave) do nothing;

create or replace function public._config(p_chave text)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select valor from public.escola_config where chave = p_chave), '{}'::jsonb);
$$;

-- O que o site pode saber (sem ids internos)
create or replace function public.config_publica()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'marca_dagua', coalesce(public._config('protecao')->>'marca_dagua', 'protegidos'),
    'limite_aparelhos', coalesce((public._config('protecao')->>'limite_aparelhos')::int, 2),
    'indicacao', jsonb_build_object(
      'ativo', coalesce((public._config('indicacao')->>'ativo')::boolean, false),
      'meta', coalesce((public._config('indicacao')->>'meta')::int, 3),
      'premio_texto', public._config('indicacao')->>'premio_texto'));
$$;

-- =====================================================================
-- 2. Vídeo protegido
-- =====================================================================
create table if not exists public.aparelhos (
  user_id   uuid not null references auth.users(id) on delete cascade,
  aparelho  text not null check (aparelho ~ '^[A-Za-z0-9-]{8,64}$'),
  descricao text check (descricao is null or char_length(descricao) <= 120),
  criado_em timestamptz not null default now(),
  ultimo_uso timestamptz not null default now(),
  primary key (user_id, aparelho)
);
alter table public.aparelhos enable row level security;
revoke all on public.aparelhos from anon, authenticated;
comment on table public.aparelhos is 'Aparelhos em que cada aluno assistiu vídeo protegido. Limite em escola_config.protecao.limite_aparelhos.';

-- Registra o aparelho do aluno; false quando a conta já está no limite.
create or replace function public._aparelho_ok(p_user uuid, p_aparelho text, p_descricao text)
returns boolean language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_lim int := greatest(1, coalesce((public._config('protecao')->>'limite_aparelhos')::int, 2));
begin
  if p_user is null or p_aparelho is null or p_aparelho !~ '^[A-Za-z0-9-]{8,64}$' then return false; end if;
  update public.aparelhos set ultimo_uso = now() where user_id = p_user and aparelho = p_aparelho;
  if found then return true; end if;
  if (select count(*) from public.aparelhos where user_id = p_user) >= v_lim then return false; end if;
  insert into public.aparelhos (user_id, aparelho, descricao) values (p_user, p_aparelho, left(p_descricao, 120))
  on conflict do nothing;
  return true;
end $$;

-- Assina a URL de embed do Bunny Stream: token = SHA256_HEX(chave + video_id + expira)
create or replace function public._bunny_assinar(p_url text, p_segundos integer default 300)
returns text language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_vid text := substring(p_url from '/embed/[0-9]+/([0-9a-fA-F-]{36})');
  v_chave text;
  v_exp bigint := extract(epoch from now())::bigint + greatest(30, coalesce(p_segundos, 300));
begin
  if v_vid is null then return p_url; end if;
  begin
    select decrypted_secret into v_chave from vault.decrypted_secrets where name = 'bunny_token_key' limit 1;
  exception when others then v_chave := null;
  end;
  if v_chave is null or v_chave = '' then return p_url; end if;
  return p_url || case when position('?' in p_url) > 0 then '&' else '?' end
    || 'token=' || encode(extensions.digest(v_chave || v_vid || v_exp::text, 'sha256'), 'hex')
    || '&expires=' || v_exp;
end $$;

-- =====================================================================
-- 3. Áudio das aulas
-- =====================================================================
alter table public.aulas_conteudo add column if not exists audios jsonb not null default '[]'::jsonb;
comment on column public.aulas_conteudo.audios is 'Lista [{"voz":"a","nome":"Ana","path":"audios/<aula>/a.mp3","duracao_s":312}] no bucket privado "conteudo".';

-- Arquivo privado: também libera os áudios da aula
create or replace function public.pode_ler_arquivo(p_path text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1
    from public.aulas_conteudo c
    join public.aulas a on a.id = c.aula_id
    join public.produtos p on p.id = a.produto_id
    where (c.arquivo_path = p_path
           or exists (select 1 from jsonb_array_elements(c.audios) x where x->>'path' = p_path))
      and a.publicado and p.publicado
      and (a.previa or public.tem_acesso(a.produto_id))
  );
$$;

-- =====================================================================
-- 4. Quiz, pontos e ranking
-- =====================================================================
create table if not exists public.quiz_perguntas (
  id         uuid primary key default gen_random_uuid(),
  aula_id    uuid not null references public.aulas(id) on delete cascade,
  ordem      integer not null default 0,
  enunciado  text not null check (char_length(enunciado) between 5 and 500),
  opcoes     jsonb not null check (jsonb_typeof(opcoes) = 'array' and jsonb_array_length(opcoes) between 2 and 5),
  correta    smallint not null check (correta >= 0),
  explicacao text check (explicacao is null or char_length(explicacao) <= 600),
  publicado  boolean not null default true,
  created_at timestamptz not null default now(),
  constraint quiz_correta_dentro check (correta < jsonb_array_length(opcoes))
);
create index if not exists quiz_perguntas_aula_idx on public.quiz_perguntas (aula_id, ordem);

create table if not exists public.quiz_tentativas (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null references auth.users(id) on delete cascade,
  aula_id   uuid not null references public.aulas(id) on delete cascade,
  acertos   integer not null,
  total     integer not null,
  pontos    integer not null default 0,
  primeira  boolean not null,
  respostas jsonb not null default '[]'::jsonb,
  criado_em timestamptz not null default now()
);
create index if not exists quiz_tentativas_user_idx on public.quiz_tentativas (user_id, aula_id, criado_em desc);
create index if not exists quiz_tentativas_data_idx on public.quiz_tentativas (criado_em);

alter table public.quiz_perguntas  enable row level security;
alter table public.quiz_tentativas enable row level security;
revoke all on public.quiz_perguntas, public.quiz_tentativas from anon, authenticated;

alter table public.profiles add column if not exists ranking_publico boolean not null default true;
comment on column public.profiles.ranking_publico is 'Aparece no ranking com primeiro nome e inicial. O aluno pode sair a qualquer momento.';

-- Pontos: 10 por acerto na primeira tentativa de cada quiz + 5 por aula concluída
create or replace function public._nome_ranking(p_nome text)
returns text language sql immutable set search_path = public, pg_temp as $$
  select case when nullif(trim(coalesce(p_nome, '')), '') is null then 'Aluno'
    else initcap(split_part(trim(p_nome), ' ', 1))
      || case when position(' ' in trim(p_nome)) > 0
              then ' ' || upper(left(regexp_replace(trim(p_nome), '^.*\s', ''), 1)) || '.' else '' end end;
$$;

create or replace function public.quiz_da_aula(p_aula uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); a public.aulas; v_ult public.quiz_tentativas;
begin
  select * into a from public.aulas where id = p_aula and publicado;
  if not found or not exists (select 1 from public.produtos where id = a.produto_id and publicado) then
    return jsonb_build_object('erro', 'nao_encontrada');
  end if;
  if not (a.previa or (v_uid is not null and public.tem_acesso(a.produto_id))) then
    return jsonb_build_object('erro', case when v_uid is null then 'login_necessario' else 'sem_acesso' end);
  end if;
  select * into v_ult from public.quiz_tentativas where user_id = v_uid and aula_id = a.id order by criado_em desc limit 1;
  return jsonb_build_object(
    'perguntas', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'enunciado', q.enunciado, 'opcoes', q.opcoes) order by q.ordem, q.created_at)
                           from public.quiz_perguntas q where q.aula_id = a.id and q.publicado), '[]'::jsonb),
    'ultima', case when v_ult.id is null then null else jsonb_build_object('acertos', v_ult.acertos, 'total', v_ult.total, 'pontos', v_ult.pontos, 'em', v_ult.criado_em) end,
    'ja_pontuou', exists (select 1 from public.quiz_tentativas t where t.user_id = v_uid and t.aula_id = a.id));
end $$;

create or replace function public.responder_quiz(p_aula uuid, p_respostas jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid(); a public.aulas;
  v_total int; v_acertos int := 0; v_primeira boolean; v_pontos int; v_corr jsonb := '[]'::jsonb;
  q record; v_esc int;
begin
  if v_uid is null then raise exception 'login_necessario' using errcode = '28000'; end if;
  select * into a from public.aulas where id = p_aula and publicado;
  if not found then raise exception 'aula_nao_encontrada' using errcode = 'P0002'; end if;
  if not (a.previa or public.tem_acesso(a.produto_id)) then raise exception 'sem_acesso' using errcode = '42501'; end if;
  if jsonb_typeof(coalesce(p_respostas, 'null'::jsonb)) <> 'array' then raise exception 'respostas_invalidas' using errcode = '22023'; end if;
  select count(*) into v_total from public.quiz_perguntas where aula_id = a.id and publicado;
  if v_total = 0 then raise exception 'sem_quiz' using errcode = 'P0002'; end if;
  for q in select * from public.quiz_perguntas where aula_id = a.id and publicado order by ordem, created_at loop
    select (r->>'escolha')::int into v_esc from jsonb_array_elements(p_respostas) r where r->>'pergunta' = q.id::text limit 1;
    if v_esc = q.correta then v_acertos := v_acertos + 1; end if;
    v_corr := v_corr || jsonb_build_object('pergunta', q.id, 'escolha', v_esc, 'correta', q.correta,
                                           'acertou', coalesce(v_esc = q.correta, false), 'explicacao', q.explicacao);
    v_esc := null;
  end loop;
  v_primeira := not exists (select 1 from public.quiz_tentativas where user_id = v_uid and aula_id = a.id);
  v_pontos := case when v_primeira then v_acertos * 10 else 0 end;
  insert into public.quiz_tentativas (user_id, aula_id, acertos, total, pontos, primeira, respostas)
  values (v_uid, a.id, v_acertos, v_total, v_pontos, v_primeira, p_respostas);
  return jsonb_build_object('acertos', v_acertos, 'total', v_total, 'pontos', v_pontos, 'primeira', v_primeira,
                            'correcao', v_corr, 'meus_pontos', public._pontos(v_uid, null));
end $$;

create or replace function public._pontos(p_user uuid, p_desde timestamptz)
returns integer language sql stable security definer set search_path = public, pg_temp as $$
  select (coalesce((select sum(pontos) from public.quiz_tentativas where user_id = p_user and (p_desde is null or criado_em >= p_desde)), 0)
        + 5 * (select count(*) from public.progresso where user_id = p_user and (p_desde is null or concluida_em >= p_desde)))::int;
$$;

-- Ranking: escopo geral | perfil (a minha profissão) | uf (o meu estado); período mes | sempre.
create or replace function public.ranking(p_escopo text default 'geral', p_periodo text default 'mes')
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid(); eu public.profiles;
  v_desde timestamptz := case when p_periodo = 'sempre' then null
                              else date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' end;
  v_lista jsonb; v_minha jsonb;
begin
  if v_uid is null then raise exception 'login_necessario' using errcode = '28000'; end if;
  select * into eu from public.profiles where id = v_uid;
  with base as (
    select p.id, p.nome, p.perfil, p.uf, p.ranking_publico,
      coalesce(q.pts, 0) + 5 * coalesce(g.n, 0) as pontos
    from public.profiles p
    left join (select user_id, sum(pontos) pts from public.quiz_tentativas where v_desde is null or criado_em >= v_desde group by user_id) q on q.user_id = p.id
    left join (select user_id, count(*) n from public.progresso where v_desde is null or concluida_em >= v_desde group by user_id) g on g.user_id = p.id
    where p.papel = 'aluno'
      and (p_escopo <> 'perfil' or (eu.perfil is not null and p.perfil = eu.perfil))
      and (p_escopo <> 'uf' or (eu.uf is not null and p.uf = eu.uf))
  ), pos as (
    select b.*, rank() over (order by b.pontos desc) as posicao from base b where b.pontos > 0
  )
  select
    coalesce((select jsonb_agg(jsonb_build_object('posicao', t.posicao, 'nome', public._nome_ranking(t.nome), 'perfil', t.perfil, 'uf', t.uf,
                                                  'pontos', t.pontos, 'eu', t.id = v_uid) order by t.posicao, t.nome)
              from (select * from pos where ranking_publico or id = v_uid order by posicao limit 20) t), '[]'::jsonb),
    jsonb_build_object('posicao', (select posicao from pos where id = v_uid), 'pontos', public._pontos(v_uid, v_desde),
                       'participantes', (select count(*) from pos))
    into v_lista, v_minha;
  return jsonb_build_object('escopo', p_escopo, 'periodo', case when v_desde is null then 'sempre' else 'mes' end,
    'meu_perfil', eu.perfil, 'minha_uf', eu.uf, 'ranking_publico', eu.ranking_publico, 'lista', v_lista, 'eu', v_minha);
end $$;

create or replace function public.definir_ranking_publico(p_publico boolean)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'login_necessario' using errcode = '28000'; end if;
  update public.profiles set ranking_publico = coalesce(p_publico, true) where id = auth.uid();
  return jsonb_build_object('ok', true, 'ranking_publico', coalesce(p_publico, true));
end $$;

-- =====================================================================
-- 5. Diagnóstico de entrada
-- =====================================================================
alter table public.produtos add column if not exists objetivos text[] not null default '{}';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'produtos_objetivos_validos') then
    alter table public.produtos add constraint produtos_objetivos_validos
      check (objetivos <@ array['cobrar-melhor','mais-clientes','seguranca','ler-projeto','gestao-obra','tecnica']::text[]);
  end if;
end $$;
comment on column public.produtos.objetivos is 'Objetivos do aluno que o produto atende (diagnóstico): cobrar-melhor, mais-clientes, seguranca, ler-projeto, gestao-obra, tecnica.';

create table if not exists public.diagnosticos (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references auth.users(id) on delete cascade,
  respostas   jsonb not null,
  recomendados jsonb not null default '[]'::jsonb,
  criado_em   timestamptz not null default now()
);
create index if not exists diagnosticos_user_idx on public.diagnosticos (user_id, criado_em desc);
alter table public.diagnosticos enable row level security;
revoke all on public.diagnosticos from anon, authenticated;

-- Recomendação por regras (sem IA): objetivo pesa 3, profissão 2, grátis 1; minicursos e trilhas antes de e-books.
create or replace function public.recomendar_trilhas(p_perfil text, p_objetivo text)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x.card || jsonb_build_object('motivo', x.motivo) order by x.pontos desc, x.ordem, x.titulo), '[]'::jsonb)
  from (
    select public._produto_card(p) as card, p.ordem, p.titulo,
      (case when p_objetivo = any(p.objetivos) then 3 else 0 end)
      + (case when exists (select 1 from public.produto_profissoes pp where pp.produto_id = p.id and pp.profissao_id = p_perfil) then 2 else 0 end)
      + (case when p.gratuito then 1 else 0 end)
      + (case when p.tipo in ('minicurso','curso','trilha') then 1 else 0 end) as pontos,
      case when p_objetivo = any(p.objetivos) and exists (select 1 from public.produto_profissoes pp where pp.produto_id = p.id and pp.profissao_id = p_perfil)
             then 'Feito para a sua profissão e para o que você quer melhorar'
           when p_objetivo = any(p.objetivos) then 'Ataca direto o que você quer melhorar'
           when exists (select 1 from public.produto_profissoes pp where pp.produto_id = p.id and pp.profissao_id = p_perfil) then 'Feito para a sua profissão'
           else 'Bom ponto de partida' end as motivo
    from public.produtos p
    where p.publicado and p.link_externo is null and p.slug !~ '^teste-'
    order by 4 desc, p.ordem, p.titulo
    limit 3
  ) x;
$$;

create or replace function public.salvar_diagnostico(p_respostas jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_perfil text := p_respostas->>'perfil';
  v_obj text := p_respostas->>'objetivo';
  v_uf text := upper(coalesce(p_respostas->>'uf', ''));
  v_rec jsonb;
begin
  if v_uid is null then raise exception 'login_necessario' using errcode = '28000'; end if;
  if jsonb_typeof(coalesce(p_respostas, 'null'::jsonb)) <> 'object' or length(p_respostas::text) > 2000 then
    raise exception 'respostas_invalidas' using errcode = '22023';
  end if;
  if v_perfil not in ('pedreiro-pintor','eletricista-encanador','mestre-obras','engenheiro-arquiteto','loja-industria','outro') then v_perfil := null; end if;
  if v_uf !~ '^[A-Z]{2}$' then v_uf := null; end if;
  v_rec := public.recomendar_trilhas(v_perfil, v_obj);
  insert into public.diagnosticos (user_id, respostas, recomendados)
  values (v_uid, p_respostas, coalesce((select jsonb_agg(r->>'slug') from jsonb_array_elements(v_rec) r), '[]'::jsonb));
  -- completa o perfil sem sobrescrever o que o aluno já preencheu
  update public.profiles set perfil = coalesce(perfil, v_perfil), uf = coalesce(uf, v_uf) where id = v_uid;
  return jsonb_build_object('ok', true, 'recomendados', v_rec);
end $$;

create or replace function public.meu_diagnostico()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select (select jsonb_build_object('respostas', respostas, 'recomendados', recomendados, 'em', criado_em)
          from public.diagnosticos where user_id = auth.uid() order by criado_em desc limit 1);
$$;

-- Objetivos dos produtos que já existem
update public.produtos set objetivos = array['cobrar-melhor','gestao-obra'] where slug = 'como-orcar-e-cobrar' and objetivos = '{}';
update public.produtos set objetivos = array['cobrar-melhor'] where slug = 'ebook-como-orcar-e-cobrar' and objetivos = '{}';
update public.produtos set objetivos = array['cobrar-melhor','gestao-obra'] where slug = 'ebook-7-erros' and objetivos = '{}';
update public.produtos set objetivos = array['gestao-obra','tecnica'] where slug = 'ebook-checklist-servico' and objetivos = '{}';
update public.produtos set objetivos = array['seguranca'] where slug = 'ebook-seguranca' and objetivos = '{}';
update public.produtos set objetivos = array['ler-projeto','tecnica'] where slug = 'ebook-ler-planta' and objetivos = '{}';
update public.produtos set objetivos = array['mais-clientes'] where slug = 'ebook-ser-encontrado' and objetivos = '{}';
update public.produtos set objetivos = array['cobrar-melhor','gestao-obra'] where slug = 'kit-de-gestao' and objetivos = '{}';
update public.produtos set objetivos = array['tecnica'] where slug = 'trilha-impermeabilizacao-exemplo' and objetivos = '{}';

-- =====================================================================
-- 6. Indique e ganhe
-- =====================================================================
create or replace function public._novo_codigo()
returns text language plpgsql volatile set search_path = public, pg_temp as $$
declare v text; alfa text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
begin
  select string_agg(substr(alfa, 1 + floor(random() * length(alfa))::int, 1), '') into v from generate_series(1, 6);
  return v;
end $$;

alter table public.profiles add column if not exists codigo_indicacao text default public._novo_codigo();
alter table public.profiles add column if not exists indicado_por uuid references auth.users(id) on delete set null;
update public.profiles set codigo_indicacao = public._novo_codigo() where codigo_indicacao is null;
create unique index if not exists profiles_codigo_indicacao_idx on public.profiles (codigo_indicacao);

create table if not exists public.indicacoes (
  indicado       uuid primary key references auth.users(id) on delete cascade,
  indicador      uuid not null references auth.users(id) on delete cascade,
  criado_em      timestamptz not null default now(),
  qualificada_em timestamptz,
  constraint indicacao_nao_propria check (indicado <> indicador)
);
create index if not exists indicacoes_indicador_idx on public.indicacoes (indicador, qualificada_em);

create table if not exists public.indicacao_premios (
  indicador    uuid not null references auth.users(id) on delete cascade,
  produto_id   uuid not null references public.produtos(id) on delete cascade,
  concedido_em timestamptz not null default now(),
  primary key (indicador, produto_id)
);
alter table public.indicacoes        enable row level security;
alter table public.indicacao_premios enable row level security;
revoke all on public.indicacoes, public.indicacao_premios from anon, authenticated;

-- Depois do perfil criado (o gatilho ao_criar_usuario roda antes, por ordem alfabética):
-- o código do convite chega em raw_user_meta_data.ref, gravado no pedido do link mágico.
create or replace function public._registrar_indicacao_novo_usuario()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_ref text := upper(trim(coalesce(new.raw_user_meta_data->>'ref', ''))); v_ind uuid;
begin
  if v_ref !~ '^[A-Z0-9]{6}$' then return new; end if;
  select id into v_ind from public.profiles where codigo_indicacao = v_ref;
  if v_ind is null or v_ind = new.id then return new; end if;
  update public.profiles set indicado_por = v_ind where id = new.id and indicado_por is null;
  insert into public.indicacoes (indicado, indicador) values (new.id, v_ind) on conflict (indicado) do nothing;
  return new;
exception when others then
  return new;   -- nunca impedir o login por causa do convite
end $$;

drop trigger if exists ao_criar_usuario_indicacao on auth.users;
create trigger ao_criar_usuario_indicacao after insert on auth.users
  for each row execute function public._registrar_indicacao_novo_usuario();

-- Chamada quando o aluno conclui uma aula: a indicação passa a valer e, ao bater a meta, o prêmio é liberado.
create or replace function public._qualificar_indicacao(p_user uuid)
returns void language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  cfg jsonb := public._config('indicacao'); v_ind uuid; v_qual int; v_prem uuid;
  v_aulas int := greatest(1, coalesce((cfg->>'aulas_para_valer')::int, 1));
begin
  if not coalesce((cfg->>'ativo')::boolean, false) then return; end if;
  if (select count(*) from public.progresso where user_id = p_user) < v_aulas then return; end if;
  update public.indicacoes set qualificada_em = now() where indicado = p_user and qualificada_em is null returning indicador into v_ind;
  if v_ind is null then return; end if;
  v_prem := nullif(cfg->>'premio_produto_id', '')::uuid;
  if v_prem is null then return; end if;
  select count(*) into v_qual from public.indicacoes where indicador = v_ind and qualificada_em is not null;
  if v_qual >= greatest(1, coalesce((cfg->>'meta')::int, 3))
     and not exists (select 1 from public.indicacao_premios where indicador = v_ind and produto_id = v_prem) then
    insert into public.indicacao_premios (indicador, produto_id) values (v_ind, v_prem);
    insert into public.acessos (user_id, produto_id, origem, status) values (v_ind, v_prem, 'cortesia', 'ativo')
    on conflict (user_id, produto_id) do update set status = 'ativo', revogado_em = null, atualizado_em = now()
      where public.acessos.status <> 'ativo';
  end if;
exception when others then
  return;   -- o prêmio nunca impede o registro do progresso
end $$;

create or replace function public.minhas_indicacoes()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); cfg jsonb := public._config('indicacao');
begin
  if v_uid is null then raise exception 'login_necessario' using errcode = '28000'; end if;
  return jsonb_build_object(
    'ativo', coalesce((cfg->>'ativo')::boolean, false),
    'codigo', (select codigo_indicacao from public.profiles where id = v_uid),
    'convidados', (select count(*) from public.indicacoes where indicador = v_uid),
    'valendo', (select count(*) from public.indicacoes where indicador = v_uid and qualificada_em is not null),
    'meta', coalesce((cfg->>'meta')::int, 3),
    'premio_texto', cfg->>'premio_texto',
    'premios', coalesce((select jsonb_agg(jsonb_build_object('produto', p.titulo, 'slug', p.slug, 'em', ip.concedido_em) order by ip.concedido_em)
                         from public.indicacao_premios ip join public.produtos p on p.id = ip.produto_id where ip.indicador = v_uid), '[]'::jsonb));
end $$;

-- =====================================================================
-- Funções existentes que ganham os recursos novos
-- =====================================================================
create or replace function public.meu_perfil()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select case when auth.uid() is null then null else (
    select jsonb_build_object('id', id, 'email', email, 'nome', nome, 'whatsapp', whatsapp, 'perfil', perfil, 'uf', uf,
                              'consent_ce', consent_ce, 'consent_parceiros', consent_parceiros, 'papel', papel,
                              'completo', (nome is not null and perfil is not null),
                              'codigo_indicacao', codigo_indicacao, 'ranking_publico', ranking_publico)
    from public.profiles where id = auth.uid()) end;
$$;

-- Aula: agora com vídeo protegido (Bunny assinado + limite de aparelhos), áudios e quiz.
-- p_aparelho é opcional: o site antigo continua funcionando para YouTube, Panda e texto.
drop function if exists public.aula_detalhe(uuid);
create or replace function public.aula_detalhe(p_aula uuid, p_aparelho text default null, p_aparelho_desc text default null)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  a public.aulas;
  p public.produtos;
  c public.aulas_conteudo;
  v_liberada boolean;
  v_url text; v_prot jsonb := null; v_email text;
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
  v_url := c.video_embed_url;
  if c.video_provedor = 'bunny' and v_url is not null then
    select email into v_email from public.profiles where id = v_uid;
    if a.previa and v_uid is null then
      v_url := public._bunny_assinar(v_url, 300);
      v_prot := jsonb_build_object('ativa', true);
    elsif public._aparelho_ok(v_uid, p_aparelho, p_aparelho_desc) then
      v_url := public._bunny_assinar(v_url, 300);
      v_prot := jsonb_build_object('ativa', true, 'marca', v_email);
    else
      v_url := null;
      v_prot := jsonb_build_object('ativa', true, 'marca', v_email,
        'erro', case when p_aparelho is null then 'aparelho_necessario' else 'limite_aparelhos' end,
        'limite', coalesce((public._config('protecao')->>'limite_aparelhos')::int, 2));
    end if;
  end if;
  return jsonb_build_object(
    'aula', jsonb_build_object('id', a.id, 'titulo', a.titulo, 'tipo', a.tipo, 'duracao_min', a.duracao_min, 'previa', a.previa,
              'video_provedor', c.video_provedor, 'video_embed_url', v_url, 'texto', c.texto,
              'arquivo_path', c.arquivo_path, 'arquivo_nome', c.arquivo_nome, 'aviso', c.aviso,
              'audios', coalesce((select jsonb_agg(jsonb_build_object('voz', x->>'voz', 'nome', x->>'nome', 'path', x->>'path', 'duracao_s', x->'duracao_s'))
                                  from jsonb_array_elements(coalesce(c.audios, '[]'::jsonb)) x), '[]'::jsonb),
              'quiz', (select count(*) from public.quiz_perguntas q where q.aula_id = a.id and q.publicado),
              'protecao', v_prot,
              'concluida', exists (select 1 from public.progresso g where g.user_id = v_uid and g.aula_id = a.id)),
    'produto', jsonb_build_object('id', p.id, 'slug', p.slug, 'titulo', p.titulo, 'tipo', p.tipo, 'emite_certificado', p.emite_certificado,
              'patrocinador', (select jsonb_build_object('nome', s.nome, 'exemplo', s.exemplo) from public.patrocinadores s where s.id = p.patrocinador_id)),
    'aulas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'titulo', x.titulo, 'tipo', x.tipo, 'duracao_min', x.duracao_min,
                         'concluida', exists (select 1 from public.progresso g where g.user_id = v_uid and g.aula_id = x.id)) order by x.ordem)
                       from public.aulas x where x.produto_id = p.id and x.publicado), '[]'::jsonb),
    'certificado', (select c2.codigo from public.certificados c2 where c2.user_id = v_uid and c2.produto_id = p.id)
  );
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
  perform public._qualificar_indicacao(v_uid);
  select count(*) into v_total from public.aulas where produto_id = a.produto_id and publicado;
  select count(*) into v_feitas from public.progresso g join public.aulas x on x.id = g.aula_id
    where g.user_id = v_uid and g.produto_id = a.produto_id and x.publicado;
  if v_feitas >= v_total then v_cert := public.emitir_certificado(a.produto_id); end if;
  return jsonb_build_object('concluidas', v_feitas, 'total', v_total, 'certificado', v_cert,
    'proxima_aula', (select x.id from public.aulas x where x.produto_id = a.produto_id and x.publicado and x.ordem > a.ordem order by x.ordem limit 1));
end $$;

-- =====================================================================
-- 7. Área do fundador
-- =====================================================================
create or replace function public.admin_produtos()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._exigir_admin();
  return jsonb_build_object(
    'profissoes', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nome', nome) order by ordem, nome) from public.profissoes), '[]'::jsonb),
    'patrocinadores', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nome', nome) order by nome) from public.patrocinadores), '[]'::jsonb),
    'produtos', coalesce((select jsonb_agg(jsonb_build_object(
      'id', p.id, 'slug', p.slug, 'tipo', p.tipo, 'titulo', p.titulo, 'subtitulo', p.subtitulo, 'descricao', p.descricao,
      'capa_url', p.capa_url, 'link_externo', p.link_externo, 'gratuito', p.gratuito, 'preco_centavos', p.preco_centavos,
      'parcelas_max', p.parcelas_max, 'patrocinador_id', p.patrocinador_id, 'emite_certificado', p.emite_certificado,
      'carga_horaria_horas', p.carga_horaria_horas, 'oferta', p.oferta, 'publicado', p.publicado, 'ordem', p.ordem,
      'exemplo', p.exemplo, 'objetivos', to_jsonb(p.objetivos),
      'profissoes', coalesce((select jsonb_agg(pp.profissao_id) from public.produto_profissoes pp where pp.produto_id = p.id), '[]'::jsonb),
      'alunos', (select count(*) from public.acessos ac where ac.produto_id = p.id and ac.status = 'ativo'),
      'modulos', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'titulo', m.titulo, 'ordem', m.ordem) order by m.ordem, m.titulo)
                           from public.modulos m where m.produto_id = p.id), '[]'::jsonb),
      'aulas', coalesce((select jsonb_agg(jsonb_build_object(
          'id', a.id, 'modulo_id', a.modulo_id, 'titulo', a.titulo, 'ordem', a.ordem, 'tipo', a.tipo,
          'duracao_min', a.duracao_min, 'previa', a.previa, 'publicado', a.publicado,
          'video_provedor', c.video_provedor, 'video_embed_url', c.video_embed_url, 'texto', c.texto,
          'arquivo_path', c.arquivo_path, 'arquivo_nome', c.arquivo_nome, 'aviso', c.aviso,
          'audios', coalesce(c.audios, '[]'::jsonb),
          'quiz', (select count(*) from public.quiz_perguntas q where q.aula_id = a.id)) order by a.ordem, a.titulo)
        from public.aulas a left join public.aulas_conteudo c on c.aula_id = a.id where a.produto_id = p.id), '[]'::jsonb)
    ) order by p.ordem, p.titulo) from public.produtos p), '[]'::jsonb)
  );
end $$;

create or replace function public.admin_salvar_produto(p jsonb)
returns uuid language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_grat boolean := coalesce((p->>'gratuito')::boolean, true);
begin
  perform public._exigir_admin();
  if coalesce(trim(p->>'titulo'), '') = '' then raise exception 'titulo_obrigatorio' using errcode = '22023'; end if;
  if v_id is null then
    insert into public.produtos (slug, tipo, titulo) values (p->>'slug', p->>'tipo', p->>'titulo') returning id into v_id;
  end if;
  update public.produtos set
    slug = p->>'slug', tipo = p->>'tipo', titulo = trim(p->>'titulo'),
    subtitulo = nullif(trim(coalesce(p->>'subtitulo', '')), ''), descricao = nullif(trim(coalesce(p->>'descricao', '')), ''),
    capa_url = nullif(trim(coalesce(p->>'capa_url', '')), ''), link_externo = nullif(trim(coalesce(p->>'link_externo', '')), ''),
    gratuito = v_grat,
    preco_centavos = case when v_grat then 0 else coalesce((p->>'preco_centavos')::int, 0) end,
    parcelas_max = case when v_grat then 1 else greatest(1, least(12, coalesce((p->>'parcelas_max')::int, 1))) end,
    patrocinador_id = nullif(p->>'patrocinador_id', '')::uuid,
    emite_certificado = coalesce((p->>'emite_certificado')::boolean, false),
    carga_horaria_horas = nullif(p->>'carga_horaria_horas', '')::numeric,
    oferta = coalesce(p->'oferta', oferta),
    objetivos = case when p ? 'objetivos' then coalesce(array(select jsonb_array_elements_text(p->'objetivos')), '{}') else objetivos end,
    publicado = coalesce((p->>'publicado')::boolean, false),
    ordem = coalesce((p->>'ordem')::int, 0)
  where id = v_id;
  if p ? 'profissoes' then
    delete from public.produto_profissoes where produto_id = v_id;
    insert into public.produto_profissoes (produto_id, profissao_id)
      select v_id, x from jsonb_array_elements_text(p->'profissoes') x
      where exists (select 1 from public.profissoes pf where pf.id = x)
      on conflict do nothing;
  end if;
  return v_id;
end $$;

create or replace function public.admin_resumo()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._exigir_admin();
  return jsonb_build_object(
    'alunos',           (select count(*) from public.profiles where papel = 'aluno'),
    'alunos_7d',        (select count(*) from public.profiles where papel = 'aluno' and created_at > now() - interval '7 days'),
    'cadastros_relatorio',    (select count(*) from public.leads),
    'cadastros_relatorio_7d', (select count(*) from public.leads where created_at > now() - interval '7 days'),
    'vendas_pagas',     (select count(*) from public.pedidos where status = 'pago'),
    'receita_centavos', (select coalesce(sum(valor_centavos), 0) from public.pedidos where status = 'pago'),
    'certificados',     (select count(*) from public.certificados),
    'aulas_concluidas', (select count(*) from public.progresso),
    'quiz_respondidos', (select count(*) from public.quiz_tentativas),
    'quiz_acerto_pct',  (select round(100.0 * sum(acertos) / nullif(sum(total), 0)) from public.quiz_tentativas where primeira),
    'diagnosticos',     (select count(*) from public.diagnosticos),
    'indicacoes',       (select count(*) from public.indicacoes),
    'indicacoes_valendo', (select count(*) from public.indicacoes where qualificada_em is not null)
  );
end $$;

create or replace function public.admin_quiz(p_aula uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._exigir_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'ordem', q.ordem, 'enunciado', q.enunciado, 'opcoes', q.opcoes,
      'correta', q.correta, 'explicacao', q.explicacao, 'publicado', q.publicado,
      'respostas', (select count(*) from public.quiz_tentativas t where t.aula_id = q.aula_id and t.respostas @> jsonb_build_array(jsonb_build_object('pergunta', q.id::text)))
    ) order by q.ordem, q.created_at) from public.quiz_perguntas q where q.aula_id = p_aula), '[]'::jsonb);
end $$;

create or replace function public.admin_salvar_pergunta(p jsonb)
returns uuid language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_ops jsonb;
begin
  perform public._exigir_admin();
  select coalesce(jsonb_agg(to_jsonb(trim(x))), '[]'::jsonb) into v_ops
    from jsonb_array_elements_text(coalesce(p->'opcoes', '[]'::jsonb)) x where trim(x) <> '';
  if v_id is null then
    insert into public.quiz_perguntas (aula_id, ordem, enunciado, opcoes, correta, explicacao, publicado)
    values ((p->>'aula_id')::uuid, coalesce((p->>'ordem')::int, 0), trim(p->>'enunciado'), v_ops,
            coalesce((p->>'correta')::int, 0), nullif(trim(coalesce(p->>'explicacao', '')), ''), coalesce((p->>'publicado')::boolean, true))
    returning id into v_id;
  else
    update public.quiz_perguntas set ordem = coalesce((p->>'ordem')::int, ordem), enunciado = trim(p->>'enunciado'), opcoes = v_ops,
      correta = coalesce((p->>'correta')::int, 0), explicacao = nullif(trim(coalesce(p->>'explicacao', '')), ''),
      publicado = coalesce((p->>'publicado')::boolean, true)
    where id = v_id;
  end if;
  return v_id;
end $$;

create or replace function public.admin_excluir_pergunta(p_id uuid)
returns void language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform public._exigir_admin();
  delete from public.quiz_perguntas where id = p_id;
end $$;

-- Áudios enviados à mão (o gerador automático grava pela função do servidor)
create or replace function public.admin_salvar_audios(p_aula uuid, p_audios jsonb)
returns void language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform public._exigir_admin();
  if jsonb_typeof(coalesce(p_audios, 'null'::jsonb)) <> 'array' or jsonb_array_length(p_audios) > 3 then
    raise exception 'audios_invalidos' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_audios) x where coalesce(x->>'path', '') !~ '^audios/[A-Za-z0-9/_.-]+\.(mp3|m4a|ogg)$') then
    raise exception 'caminho_invalido' using errcode = '22023';
  end if;
  insert into public.aulas_conteudo (aula_id, audios) values (p_aula, p_audios)
  on conflict (aula_id) do update set audios = excluded.audios;
end $$;

create or replace function public.admin_aparelhos(p_email text)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_user uuid;
begin
  perform public._exigir_admin();
  select id into v_user from public.profiles where lower(email) = lower(trim(p_email));
  if v_user is null then return jsonb_build_object('ok', false, 'erro', 'email_sem_cadastro'); end if;
  return jsonb_build_object('ok', true, 'aparelhos', coalesce((select jsonb_agg(jsonb_build_object('descricao', descricao, 'criado_em', criado_em, 'ultimo_uso', ultimo_uso) order by ultimo_uso desc)
                                                              from public.aparelhos where user_id = v_user), '[]'::jsonb));
end $$;

create or replace function public.admin_liberar_aparelhos(p_email text)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_user uuid; v_n int;
begin
  perform public._exigir_admin();
  select id into v_user from public.profiles where lower(email) = lower(trim(p_email));
  if v_user is null then return jsonb_build_object('ok', false, 'erro', 'email_sem_cadastro'); end if;
  delete from public.aparelhos where user_id = v_user;
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', true, 'removidos', v_n);
end $$;

create or replace function public.admin_config()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._exigir_admin();
  return jsonb_build_object('protecao', public._config('protecao'), 'indicacao', public._config('indicacao'),
    'bunny_assinatura', exists (select 1 from vault.secrets where name = 'bunny_token_key'));
end $$;

create or replace function public.admin_salvar_config(p_chave text, p_valor jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v jsonb;
begin
  perform public._exigir_admin();
  if p_chave = 'protecao' then
    v := jsonb_build_object(
      'limite_aparelhos', greatest(1, least(10, coalesce((p_valor->>'limite_aparelhos')::int, 2))),
      'marca_dagua', case when p_valor->>'marca_dagua' in ('protegidos', 'todos', 'nenhum') then p_valor->>'marca_dagua' else 'protegidos' end);
  elsif p_chave = 'indicacao' then
    if nullif(p_valor->>'premio_produto_id', '') is not null
       and not exists (select 1 from public.produtos where id = (p_valor->>'premio_produto_id')::uuid) then
      raise exception 'produto_invalido' using errcode = '22023';
    end if;
    v := jsonb_build_object(
      'ativo', coalesce((p_valor->>'ativo')::boolean, true),
      'meta', greatest(1, least(50, coalesce((p_valor->>'meta')::int, 3))),
      'aulas_para_valer', greatest(1, least(20, coalesce((p_valor->>'aulas_para_valer')::int, 1))),
      'premio_produto_id', nullif(p_valor->>'premio_produto_id', ''),
      'premio_texto', left(nullif(trim(coalesce(p_valor->>'premio_texto', '')), ''), 300));
  else
    raise exception 'chave_invalida' using errcode = '22023';
  end if;
  insert into public.escola_config (chave, valor, atualizado_em) values (p_chave, v, now())
  on conflict (chave) do update set valor = excluded.valor, atualizado_em = now();
  return v;
end $$;

-- =====================================================================
-- Permissões das funções
-- =====================================================================
revoke execute on function
  public._config(text), public._aparelho_ok(uuid, text, text), public._bunny_assinar(text, integer),
  public._nome_ranking(text), public._pontos(uuid, timestamptz), public._novo_codigo(),
  public._registrar_indicacao_novo_usuario(), public._qualificar_indicacao(uuid)
  from public, anon, authenticated;

revoke execute on function
  public.quiz_da_aula(uuid), public.responder_quiz(uuid, jsonb), public.ranking(text, text), public.definir_ranking_publico(boolean),
  public.salvar_diagnostico(jsonb), public.meu_diagnostico(), public.minhas_indicacoes(),
  public.admin_quiz(uuid), public.admin_salvar_pergunta(jsonb), public.admin_excluir_pergunta(uuid),
  public.admin_salvar_audios(uuid, jsonb), public.admin_aparelhos(text), public.admin_liberar_aparelhos(text),
  public.admin_config(), public.admin_salvar_config(text, jsonb)
  from public, anon;
grant execute on function
  public.quiz_da_aula(uuid), public.responder_quiz(uuid, jsonb), public.ranking(text, text), public.definir_ranking_publico(boolean),
  public.salvar_diagnostico(jsonb), public.meu_diagnostico(), public.minhas_indicacoes(),
  public.admin_quiz(uuid), public.admin_salvar_pergunta(jsonb), public.admin_excluir_pergunta(uuid),
  public.admin_salvar_audios(uuid, jsonb), public.admin_aparelhos(text), public.admin_liberar_aparelhos(text),
  public.admin_config(), public.admin_salvar_config(text, jsonb)
  to authenticated;

grant execute on function public.config_publica(), public.recomendar_trilhas(text, text),
  public.aula_detalhe(uuid, text, text) to anon, authenticated;
