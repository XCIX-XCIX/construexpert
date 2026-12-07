-- Papel "marketing": equipe da Sul Eventos com acesso à Área do fundador, abaixo do fundador.
-- Pode: resumo (sem vendas e receita), cursos e materiais (aulas, quiz, áudios, capas e textos),
--       patrocinadores (cadastro e relatórios), cadastros do Relatório (só de quem aceitou receber conteúdo).
-- Não pode: vendas, lista de alunos, liberar acesso, papéis e equipe, proteção e indicação,
--           mudar preço, parcelas, gratuidade, prazo de acesso, marca parceira ou publicar/despublicar curso pago.
-- Só o fundador (papel admin) dá e tira acessos.

alter table public.profiles drop constraint if exists profiles_papel_check;
alter table public.profiles add constraint profiles_papel_check check (papel = any (array['aluno', 'patrocinador', 'marketing', 'admin']));

create or replace function public.e_equipe()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.profiles where id = auth.uid() and papel in ('admin', 'marketing'));
$$;

create or replace function public._exigir_equipe()
returns void language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.e_equipe() then raise exception 'sem_permissao' using errcode = '42501'; end if;
end $$;

-- Papel de quem abriu a Área do fundador: 'admin', 'marketing' ou null
create or replace function public.meu_papel_equipe()
returns text language sql stable security definer set search_path = public, pg_temp as $$
  select papel from public.profiles where id = auth.uid() and papel in ('admin', 'marketing');
$$;

-- Funções de conteúdo e de marcas passam a aceitar a equipe (troca só a checagem)
do $$
declare f record;
begin
  for f in
    select p.oid from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('admin_produtos', 'admin_salvar_modulo', 'admin_salvar_aula', 'admin_excluir_aula', 'admin_excluir_modulo',
                        'admin_quiz', 'admin_salvar_pergunta', 'admin_excluir_pergunta', 'admin_salvar_audios',
                        'admin_patrocinadores', 'admin_relatorio_patrocinador', 'admin_salvar_patrocinador')
  loop
    execute replace(pg_get_functiondef(f.oid), 'perform public._exigir_admin();', 'perform public._exigir_equipe();');
  end loop;
end $$;

-- Resumo: vendas e receita só para o fundador
create or replace function public.admin_resumo()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_admin boolean := public.e_admin();
begin
  perform public._exigir_equipe();
  return jsonb_build_object(
    'alunos',           (select count(*) from public.profiles where papel = 'aluno'),
    'alunos_7d',        (select count(*) from public.profiles where papel = 'aluno' and created_at > now() - interval '7 days'),
    'cadastros_relatorio',    (select count(*) from public.leads),
    'cadastros_relatorio_7d', (select count(*) from public.leads where created_at > now() - interval '7 days'),
    'vendas_pagas',     case when v_admin then (select count(*) from public.pedidos where status = 'pago') end,
    'receita_centavos', case when v_admin then (select coalesce(sum(valor_centavos), 0) from public.pedidos where status = 'pago') end,
    'certificados',     (select count(*) from public.certificados),
    'aulas_concluidas', (select count(*) from public.progresso),
    'quiz_respondidos', (select count(*) from public.quiz_tentativas),
    'quiz_acerto_pct',  (select round(100.0 * sum(acertos) / nullif(sum(total), 0)) from public.quiz_tentativas where primeira),
    'diagnosticos',     (select count(*) from public.diagnosticos),
    'indicacoes',       (select count(*) from public.indicacoes),
    'indicacoes_valendo', (select count(*) from public.indicacoes where qualificada_em is not null)
  );
end $$;

-- Cadastros do Relatório: o marketing só vê quem aceitou receber conteúdo do ConstruExpert
create or replace function public.admin_cadastros_relatorio()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_admin boolean := public.e_admin();
begin
  perform public._exigir_equipe();
  return coalesce((
    select jsonb_agg(jsonb_build_object('cadastrado_em', created_at, 'nome', nome, 'email', email, 'whatsapp', whatsapp,
      'perfil', perfil, 'uf', uf, 'edicao', edicao, 'consentimento', consentimento, 'origem', origem,
      'utm_source', utm_source, 'utm_campaign', utm_campaign) order by created_at desc)
    from (select * from public.leads where v_admin or consentimento order by created_at desc limit 20000) l), '[]'::jsonb);
end $$;

