-- Relatório do patrocinador (gerado pelo fundador na Área do fundador).
-- Só agregados: nenhum nome, e-mail ou telefone sai daqui. Grupos com menos de 3 pessoas
-- viram "Outros" e perguntas do quiz com menos de 3 respostas não mostram percentual.
-- O período é por data de Brasília, com início e fim inclusivos.

-- Lista de marcas para a aba "Patrocinadores"
create or replace function public.admin_patrocinadores()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._exigir_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', pa.id, 'nome', pa.nome, 'slug', pa.slug, 'site', pa.site, 'logo_url', pa.logo_url, 'ativo', pa.ativo, 'exemplo', pa.exemplo,
      'desde', pa.created_at,
      'produtos', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'titulo', p.titulo, 'publicado', p.publicado) order by p.titulo)
                            from public.produtos p where p.patrocinador_id = pa.id), '[]'::jsonb),
      'inscritos', (select count(*) from public.acessos ac join public.produtos p on p.id = ac.produto_id
                    where p.patrocinador_id = pa.id and ac.status = 'ativo')
    ) order by pa.exemplo, not pa.ativo, pa.nome)
    from public.patrocinadores pa), '[]'::jsonb);
end $$;

-- Distribuição de pessoas (sem repetir quem está em duas trilhas) por perfil ou UF, com a regra dos 3
create or replace function public._agregado_patrocinador(p_pat uuid, p_campo text, p_fim timestamptz)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('chave', k, 'inscritos', n) order by (k = 'outros'), n desc, k), '[]'::jsonb)
  from (
    select k, sum(n)::int as n from (
      select case when count(*) < 3 then 'outros' else k0 end as k, count(*) as n
      from (
        select distinct pr.id,
               case when p_campo = 'uf' then coalesce(pr.uf, 'nao_informado') else coalesce(pr.perfil, 'nao_informado') end as k0
        from public.acessos ac
        join public.produtos p on p.id = ac.produto_id
        join public.profiles pr on pr.id = ac.user_id
        where p.patrocinador_id = p_pat and ac.status = 'ativo' and ac.created_at < p_fim
      ) b group by k0
    ) t group by k
  ) u;
$$;

-- Números de um produto no período
create or replace function public._relatorio_produto(p_produto uuid, p_ini timestamptz, p_fim timestamptz)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  with ac as (select * from public.acessos where produto_id = p_produto and status = 'ativo' and created_at < p_fim),
  prog as (select * from public.progresso where produto_id = p_produto and concluida_em < p_fim),
  cert as (select * from public.certificados where produto_id = p_produto and emitido_em < p_fim),
  qt as (select t.* from public.quiz_tentativas t join public.aulas a on a.id = t.aula_id
         where a.produto_id = p_produto and t.primeira and t.criado_em >= p_ini and t.criado_em < p_fim)
  select jsonb_build_object(
    'produto_id', p.id, 'slug', p.slug, 'titulo', p.titulo, 'tipo', p.tipo, 'publicado', p.publicado, 'gratuito', p.gratuito,
    'aulas_publicadas', (select count(*) from public.aulas a where a.produto_id = p.id and a.publicado),
    'inscritos_periodo', (select count(*) from ac where created_at >= p_ini),
    'inscritos_total', (select count(*) from ac),
    'alunos_ativos_periodo', (select count(distinct user_id) from prog where concluida_em >= p_ini),
    'aulas_concluidas_periodo', (select count(*) from prog where concluida_em >= p_ini),
    'certificados_periodo', (select count(*) from cert where emitido_em >= p_ini),
    'certificados_total', (select count(*) from cert),
    'autorizaram_contato', (select count(*) from ac join public.profiles pr on pr.id = ac.user_id where pr.consent_parceiros),
    'quiz', jsonb_build_object('alunos', (select count(distinct user_id) from qt),
                               'acertos', coalesce((select sum(acertos) from qt), 0),
                               'respostas', coalesce((select sum(total) from qt), 0)),
    'aulas', coalesce((
      select jsonb_agg(jsonb_build_object('titulo', a.titulo, 'ordem', a.ordem,
               'concluidas_periodo', (select count(*) from prog where prog.aula_id = a.id and concluida_em >= p_ini),
               'concluidas_total', (select count(*) from prog where prog.aula_id = a.id))
             order by m.ordem nulls first, a.ordem)
      from public.aulas a left join public.modulos m on m.id = a.modulo_id
      where a.produto_id = p.id and a.publicado), '[]'::jsonb),
    'perguntas', coalesce((
      select jsonb_agg(jsonb_build_object('aula', x.aula, 'enunciado', x.enunciado, 'respostas', x.n,
               'acerto_pct', case when x.n >= 3 then round(100.0 * x.acertos / x.n) end)
             order by x.aula_ordem, x.ordem)
      from (
        select a.titulo as aula, a.ordem as aula_ordem, q.ordem, q.enunciado,
               count(r.v) as n, count(r.v) filter (where r.v->>'escolha' = q.correta::text) as acertos
        from public.quiz_perguntas q
        join public.aulas a on a.id = q.aula_id
        left join lateral (
          select v from qt cross join lateral jsonb_array_elements(qt.respostas) v
          where qt.aula_id = q.aula_id and v->>'pergunta' = q.id::text
        ) r on true
        where a.produto_id = p.id and q.publicado
        group by q.id, a.titulo, a.ordem, q.ordem, q.enunciado
      ) x), '[]'::jsonb),
    'por_perfil', public._agregado_trilha(p.id, 'perfil'),
    'por_uf', public._agregado_trilha(p.id, 'uf')
  ) from public.produtos p where p.id = p_produto;
