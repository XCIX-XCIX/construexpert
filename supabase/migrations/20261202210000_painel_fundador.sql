-- Painel do fundador: visões prontas para consultar no Supabase (Table Editor → schema "painel").
-- O schema "painel" NÃO é exposto pela API do site: só quem entra no painel do Supabase vê.

create schema if not exists painel;
revoke all on schema painel from public, anon, authenticated;

-- Um aluno por linha: contato, perfil, consentimentos, o que tem acesso e o que concluiu.
create or replace view painel.alunos as
select
  p.created_at                                   as cadastrado_em,
  p.nome,
  p.email,
  p.whatsapp,
  p.perfil,
  p.uf,
  p.consent_ce                                   as aceita_conteudo_ce,
  p.consent_parceiros                            as aceita_marcas,
  p.papel,
  coalesce((select string_agg(pr.titulo, '; ' order by ac.created_at)
            from public.acessos ac join public.produtos pr on pr.id = ac.produto_id
            where ac.user_id = p.id and ac.status = 'ativo'), '')      as produtos_com_acesso,
  (select count(*) from public.progresso pg where pg.user_id = p.id)    as aulas_concluidas,
  coalesce((select string_agg(c.produto_titulo || ' (' || c.codigo || ')', '; ' order by c.emitido_em)
            from public.certificados c where c.user_id = p.id), '')     as certificados,
  p.utm_source, p.utm_medium, p.utm_campaign,
  p.id                                           as user_id
from public.profiles p
order by p.created_at desc;

-- Vendas: um pedido por linha, com aluno, produto, valor e situação.
create or replace view painel.vendas as
select
  pe.created_at                                  as pedido_em,
  pr.titulo                                      as produto,
  round(pe.valor_centavos / 100.0, 2)            as valor_reais,
  pe.forma,
  pe.parcelas,
  pe.status,
  pe.nota_fiscal_status,
  p.nome                                         as aluno,
  p.email,
  pe.cobranca_ref                                as cobranca_asaas,
  pe.id                                          as pedido_id
from public.pedidos pe
join public.produtos pr on pr.id = pe.produto_id
left join public.profiles p on p.id = pe.user_id
order by pe.created_at desc;

-- Cadastros da página do Relatório de Mercado.
create or replace view painel.cadastros_relatorio as
select created_at as cadastrado_em, nome, email, whatsapp, perfil, uf, edicao, consentimento,
       origem, utm_source, utm_medium, utm_campaign
from public.leads
order by created_at desc;

revoke all on all tables in schema painel from public, anon, authenticated;
