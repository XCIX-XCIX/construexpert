-- Teste dos diferenciais. Roda a migração e os testes numa transação e termina com um erro proposital
-- que devolve o resultado em JSON: NADA fica gravado no banco.
do $teste$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid();
  prod uuid; ebook uuid; a1 uuid := 'd0000000-0000-4000-8000-000000000101'; a2 uuid := 'd0000000-0000-4000-8000-000000000102';
  q1 uuid; q2 uuid; q3 uuid; cod_a text; r jsonb; res jsonb := '{}'::jsonb; v_ok boolean;
  procedure_claims text;
begin
  select id into prod from produtos where slug = 'como-orcar-e-cobrar';
  select id into ebook from produtos where slug = 'ebook-seguranca';

  -- usuários: A (indicador), B (indicado por A), C (sem convite)
  insert into auth.users (id, email, raw_user_meta_data, aud, role, created_at) values (ua, 'teste-a@exemplo.invalid', '{"nome":"Ana Teste Silva","perfil":"pedreiro-pintor","uf":"RS"}', 'authenticated', 'authenticated', now());
  select codigo_indicacao into cod_a from profiles where id = ua;
  res := res || jsonb_build_object('codigo_a', cod_a);
  insert into auth.users (id, email, raw_user_meta_data, aud, role, created_at) values (ub, 'teste-b@exemplo.invalid', jsonb_build_object('nome','Bruno Teste','perfil','pedreiro-pintor','uf','RS','ref', lower(cod_a)), 'authenticated', 'authenticated', now());
  insert into auth.users (id, email, raw_user_meta_data, aud, role, created_at) values (uc, 'teste-c@exemplo.invalid', '{"ref":"XXXXXX"}', 'authenticated', 'authenticated', now());
  res := res || jsonb_build_object('b_indicado_por_a', (select indicado_por = ua from profiles where id = ub),
                                   'indicacao_registrada', exists (select 1 from indicacoes where indicado = ub and indicador = ua),
                                   'c_sem_indicacao', not exists (select 1 from indicacoes where indicado = uc),
                                   'codigos_unicos', (select count(distinct codigo_indicacao) = count(*) from profiles));

  -- prêmio de teste: meta 1, prêmio = e-book de segurança
  update escola_config set valor = jsonb_build_object('ativo', true, 'meta', 1, 'aulas_para_valer', 1, 'premio_produto_id', ebook, 'premio_texto', 'teste') where chave = 'indicacao';

  -- quiz da aula 1 (3 perguntas)
  insert into quiz_perguntas (aula_id, ordem, enunciado, opcoes, correta, explicacao) values (a1, 1, 'Pergunta um do teste?', '["a","b","c"]', 1, 'porque b') returning id into q1;
  insert into quiz_perguntas (aula_id, ordem, enunciado, opcoes, correta) values (a1, 2, 'Pergunta dois do teste?', '["a","b"]', 0) returning id into q2;
  insert into quiz_perguntas (aula_id, ordem, enunciado, opcoes, correta) values (a1, 3, 'Pergunta três do teste?', '["a","b","c","d"]', 3) returning id into q3;

  -- B entra
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', ub::text, true);
  r := public.quiz_da_aula(a1);
  res := res || jsonb_build_object('quiz_sem_acesso', r->>'erro');
  perform public.inscrever_gratis(prod);
  r := public.quiz_da_aula(a1);
  res := res || jsonb_build_object('quiz_perguntas', jsonb_array_length(r->'perguntas'), 'quiz_esconde_correta', not (r->'perguntas'->0 ? 'correta'));
  r := public.responder_quiz(a1, jsonb_build_array(jsonb_build_object('pergunta', q1::text, 'escolha', 1), jsonb_build_object('pergunta', q2::text, 'escolha', 0), jsonb_build_object('pergunta', q3::text, 'escolha', 0)));
  res := res || jsonb_build_object('tentativa1', jsonb_build_object('acertos', r->'acertos', 'pontos', r->'pontos', 'primeira', r->'primeira', 'explicacao_q1', r->'correcao'->0->>'explicacao'));
  r := public.responder_quiz(a1, jsonb_build_array(jsonb_build_object('pergunta', q1::text, 'escolha', 1), jsonb_build_object('pergunta', q2::text, 'escolha', 0), jsonb_build_object('pergunta', q3::text, 'escolha', 3)));
  res := res || jsonb_build_object('tentativa2', jsonb_build_object('acertos', r->'acertos', 'pontos', r->'pontos', 'primeira', r->'primeira', 'meus_pontos', r->'meus_pontos'));
  r := public.concluir_aula(a1);
  res := res || jsonb_build_object('a_ganhou_premio', exists (select 1 from acessos where user_id = ua and produto_id = ebook and origem = 'cortesia'),
                                   'indicacao_valendo', (select qualificada_em is not null from indicacoes where indicado = ub));
  r := public.ranking('geral', 'mes');
  res := res || jsonb_build_object('ranking_b', r->'eu', 'ranking_nome_b', (select x->>'nome' from jsonb_array_elements(r->'lista') x where (x->>'eu')::boolean));
  r := public.ranking('uf', 'sempre');
  res := res || jsonb_build_object('ranking_uf_participantes', r->'eu'->'participantes');
  perform public.definir_ranking_publico(false);
  r := public.ranking('geral', 'mes');
  res := res || jsonb_build_object('privado_ainda_se_ve', exists (select 1 from jsonb_array_elements(r->'lista') x where (x->>'eu')::boolean));

  -- aparelhos com vídeo Bunny na aula 2
  update aulas_conteudo set video_provedor = 'bunny', video_embed_url = 'https://iframe.mediadelivery.net/embed/12345/32d140e2-e4f4-4eec-9d53-20371e9be607' where aula_id = a2;
  r := public.aula_detalhe(a2);
  res := res || jsonb_build_object('sem_aparelho', r->'aula'->'protecao'->>'erro', 'sem_aparelho_url', r->'aula'->>'video_embed_url');
  r := public.aula_detalhe(a2, 'aparelho-um-123', 'Chrome no Android');
  res := res || jsonb_build_object('aparelho1_url', r->'aula'->>'video_embed_url', 'marca', r->'aula'->'protecao'->>'marca');
  r := public.aula_detalhe(a2, 'aparelho-dois-456', 'Safari no iPhone');
  r := public.aula_detalhe(a2, 'aparelho-tres-789', 'Notebook');
  res := res || jsonb_build_object('aparelho3', r->'aula'->'protecao'->>'erro', 'aparelho3_url', r->'aula'->>'video_embed_url');
  r := public.aula_detalhe(a2, 'aparelho-um-123', null);
  res := res || jsonb_build_object('aparelho1_de_novo_ok', r->'aula'->>'video_embed_url' is not null);
  -- assinatura com chave de teste (exemplo da documentação do Bunny)
  perform vault.create_secret('4742a81b-bf15-42fe-8b1c-8fcb9024c550', 'bunny_token_key');
  res := res || jsonb_build_object('assinada', public._bunny_assinar('https://iframe.mediadelivery.net/embed/12345/32d140e2-e4f4-4eec-9d53-20371e9be607', 300),
     'token_exemplo', encode(extensions.digest('4742a81b-bf15-42fe-8b1c-8fcb9024c550' || '32d140e2-e4f4-4eec-9d53-20371e9be607' || '1623440202', 'sha256'), 'hex'));
  r := public.aula_detalhe(a2, 'aparelho-um-123', null);
  res := res || jsonb_build_object('url_assinada_na_aula', r->'aula'->>'video_embed_url' ~ 'token=[0-9a-f]{64}&expires=[0-9]+$');

  -- áudios e arquivo privado
  update aulas_conteudo set audios = '[{"voz":"a","nome":"Ana","path":"audios/teste/a.mp3"}]' where aula_id = a1;
  res := res || jsonb_build_object('pode_ler_audio', public.pode_ler_arquivo('audios/teste/a.mp3'), 'nao_le_outro', not public.pode_ler_arquivo('audios/outro/a.mp3'),
                                   'audios_na_aula', jsonb_array_length(public.aula_detalhe(a1)->'aula'->'audios'));

  -- diagnóstico
  r := public.recomendar_trilhas('pedreiro-pintor', 'seguranca');
  res := res || jsonb_build_object('recomendacao_seguranca', (select jsonb_agg(x->>'slug') from jsonb_array_elements(r) x));
  r := public.recomendar_trilhas('mestre-obras', 'cobrar-melhor');
  res := res || jsonb_build_object('recomendacao_cobrar', (select jsonb_agg(jsonb_build_array(x->>'slug', x->>'motivo')) from jsonb_array_elements(r) x));
  r := public.salvar_diagnostico('{"perfil":"pedreiro-pintor","objetivo":"mais-clientes","uf":"rs","experiencia":"10+"}');
  res := res || jsonb_build_object('diagnostico_salvo', jsonb_array_length(r->'recomendados'), 'meu_diag', public.meu_diagnostico()->'recomendados');

  -- A vê as indicações; perfil traz código
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', ua::text, true);
  r := public.minhas_indicacoes();
  res := res || jsonb_build_object('indicacoes_a', r, 'perfil_a_codigo', public.meu_perfil()->>'codigo_indicacao' = cod_a);
  begin perform public.admin_resumo(); res := res || '{"aluno_bloqueado_no_admin": false}'; exception when others then res := res || '{"aluno_bloqueado_no_admin": true}'; end;

  -- A vira admin e usa as funções novas
  update profiles set papel = 'admin' where id = ua;
  r := public.admin_quiz(a1);
  res := res || jsonb_build_object('admin_quiz', jsonb_array_length(r), 'admin_quiz_respostas_q1', r->0->'respostas');
  q1 := public.admin_salvar_pergunta(jsonb_build_object('aula_id', a2, 'enunciado', 'Nova pergunta do admin?', 'opcoes', jsonb_build_array('sim', ' ', 'não'), 'correta', 1));
  res := res || jsonb_build_object('admin_pergunta_opcoes', (select opcoes from quiz_perguntas where id = q1));
  r := public.admin_liberar_aparelhos('teste-b@exemplo.invalid');
  res := res || jsonb_build_object('liberou_aparelhos', r->'removidos');
  r := public.admin_salvar_config('indicacao', jsonb_build_object('meta', 5, 'premio_produto_id', '', 'premio_texto', 'x'));
  res := res || jsonb_build_object('config_indicacao', r, 'admin_config_bunny', public.admin_config()->'bunny_assinatura');
  begin perform public.admin_salvar_audios(a1, '[{"voz":"a","nome":"Ana","path":"../etc/passwd"}]'); res := res || '{"audio_caminho_ruim_bloqueado": false}';
  exception when others then res := res || '{"audio_caminho_ruim_bloqueado": true}'; end;
  r := public.admin_resumo();
  res := res || jsonb_build_object('resumo', jsonb_build_object('quiz', r->'quiz_respondidos', 'acerto', r->'quiz_acerto_pct', 'diag', r->'diagnosticos', 'ind', r->'indicacoes', 'ind_ok', r->'indicacoes_valendo'));
  res := res || jsonb_build_object('admin_produtos_objetivos', (select x->'objetivos' from jsonb_array_elements(public.admin_produtos()->'produtos') x where x->>'slug' = 'como-orcar-e-cobrar'));

  -- permissões
  res := res || jsonb_build_object(
    'anon_nao_responde_quiz', not has_function_privilege('anon', 'public.responder_quiz(uuid, jsonb)', 'execute'),
    'anon_recomenda', has_function_privilege('anon', 'public.recomendar_trilhas(text, text)', 'execute'),
    'anon_aula', has_function_privilege('anon', 'public.aula_detalhe(uuid, text, text)', 'execute'),
    'anon_nao_assina', not has_function_privilege('anon', 'public._bunny_assinar(text, integer)', 'execute'),
    'auth_nao_assina', not has_function_privilege('authenticated', 'public._bunny_assinar(text, integer)', 'execute'),
    'auth_nao_le_tabela_quiz', not has_table_privilege('authenticated', 'public.quiz_perguntas', 'select'),
    'anon_nao_le_aparelhos', not has_table_privilege('anon', 'public.aparelhos', 'select'));

  raise exception 'RESULTADO_TESTE %', res::text;
end $teste$;