-- Produto: o marketing edita textos, capa, profissões, aulas e publica curso grátis.
-- Preço, parcelas, gratuidade, prazo, marca parceira e publicação de curso pago ficam com o fundador.
create or replace function public.admin_salvar_produto(p jsonb)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_grat boolean := coalesce((p->>'gratuito')::boolean, true);
        v_admin boolean := public.e_admin(); v_antes public.produtos;
begin
  perform public._exigir_equipe();
  if coalesce(trim(p->>'titulo'), '') = '' then raise exception 'titulo_obrigatorio' using errcode = '22023'; end if;
  if v_id is not null then select * into v_antes from public.produtos where id = v_id; end if;
  if not v_admin then
    -- o que a equipe não muda: vale o que já está gravado (produto novo nasce grátis e sem marca)
    v_grat := coalesce(v_antes.gratuito, true);
    p := p || jsonb_build_object('gratuito', v_grat, 'preco_centavos', coalesce(v_antes.preco_centavos, 0),
                                 'parcelas_max', coalesce(v_antes.parcelas_max, 1), 'patrocinador_id', coalesce(v_antes.patrocinador_id::text, ''));
    if v_antes.id is not null then
      p := p || jsonb_build_object('prazo_acesso_dias', coalesce(v_antes.prazo_acesso_dias::text, ''));
      if not v_grat then p := p || jsonb_build_object('publicado', v_antes.publicado); end if;
    else
      p := p - 'prazo_acesso_dias';
    end if;
  end if;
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

-- Papéis: só o fundador dá e tira; agora com "marketing"
create or replace function public.admin_definir_papel(p_email text, p_papel text, p_patrocinador uuid default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid;
begin
  perform public._exigir_admin();
  if p_papel not in ('aluno', 'marketing', 'admin', 'patrocinador') then raise exception 'papel_invalido' using errcode = '22023'; end if;
  if p_papel = 'patrocinador' and p_patrocinador is null then raise exception 'marca_obrigatoria' using errcode = '22023'; end if;
  select id into v_user from public.profiles where lower(email) = lower(trim(p_email));
  if v_user is null then return jsonb_build_object('ok', false, 'erro', 'email_sem_cadastro'); end if;
  if v_user = auth.uid() and p_papel <> 'admin' then raise exception 'nao_pode_tirar_o_proprio_admin' using errcode = '22023'; end if;
  update public.profiles set papel = p_papel, patrocinador_id = case when p_papel = 'patrocinador' then p_patrocinador end where id = v_user;
  return jsonb_build_object('ok', true);
end $$;

-- Quem tem acesso especial hoje (para o fundador conferir e tirar)
create or replace function public.admin_equipe()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._exigir_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object('email', pr.email, 'nome', pr.nome, 'papel', pr.papel, 'marca', pa.nome,
                                        'voce', pr.id = auth.uid(), 'desde', pr.updated_at)
           order by array_position(array['admin', 'marketing', 'patrocinador'], pr.papel), pr.email)
    from public.profiles pr left join public.patrocinadores pa on pa.id = pr.patrocinador_id
    where pr.papel in ('admin', 'marketing', 'patrocinador')), '[]'::jsonb);
end $$;

-- Arquivos (capas e conteúdo): equipe também envia
drop policy if exists "capas: admin gerencia" on storage.objects;
drop policy if exists "conteudo: admin gerencia" on storage.objects;
drop policy if exists "capas: equipe gerencia" on storage.objects;
drop policy if exists "conteudo: equipe gerencia" on storage.objects;
create policy "capas: equipe gerencia" on storage.objects for all to authenticated
  using (bucket_id = 'capas' and public.e_equipe()) with check (bucket_id = 'capas' and public.e_equipe());
create policy "conteudo: equipe gerencia" on storage.objects for all to authenticated
  using (bucket_id = 'conteudo' and public.e_equipe()) with check (bucket_id = 'conteudo' and public.e_equipe());

revoke execute on function public.e_equipe(), public._exigir_equipe(), public.meu_papel_equipe(), public.admin_equipe(),
                           public.admin_resumo(), public.admin_cadastros_relatorio(), public.admin_salvar_produto(jsonb),
                           public.admin_definir_papel(text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.e_equipe(), public.meu_papel_equipe(), public.admin_equipe(),
                          public.admin_resumo(), public.admin_cadastros_relatorio(), public.admin_salvar_produto(jsonb),
                          public.admin_definir_papel(text, text, uuid)
  to authenticated;
