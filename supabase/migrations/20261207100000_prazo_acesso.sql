-- ConstruExpert · prazo de acesso aos cursos pagos (07/12/2026), no modelo da Academia Rafael Toro:
-- 180 dias a partir da compra, salvo outro prazo do produto; prazo vazio = vitalício (enquanto a escola operar).
-- Vale só para acesso por compra. Grátis, patrocinado e cortesia não expiram. Acessos comprados antes desta data
-- ficam sem prazo (expira_em vazio).

alter table public.produtos add column if not exists prazo_acesso_dias integer default 180;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'produtos_prazo_acesso_valido') then
    alter table public.produtos add constraint produtos_prazo_acesso_valido
      check (prazo_acesso_dias is null or prazo_acesso_dias between 1 and 3650);
  end if;
end $$;
comment on column public.produtos.prazo_acesso_dias is 'Dias de acesso a partir da compra (padrão 180). Vazio = vitalício, enquanto a escola operar.';

alter table public.acessos add column if not exists expira_em timestamptz;
comment on column public.acessos.expira_em is 'Fim do acesso comprado. Vazio = sem prazo.';

-- Calcula o fim do acesso quando uma compra é liberada (ou recomprada depois de vencer).
-- Parcelas do cartão não renovam o prazo: só nova liberação, troca de origem ou acesso já vencido.
create or replace function public._acesso_prazo()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_dias integer;
begin
  if new.origem = 'compra' and new.status = 'ativo' then
    if tg_op = 'INSERT' or old.status is distinct from 'ativo' or old.origem is distinct from 'compra'
       or (old.expira_em is not null and old.expira_em <= now()) then
      select prazo_acesso_dias into v_dias from public.produtos where id = new.produto_id;
      new.expira_em := case when v_dias is null then null else now() + make_interval(days => v_dias) end;
    end if;
  elsif new.origem is distinct from 'compra' then
    new.expira_em := null;
  end if;
  return new;
end $$;
revoke execute on function public._acesso_prazo() from public, anon, authenticated;

drop trigger if exists acessos_prazo on public.acessos;
create trigger acessos_prazo before insert or update on public.acessos
  for each row execute function public._acesso_prazo();

create or replace function public.tem_acesso(p_produto uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.acessos
    where user_id = auth.uid() and produto_id = p_produto and status = 'ativo'
      and (expira_em is null or expira_em > now())
  );
$$;

create or replace function public._produto_card(p public.produtos)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'id', p.id, 'slug', p.slug, 'tipo', p.tipo, 'titulo', p.titulo, 'subtitulo', p.subtitulo,
    'capa_url', p.capa_url, 'link_externo', p.link_externo, 'gratuito', p.gratuito,
    'preco_centavos', p.preco_centavos, 'parcelas_max', p.parcelas_max,
    'carga_horaria_horas', p.carga_horaria_horas, 'emite_certificado', p.emite_certificado,
    'exemplo', p.exemplo, 'ordem', p.ordem,
    'prazo_acesso_dias', case when p.gratuito then null else p.prazo_acesso_dias end,
    'acesso_vitalicio', (not p.gratuito and p.prazo_acesso_dias is null),
    'aulas', (select count(*) from public.aulas a where a.produto_id = p.id and a.publicado),
    'profissoes', coalesce((select jsonb_agg(pp.profissao_id order by pp.profissao_id) from public.produto_profissoes pp where pp.produto_id = p.id), '[]'::jsonb),
    'patrocinador', (select jsonb_build_object('nome', s.nome, 'slug', s.slug, 'site', s.site, 'logo_url', s.logo_url, 'exemplo', s.exemplo)
                     from public.patrocinadores s where s.id = p.patrocinador_id and s.ativo)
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
      (select jsonb_build_object(
          'status', case when ac.status = 'ativo' and ac.expira_em is not null and ac.expira_em <= now() then 'expirado' else ac.status end,
          'origem', ac.origem, 'expira_em', ac.expira_em)
       from public.acessos ac where ac.user_id = v_uid and ac.produto_id = p.id) end,
    'pedido_aberto', case when v_uid is null then null else
      (select jsonb_build_object('id', pe.id, 'forma', pe.forma, 'status', pe.status, 'link', pe.link_pagamento, 'pix_payload', pe.pix_payload)
       from public.pedidos pe where pe.user_id = v_uid and pe.produto_id = p.id and pe.status = 'aguardando'
       order by pe.created_at desc limit 1) end
  );
  return v;
end $$;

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
          'expira_em', ac.expira_em,
          'expirado', (ac.expira_em is not null and ac.expira_em <= now()),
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
        and not exists (select 1 from public.acessos ac where ac.user_id = v_uid and ac.produto_id = pe.produto_id and ac.status = 'ativo'
                          and (ac.expira_em is null or ac.expira_em > now()))), '[]'::jsonb)
  );
end $$;

-- Área do fundador: prazo no editor do produto
create or replace function public._admin_salvar_prazo(p_id uuid, p jsonb)
returns void language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if p ? 'prazo_acesso_dias' then
    update public.produtos set prazo_acesso_dias = nullif(p->>'prazo_acesso_dias', '')::int where id = p_id;
  end if;
end $$;
revoke execute on function public._admin_salvar_prazo(uuid, jsonb) from public, anon, authenticated;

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
      'exemplo', p.exemplo, 'objetivos', to_jsonb(p.objetivos), 'prazo_acesso_dias', p.prazo_acesso_dias,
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
  perform public._admin_salvar_prazo(v_id, p);
  return v_id;
end $$;
