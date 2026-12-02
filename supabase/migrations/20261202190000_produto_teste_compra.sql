-- Produto de teste para validar a compra (Pix e cartão) de ponta a ponta.
-- Fica fora da vitrine: o catálogo ignora produtos com slug começando por "teste-".
-- Acesso só pelo link direto: curso/?p=teste-compra
-- Para remover depois dos testes: update public.produtos set publicado = false where slug = 'teste-compra';

create or replace function public.catalogo()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'profissoes', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'descricao', descricao) order by ordem, nome) from public.profissoes), '[]'::jsonb),
    'produtos', coalesce((select jsonb_agg(public._produto_card(p) order by p.ordem, p.titulo)
                          from public.produtos p where p.publicado and p.slug not like 'teste-%'), '[]'::jsonb)
  );
$$;

insert into public.produtos (id, slug, tipo, titulo, subtitulo, descricao, gratuito, preco_centavos, parcelas_max, publicado, ordem)
values ('a0000000-0000-4000-8000-0000000000f1', 'teste-compra', 'curso', 'Compra de teste',
        'Produto interno para testar o pagamento.', 'Uso interno da equipe ConstruExpert. Não é um curso.',
        false, 500, 1, true, 999)
on conflict (id) do nothing;

insert into public.aulas (id, produto_id, titulo, ordem, tipo, duracao_min)
values ('d0000000-0000-4000-8000-0000000000f1', 'a0000000-0000-4000-8000-0000000000f1', 'Compra confirmada', 1, 'texto', 1)
on conflict (id) do nothing;

insert into public.aulas_conteudo (aula_id, texto)
values ('d0000000-0000-4000-8000-0000000000f1', 'Se você está lendo isto, o pagamento foi confirmado e o acesso foi liberado automaticamente.')
on conflict (aula_id) do nothing;
