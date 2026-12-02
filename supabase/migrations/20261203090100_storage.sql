-- ConstruExpert · arquivos privados da escola (migration 3/3)
-- Bucket "conteudo" PRIVADO: e-books, planilhas e materiais das aulas.
-- O site nunca recebe o endereço permanente do arquivo: pede uma URL assinada que vale 60 segundos,
-- e o Storage só assina se a política abaixo deixar (aluno com acesso ativo ao produto da aula).

insert into storage.buckets (id, name, public)
values ('conteudo', 'conteudo', false)
on conflict (id) do update set public = false;

drop policy if exists "conteudo: leitura com acesso ativo" on storage.objects;
create policy "conteudo: leitura com acesso ativo"
  on storage.objects for select to authenticated
  using (bucket_id = 'conteudo' and public.pode_ler_arquivo(name));

-- Sem política de INSERT/UPDATE/DELETE para anon e authenticated: só o dono envia arquivos, pelo painel.
