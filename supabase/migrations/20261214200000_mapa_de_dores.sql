-- Mapa de Dores na Área do fundador e dos gerentes (aba "Mapa de Dores" em /admin/).
-- Toda segunda, 7h11, a tarefa Mapa de Dores grava aqui o resumo da semana (o relatório completo fica no Notion).
-- Só a equipe (papéis admin e gerente) lê, pela função equipe_mapa_dores(). A tabela não tem política de RLS:
-- ninguém de fora lê nem grava; a tarefa grava com o conector do Supabase (papel de serviço).

create table if not exists public.mapa_dores (
  semana       date primary key,            -- segunda-feira da execução
  notion_url   text,                         -- link do relatório "Mapa de Dores | semana de dd/mm/aaaa"
  resumo       text,                         -- uma linha: quantas dores novas, quantas voltaram
  dados        jsonb not null default '{}'::jsonb,
  criado_em    timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
-- dados = {
--   "dores_novas": [{"pontuacao":17,"titulo":"...","escritor":"02 O Economista","tipo":"Entenda","produto":"...","evidencia":"...","urgente":true,"notion_url":"..."}],
--   "voltaram":    [{"titulo":"...","de":17,"para":18,"texto":"...","notion_url":"..."}],
--   "tendencia":   "...",
--   "janela":      {"de":"2026-12-28","ate":"2027-02-22","observacao":"...","pautas":[{"data":"2026-12-29","numero":8,"tipo":"Negócio","pontuacao":17,"nota":"..."}]},
--   "trocas":      [{"texto":"...","urgente":true}],
--   "redes":       [{"pergunta":"...","resposta":"...","links":[{"rotulo":"CBIC","url":"https://..."}]}],
--   "banco":       {"Conta de obra":4,"Entenda":3,"Como fazer":3,"Negócio":4}
-- }

alter table public.mapa_dores enable row level security;
revoke all on public.mapa_dores from anon, authenticated;

create or replace function public.equipe_mapa_dores(p_limite int default 12)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform public._exigir_equipe();
  return coalesce((
    select jsonb_agg(jsonb_build_object('semana', m.semana, 'notion_url', m.notion_url, 'resumo', m.resumo, 'dados', m.dados) order by m.semana desc)
    from (select * from public.mapa_dores order by semana desc limit greatest(1, least(coalesce(p_limite, 12), 52))) m
  ), '[]'::jsonb);
end $$;

revoke execute on function public.equipe_mapa_dores(int) from public, anon;
grant execute on function public.equipe_mapa_dores(int) to authenticated;
