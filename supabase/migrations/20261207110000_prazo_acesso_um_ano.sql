-- Decisão do fundador em 07/12/2026: acesso pago padrão de 1 ano (365 dias) em vez de 180.
alter table public.produtos alter column prazo_acesso_dias set default 365;
update public.produtos set prazo_acesso_dias = 365 where prazo_acesso_dias = 180;
comment on column public.produtos.prazo_acesso_dias is 'Dias de acesso a partir da compra (padrão 365, 1 ano). Vazio = vitalício, enquanto a escola operar.';
update public.acessos ac set expira_em = ac.created_at + interval '365 days'
  where ac.origem = 'compra' and ac.expira_em is not null
    and abs(extract(epoch from (ac.expira_em - ac.created_at)) / 86400 - 180) < 2;
