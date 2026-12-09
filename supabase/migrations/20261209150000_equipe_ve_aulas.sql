-- Equipe (admin e gerente) abre qualquer aula e baixa o material, publicada ou não,
-- para conferir o que o aluno recebe. tem_acesso() NÃO muda: o checkout continua
-- tratando a equipe como compradora normal (permite a compra de teste).

create or replace function public.pode_ler_arquivo(p_path text)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public', 'pg_temp'
as $function$
  select exists (
    select 1
    from public.aulas_conteudo c
    join public.aulas a on a.id = c.aula_id
    join public.produtos p on p.id = a.produto_id
    where (c.arquivo_path = p_path
           or exists (select 1 from jsonb_array_elements(c.audios) x where x->>'path' = p_path))
      and (public.e_equipe()
           or (a.publicado and p.publicado and (a.previa or public.tem_acesso(a.produto_id))))
  );
$function$;

create or replace function public.aula_detalhe(p_aula uuid, p_aparelho text default null::text, p_aparelho_desc text default null::text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_uid uuid := auth.uid();
  v_equipe boolean := public.e_equipe();
  a public.aulas;
  p public.produtos;
  c public.aulas_conteudo;
  v_liberada boolean;
  v_url text; v_prot jsonb := null; v_email text;
begin
  select * into a from public.aulas where id = p_aula and (publicado or v_equipe);
  if not found then return jsonb_build_object('erro', 'nao_encontrada'); end if;
  select * into p from public.produtos where id = a.produto_id and (publicado or v_equipe);
  if not found then return jsonb_build_object('erro', 'nao_encontrada'); end if;
  v_liberada := a.previa or (v_uid is not null and (v_equipe or public.tem_acesso(p.id)));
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
                       from public.aulas x where x.produto_id = p.id and (x.publicado or v_equipe)), '[]'::jsonb),
    'certificado', (select c2.codigo from public.certificados c2 where c2.user_id = v_uid and c2.produto_id = p.id)
  );
end $function$;
