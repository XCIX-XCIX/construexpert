-- Área do fundador (/admin/): funções do banco só para quem tem profiles.papel = 'admin'.
-- Toda escrita passa por estas funções (SECURITY DEFINER), que conferem o papel antes de qualquer coisa.
-- Arquivos: o admin envia direto ao Storage (bucket privado "conteudo" e bucket público "capas").

create or replace function public.e_admin()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.profiles where id = auth.uid() and papel = 'admin');
$$;

create or replace function public._exigir_admin()
returns void language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.e_admin() then raise exception 'sem_permissao' using errcode = '42501'; end if;
end $$;

-- ---------------------------------------------------------------- leitura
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
    'aulas_concluidas', (select count(*) from public.progresso)
  );
end $$;

create or replace function public.admin_alunos(p_busca text default null)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_b text := nullif(trim(coalesce(p_busca, '')), '');
begin
  perform public._exigir_admin();
  return coalesce((
    select jsonb_agg(x order by x.cadastrado_em desc) from (
      select p.id as user_id, p.created_at as cadastrado_em, p.nome, p.email, p.whatsapp, p.perfil, p.uf,
             p.consent_ce, p.consent_parceiros, p.papel, p.utm_source, p.utm_campaign,
             coalesce((select jsonb_agg(jsonb_build_object('produto', pr.titulo, 'origem', ac.origem) order by ac.created_at)
                       from public.acessos ac join public.produtos pr on pr.id = ac.produto_id
                       where ac.user_id = p.id and ac.status = 'ativo'), '[]'::jsonb) as produtos,
             (select count(*) from public.progresso pg where pg.user_id = p.id) as aulas_concluidas,
             (select count(*) from public.certificados c where c.user_id = p.id) as certificados
      from public.profiles p
      where v_b is null or p.email ilike '%' || v_b || '%' or p.nome ilike '%' || v_b || '%' or p.whatsapp ilike '%' || v_b || '%'
      order by p.created_at desc
      limit 5000
    ) x), '[]'::jsonb);
end $$;

create or replace function public.admin_vendas()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._exigir_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'pedido_id', pe.id, 'pedido_em', pe.created_at, 'produto', pr.titulo, 'valor_centavos', pe.valor_centavos,
      'forma', pe.forma, 'parcelas', pe.parcelas, 'status', pe.status, 'nota_fiscal_status', pe.nota_fiscal_status,
      'aluno', p.nome, 'email', p.email, 'cobranca_ref', pe.cobranca_ref) order by pe.created_at desc)
    from public.pedidos pe join public.produtos pr on pr.id = pe.produto_id left join public.profiles p on p.id = pe.user_id), '[]'::jsonb);
end $$;

create or replace function public.admin_cadastros_relatorio()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._exigir_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object('cadastrado_em', created_at, 'nome', nome, 'email', email, 'whatsapp', whatsapp,
      'perfil', perfil, 'uf', uf, 'edicao', edicao, 'consentimento', consentimento, 'origem', origem,
      'utm_source', utm_source, 'utm_campaign', utm_campaign) order by created_at desc)
    from (select * from public.leads order by created_at desc limit 20000) l), '[]'::jsonb);
end $$;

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
      'exemplo', p.exemplo,
      'profissoes', coalesce((select jsonb_agg(pp.profissao_id) from public.produto_profissoes pp where pp.produto_id = p.id), '[]'::jsonb),
      'alunos', (select count(*) from public.acessos ac where ac.produto_id = p.id and ac.status = 'ativo'),
      'modulos', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'titulo', m.titulo, 'ordem', m.ordem) order by m.ordem, m.titulo)
                           from public.modulos m where m.produto_id = p.id), '[]'::jsonb),
      'aulas', coalesce((select jsonb_agg(jsonb_build_object(
          'id', a.id, 'modulo_id', a.modulo_id, 'titulo', a.titulo, 'ordem', a.ordem, 'tipo', a.tipo,
          'duracao_min', a.duracao_min, 'previa', a.previa, 'publicado', a.publicado,
          'video_provedor', c.video_provedor, 'video_embed_url', c.video_embed_url, 'texto', c.texto,
          'arquivo_path', c.arquivo_path, 'arquivo_nome', c.arquivo_nome, 'aviso', c.aviso) order by a.ordem, a.titulo)
        from public.aulas a left join public.aulas_conteudo c on c.aula_id = a.id where a.produto_id = p.id), '[]'::jsonb)
    ) order by p.ordem, p.titulo) from public.produtos p), '[]'::jsonb)
  );
end $$;

-- ---------------------------------------------------------------- escrita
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

create or replace function public.admin_salvar_modulo(p jsonb)
returns uuid language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p->>'id', '')::uuid;
begin
  perform public._exigir_admin();
  if v_id is null then
    insert into public.modulos (produto_id, titulo, ordem) values ((p->>'produto_id')::uuid, trim(p->>'titulo'), coalesce((p->>'ordem')::int, 0)) returning id into v_id;
  else
    update public.modulos set titulo = trim(p->>'titulo'), ordem = coalesce((p->>'ordem')::int, ordem) where id = v_id;
  end if;
  return v_id;
end $$;

create or replace function public.admin_excluir_modulo(p_id uuid)
returns void language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform public._exigir_admin();
  delete from public.modulos where id = p_id;   -- as aulas ficam sem módulo (on delete set null)
end $$;

create or replace function public.admin_salvar_aula(p jsonb)
returns uuid language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; c jsonb := coalesce(p->'conteudo', '{}'::jsonb);
        v_url text := nullif(trim(coalesce(c->>'video_embed_url', '')), ''); v_prov text;
