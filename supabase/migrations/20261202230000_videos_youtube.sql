-- Vídeos das aulas pelo YouTube (decisão do fundador, 02/12/2026), além de Panda e Bunny.
-- O fundador cola qualquer link do YouTube (watch, youtu.be, shorts, live, embed); o banco guarda
-- sempre o endereço de incorporação sem cookies: https://www.youtube-nocookie.com/embed/ID?rel=0
-- Recomendação: subir os vídeos como "Não listado" no YouTube.

alter table public.aulas_conteudo drop constraint if exists aulas_conteudo_video_provedor_check;
alter table public.aulas_conteudo add constraint aulas_conteudo_video_provedor_check
  check (video_provedor in ('panda', 'bunny', 'youtube'));

create or replace function public._youtube_embed(p_url text)
returns text language sql immutable set search_path = public, pg_temp as $$
  select case when id is null then null else 'https://www.youtube-nocookie.com/embed/' || id || '?rel=0' end
  from (select coalesce(
    substring(p_url from '^https?://(?:www\.|m\.)?youtube\.com/watch\?(?:.*&)?v=([A-Za-z0-9_-]{11})'),
    substring(p_url from '^https?://youtu\.be/([A-Za-z0-9_-]{11})'),
    substring(p_url from '^https?://(?:www\.|m\.)?youtube\.com/(?:shorts|live|embed)/([A-Za-z0-9_-]{11})'),
    substring(p_url from '^https?://(?:www\.)?youtube-nocookie\.com/embed/([A-Za-z0-9_-]{11})')
  ) as id) x;
$$;

create or replace function public.admin_salvar_aula(p jsonb)
returns uuid language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; c jsonb := coalesce(p->'conteudo', '{}'::jsonb);
        v_url text := nullif(trim(coalesce(c->>'video_embed_url', '')), ''); v_prov text;
begin
  perform public._exigir_admin();
  if coalesce(trim(p->>'titulo'), '') = '' then raise exception 'titulo_obrigatorio' using errcode = '22023'; end if;
  if v_url is not null then
    if public._youtube_embed(v_url) is not null then
      v_url := public._youtube_embed(v_url); v_prov := 'youtube';
    else
      v_prov := case when v_url ~* '^https://([a-z0-9-]+\.)*pandavideo\.com\.br/' then 'panda'
                     when v_url ~* '^https://(iframe|player)\.mediadelivery\.net/' then 'bunny' end;
    end if;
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

revoke execute on function public._youtube_embed(text) from public, anon, authenticated;