$$;

-- Relatório completo de uma marca
create or replace function public.admin_relatorio_patrocinador(p_patrocinador uuid, p_de date default null, p_ate date default null)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_de date := coalesce(p_de, date_trunc('month', v_hoje)::date);
  v_ate date := coalesce(p_ate, v_hoje);
  v_ini timestamptz; v_fim timestamptz;
  v_pat public.patrocinadores;
begin
  perform public._exigir_admin();
  select * into v_pat from public.patrocinadores where id = p_patrocinador;
  if not found then raise exception 'patrocinador_nao_encontrado' using errcode = '22023'; end if;
  if v_de > v_ate then raise exception 'periodo_invalido' using errcode = '22023'; end if;
  if v_ate - v_de > 1100 then raise exception 'periodo_longo' using errcode = '22023'; end if;
  v_ini := v_de::timestamp at time zone 'America/Sao_Paulo';
  v_fim := (v_ate + 1)::timestamp at time zone 'America/Sao_Paulo';

  return jsonb_build_object(
    'patrocinador', jsonb_build_object('id', v_pat.id, 'nome', v_pat.nome, 'slug', v_pat.slug, 'site', v_pat.site,
                                       'logo_url', v_pat.logo_url, 'ativo', v_pat.ativo, 'exemplo', v_pat.exemplo),
    'periodo', jsonb_build_object('de', v_de, 'ate', v_ate),
    'gerado_em', now(),
    'pessoas', jsonb_build_object(
      'total', (select count(distinct ac.user_id) from public.acessos ac join public.produtos p on p.id = ac.produto_id
                where p.patrocinador_id = v_pat.id and ac.status = 'ativo' and ac.created_at < v_fim),
      'novas_periodo', (select count(distinct ac.user_id) from public.acessos ac join public.produtos p on p.id = ac.produto_id
                        where p.patrocinador_id = v_pat.id and ac.status = 'ativo' and ac.created_at >= v_ini and ac.created_at < v_fim),
      'ativas_periodo', (select count(distinct pg.user_id) from public.progresso pg join public.produtos p on p.id = pg.produto_id
                         where p.patrocinador_id = v_pat.id and pg.concluida_em >= v_ini and pg.concluida_em < v_fim),
      'autorizaram_contato', (select count(distinct ac.user_id) from public.acessos ac join public.produtos p on p.id = ac.produto_id
                              join public.profiles pr on pr.id = ac.user_id
                              where p.patrocinador_id = v_pat.id and ac.status = 'ativo' and ac.created_at < v_fim and pr.consent_parceiros)),
    'por_perfil', public._agregado_patrocinador(v_pat.id, 'perfil', v_fim),
    'por_uf', public._agregado_patrocinador(v_pat.id, 'uf', v_fim),
    'meses', coalesce((
      select jsonb_agg(jsonb_build_object(
        'mes', to_char(m, 'YYYY-MM'),
        'inscricoes', (select count(*) from public.acessos ac join public.produtos p on p.id = ac.produto_id
                       where p.patrocinador_id = v_pat.id and ac.status = 'ativo'
                         and ac.created_at >= greatest(v_ini, m at time zone 'America/Sao_Paulo')
                         and ac.created_at < least(v_fim, (m + interval '1 month') at time zone 'America/Sao_Paulo')),
        'aulas', (select count(*) from public.progresso pg join public.produtos p on p.id = pg.produto_id
                  where p.patrocinador_id = v_pat.id
                    and pg.concluida_em >= greatest(v_ini, m at time zone 'America/Sao_Paulo')
                    and pg.concluida_em < least(v_fim, (m + interval '1 month') at time zone 'America/Sao_Paulo')),
        'certificados', (select count(*) from public.certificados c join public.produtos p on p.id = c.produto_id
                         where p.patrocinador_id = v_pat.id
                           and c.emitido_em >= greatest(v_ini, m at time zone 'America/Sao_Paulo')
                           and c.emitido_em < least(v_fim, (m + interval '1 month') at time zone 'America/Sao_Paulo'))
      ) order by m)
      from generate_series(date_trunc('month', v_de::timestamp), date_trunc('month', v_ate::timestamp), interval '1 month') m), '[]'::jsonb),
    'produtos', coalesce((select jsonb_agg(public._relatorio_produto(p.id, v_ini, v_fim) order by p.titulo)
                          from public.produtos p where p.patrocinador_id = v_pat.id), '[]'::jsonb)
  );