begin
  perform public._exigir_admin();
  if coalesce(trim(p->>'titulo'), '') = '' then raise exception 'titulo_obrigatorio' using errcode = '22023'; end if;
  if v_url is not null then
    v_prov := case when v_url ~* '^https://([a-z0-9-]+\.)*pandavideo\.com\.br/' then 'panda'
                   when v_url ~* '^https://(iframe|player)\.mediadelivery\.net/' then 'bunny' end;
    if v_prov is null then raise exception 'video_nao_permitido' using errcode = '22023'; end if;
  end if;
  if v_id is null then
    insert into public.aulas (produto_id, titulo) values ((p->>'produto_id')::uuid, trim(p->>'titulo')) returning id into v_id;
  end if;
  update public.aulas set
    modulo_id = nullif(p->>'modulo_id', '')::uuid, titulo = trim(p->>'titulo'), ordem = coalesce((p->>'ordem')::int, 0),
    tipo = coalesce(nullif(p->>'tipo', ''), case when v_url is not null then 'video' when c->>'arquivo_path' is not null then 'arquivo' else 'texto' end),
    duracao_min = nullif(p->>'duracao_min', '')::int, previa = coalesce((p->>'previa')::boolean, false),
    publicado = coalesce((p->>'publicado')::boolean, true)
  where id = v_id;
  insert into public.aulas_conteudo (aula_id, video_provedor, video_embed_url, texto, arquivo_path, arquivo_nome, aviso)
  values (v_id, v_prov, v_url, nullif(c->>'texto', ''), nullif(c->>'arquivo_path', ''), nullif(c->>'arquivo_nome', ''), nullif(c->>'aviso', ''))
  on conflict (aula_id) do update set video_provedor = excluded.video_provedor, video_embed_url = excluded.video_embed_url,
    texto = excluded.texto, arquivo_path = excluded.arquivo_path, arquivo_nome = excluded.arquivo_nome, aviso = excluded.aviso;
  return v_id;
end $$;

create or replace function public.admin_excluir_aula(p_id uuid)
returns void language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  perform public._exigir_admin();
  delete from public.aulas where id = p_id;
end $$;

-- Libera um produto para um e-mail já cadastrado (cortesia, aluno vindo da Eduzz, convidado de marca).
create or replace function public.admin_liberar_acesso(p_email text, p_produto uuid)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_user uuid;
begin
  perform public._exigir_admin();
  select id into v_user from public.profiles where lower(email) = lower(trim(p_email));
  if v_user is null then return jsonb_build_object('ok', false, 'erro', 'email_sem_cadastro'); end if;
  insert into public.acessos (user_id, produto_id, origem, status) values (v_user, p_produto, 'cortesia', 'ativo')
  on conflict (user_id, produto_id) do update set status = 'ativo', revogado_em = null, atualizado_em = now();
  return jsonb_build_object('ok', true);
end $$;

-- Muda o papel de alguém já cadastrado: aluno, admin, ou patrocinador (com a marca).
create or replace function public.admin_definir_papel(p_email text, p_papel text, p_patrocinador uuid default null)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_user uuid;
begin
  perform public._exigir_admin();
  if p_papel not in ('aluno', 'admin', 'patrocinador') then raise exception 'papel_invalido' using errcode = '22023'; end if;
  select id into v_user from public.profiles where lower(email) = lower(trim(p_email));
  if v_user is null then return jsonb_build_object('ok', false, 'erro', 'email_sem_cadastro'); end if;
  if v_user = auth.uid() and p_papel <> 'admin' then raise exception 'nao_pode_tirar_o_proprio_admin' using errcode = '22023'; end if;
  update public.profiles set papel = p_papel, patrocinador_id = case when p_papel = 'patrocinador' then p_patrocinador end where id = v_user;
  return jsonb_build_object('ok', true);
end $$;

revoke execute on function public.e_admin(), public._exigir_admin(), public.admin_resumo(), public.admin_alunos(text),
  public.admin_vendas(), public.admin_cadastros_relatorio(), public.admin_produtos(), public.admin_salvar_produto(jsonb),
  public.admin_salvar_modulo(jsonb), public.admin_excluir_modulo(uuid), public.admin_salvar_aula(jsonb),
  public.admin_excluir_aula(uuid), public.admin_liberar_acesso(text, uuid), public.admin_definir_papel(text, text, uuid)
  from public, anon;
grant execute on function public.e_admin(), public.admin_resumo(), public.admin_alunos(text),
  public.admin_vendas(), public.admin_cadastros_relatorio(), public.admin_produtos(), public.admin_salvar_produto(jsonb),
  public.admin_salvar_modulo(jsonb), public.admin_excluir_modulo(uuid), public.admin_salvar_aula(jsonb),
  public.admin_excluir_aula(uuid), public.admin_liberar_acesso(text, uuid), public.admin_definir_papel(text, text, uuid)
  to authenticated;

-- ---------------------------------------------------------------- Storage
-- Bucket privado "conteudo": o admin envia, troca, lista e apaga arquivos.
drop policy if exists "conteudo: admin gerencia" on storage.objects;
create policy "conteudo: admin gerencia" on storage.objects for all to authenticated
  using (bucket_id = 'conteudo' and public.e_admin())
  with check (bucket_id = 'conteudo' and public.e_admin());

-- Bucket público "capas": imagens de capa dos produtos (qualquer um vê; só o admin envia).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('capas', 'capas', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true;
drop policy if exists "capas: admin gerencia" on storage.objects;
create policy "capas: admin gerencia" on storage.objects for all to authenticated
  using (bucket_id = 'capas' and public.e_admin())
  with check (bucket_id = 'capas' and public.e_admin());

-- O dono da escola.
update public.profiles set papel = 'admin' where lower(email) = 'contato.construexpert@gmail.com';
