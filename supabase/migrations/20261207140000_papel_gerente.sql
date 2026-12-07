-- O papel "marketing" passa a se chamar "gerente" (mesmas permissões; ver 20261207130000_papel_marketing.sql).
alter table public.profiles drop constraint if exists profiles_papel_check;
update public.profiles set papel = 'gerente' where papel = 'marketing';
alter table public.profiles add constraint profiles_papel_check check (papel = any (array['aluno', 'patrocinador', 'gerente', 'admin']));

do $$
declare f record;
begin
  for f in
    select p.oid from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('e_equipe', 'meu_papel_equipe', 'admin_definir_papel', 'admin_equipe')
  loop
    execute replace(pg_get_functiondef(f.oid), '''marketing''', '''gerente''');
  end loop;
end $$;