end $$;

revoke execute on function public.admin_patrocinadores(), public.admin_relatorio_patrocinador(uuid, date, date),
                           public._agregado_patrocinador(uuid, text, timestamptz), public._relatorio_produto(uuid, timestamptz, timestamptz)
  from public, anon, authenticated;
grant execute on function public.admin_patrocinadores(), public.admin_relatorio_patrocinador(uuid, date, date) to authenticated;

-- Cadastro de marca pela Área do fundador (antes só pelo Table Editor do Supabase)
create or replace function public.admin_salvar_patrocinador(p jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_nome text := btrim(coalesce(p->>'nome', ''));
        v_slug text := lower(btrim(coalesce(p->>'slug', ''))); v_site text := nullif(btrim(coalesce(p->>'site', '')), '');
        v_logo text := nullif(btrim(coalesce(p->>'logo_url', '')), '');
begin
  perform public._exigir_admin();
  if v_nome = '' then raise exception 'nome_obrigatorio' using errcode = '22023'; end if;
  if v_slug !~ '^[a-z0-9-]+$' then raise exception 'slug_invalido' using errcode = '22023'; end if;
  if v_site is not null and v_site !~* '^https?://' then v_site := 'https://' || v_site; end if;
  if v_logo is not null and v_logo !~* '^https://' then raise exception 'logo_invalido' using errcode = '22023'; end if;
  if v_id is null then
    insert into public.patrocinadores (nome, slug, site, logo_url, ativo, exemplo)
    values (v_nome, v_slug, v_site, v_logo, coalesce((p->>'ativo')::boolean, true), false) returning id into v_id;
  else
    update public.patrocinadores set nome = v_nome, slug = v_slug, site = v_site, logo_url = v_logo,
           ativo = coalesce((p->>'ativo')::boolean, ativo)
    where id = v_id;
    if not found then raise exception 'patrocinador_nao_encontrado' using errcode = '22023'; end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;
revoke execute on function public.admin_salvar_patrocinador(jsonb) from public, anon, authenticated;
grant execute on function public.admin_salvar_patrocinador(jsonb) to authenticated;
