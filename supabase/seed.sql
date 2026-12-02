-- ConstruExpert · dados de EXEMPLO para a escola
-- Rode depois das migrations (a CLI roda sozinha em "supabase db reset"; no painel: SQL Editor > Run).
-- Tudo que é inventado está com exemplo = true e aparece com o selo "Exemplo" no site:
-- troque pelo conteúdo real ou apague antes de divulgar. Os 6 e-books e o minicurso piloto são reais
-- (o minicurso ainda sem vídeo: aulas em texto com aviso).
-- Pode rodar de novo: usa ids fixos e "on conflict do update".

-- ---------- Profissões (abas do catálogo) ----------
insert into public.profissoes (id, nome, descricao, ordem) values
  ('pedreiro-pintor',      'Pedreiro e pintor',      'Quem executa: orçar, cobrar, conferir o serviço e conseguir clientes.', 1),
  ('eletricista-encanador','Eletricista e encanador','Quem instala: elétrica, hidráulica, material certo e segurança.', 2),
  ('mestre-obras',         'Mestre de obras',        'Quem toca a obra: equipe, prazo, segurança e qualidade.', 3),
  ('engenheiro-arquiteto', 'Engenheiro e arquiteto', 'Quem especifica: custo, índices, contrato e mercado.', 4),
  ('loja-industria',       'Loja e indústria',       'Quem vende: demanda, estoque e o profissional que indica a marca.', 5)
on conflict (id) do update set nome = excluded.nome, descricao = excluded.descricao, ordem = excluded.ordem;

-- ---------- Patrocinador fictício ----------
insert into public.patrocinadores (id, nome, slug, site, exemplo) values
  ('5e000000-0000-4000-8000-000000000001', 'Marca Exemplo Impermeabilizantes (EXEMPLO)', 'marca-exemplo', 'https://example.com', true)
on conflict (id) do update set nome = excluded.nome, exemplo = true;

-- ---------- Produtos ----------
insert into public.produtos (id, slug, tipo, titulo, subtitulo, descricao, capa_url, link_externo, gratuito, preco_centavos, parcelas_max,
                             patrocinador_id, emite_certificado, entidade_chanceladora, carga_horaria_horas, oferta, publicado, ordem, exemplo) values
-- Minicurso piloto (grátis, 6 aulas em texto até o vídeo ficar pronto)
('a0000000-0000-4000-8000-000000000001', 'como-orcar-e-cobrar', 'minicurso', 'Como orçar e cobrar o serviço',
 'Diária, empreitada e material: preço justo, explicado para o cliente e recebido sem discussão.',
 'Minicurso prático em 6 aulas curtas. Você sai com a conta da sua diária, a forma de cobrar certa para cada serviço e um modelo de orçamento por escrito.',
 '../escola/img/capas/como-orcar-e-cobrar-o-servico.jpg', null, true, 0, 1, null, true, null, 2.0,
 '{"prova":["6 aulas curtas","Certificado ConstruExpert","Acesso imediato"],
   "recebe":["A conta da diária mínima, com os custos que quase todo mundo esquece","Quando cobrar por diária, por empreitada ou por metro","Como colocar o material na conta sem levar prejuízo","Um modelo de orçamento por escrito para mandar pelo WhatsApp","Como combinar sinal, etapas e pagamento final","Certificado de conclusão com código de verificação"],
   "para_quem":["Pedreiros, pintores, azulejistas e prestadores de serviço","Quem fecha serviço com preço \"de cabeça\" e às vezes sai no prejuízo","Mestres de obras que orçam para a equipe"],
   "nao_e_para":["Quem procura orçamento de obra completa com BDI e cronograma físico-financeiro","Quem quer tabela pronta de preço por região"],
   "faq":[{"p":"É grátis mesmo?","r":"Sim. Você entra com o seu e-mail e o acesso é liberado na hora."},{"p":"Tem vídeo?","r":"O minicurso está sendo gravado. Enquanto isso, as aulas estão em texto e quem se inscreve agora recebe os vídeos sem custo."},{"p":"Tem certificado?","r":"Sim. Ao concluir as 6 aulas, o certificado sai com um código que qualquer pessoa pode conferir no site."}]}',
 true, 10, true),
-- Kit pago
('a0000000-0000-4000-8000-000000000002', 'kit-de-gestao', 'kit', 'Kit de gestão do serviço',
 'Planilha de orçamento, modelo de contrato e recibo prontos para usar no celular.',
 'Os modelos que faltam no dia a dia de quem presta serviço na obra: orçar, combinar por escrito e receber.',
 null, null, false, 4700, 3, null, false, null, null,
 '{"prova":["Pix ou até 3x no cartão","Acesso imediato","Modelos editáveis"],
   "recebe":["Planilha de orçamento com diária, material e prazo (abre no celular)","Modelo de contrato de prestação de serviço com cláusula de reajuste","Modelo de recibo e de termo de entrega do serviço","Checklist de visita técnica antes de orçar","Atualizações do kit sem custo"],
   "para_quem":["Prestadores de serviço que querem parecer (e ser) profissionais","Quem já perdeu dinheiro por combinar só de boca"],
   "nao_e_para":["Quem precisa de contrato de obra completa revisado por advogado","Quem não usa celular nem computador"],
   "faq":[{"p":"Como recebo?","r":"Depois do pagamento confirmado, os arquivos ficam liberados na sua área do aluno."},{"p":"Pix ou cartão?","r":"No Pix o acesso sai assim que o pagamento é confirmado. No cartão dá para parcelar em até 3x."},{"p":"E se eu não gostar?","r":"Você tem 7 dias para pedir o dinheiro de volta pelo WhatsApp."}]}',
 true, 20, true),
-- Trilha patrocinada de exemplo
('a0000000-0000-4000-8000-000000000003', 'trilha-impermeabilizacao-exemplo', 'trilha', 'Trilha Impermeabilização na prática (EXEMPLO)',
 'Do diagnóstico da infiltração à aplicação conferida, em 3 aulas.',
 'Trilha de exemplo para mostrar como funciona o patrocínio: conteúdo técnico independente, apresentado por uma marca parceira.',
 null, null, true, 0, 1, '5e000000-0000-4000-8000-000000000001', true, 'Exemplo: entidade parceira da Construsul', 1.5,
 '{"prova":["3 aulas","Certificado","Grátis, apresentado por uma marca parceira"],
   "recebe":["Como diagnosticar a origem da umidade antes de comprar produto","Preparo de base, cura e tempo entre demãos","Checklist de conferência antes de entregar o serviço"],
   "para_quem":["Pedreiros e pintores que fazem impermeabilização","Mestres de obras e engenheiros que conferem o serviço"],
   "nao_e_para":["Quem procura laudo técnico de patologia"],
   "faq":[{"p":"A marca vê os meus dados?","r":"Só se você marcar a opção de ser contatado por marcas parceiras no seu cadastro. Sem isso, a marca vê apenas números gerais, sem nomes."}]}',
 true, 30, true),
-- Relatório de Mercado (página própria)
('a0000000-0000-4000-8000-000000000004', 'relatorio-de-mercado', 'relatorio', 'Relatório de Mercado ConstruExpert',
 'Todo dia 15: custo, juros, crédito, atividade e Região Sul, com uma ação prática por perfil.',
 null, '../relatorio/img/capa-2026-11.jpg', '../relatorio/', true, 0, 1, null, false, null, null, '{}', true, 5, false)
on conflict (id) do update set
  slug = excluded.slug, tipo = excluded.tipo, titulo = excluded.titulo, subtitulo = excluded.subtitulo, descricao = excluded.descricao,
  capa_url = excluded.capa_url, link_externo = excluded.link_externo, gratuito = excluded.gratuito, preco_centavos = excluded.preco_centavos,
  parcelas_max = excluded.parcelas_max, patrocinador_id = excluded.patrocinador_id, emite_certificado = excluded.emite_certificado,
  entidade_chanceladora = excluded.entidade_chanceladora, carga_horaria_horas = excluded.carga_horaria_horas, oferta = excluded.oferta,
  publicado = excluded.publicado, ordem = excluded.ordem, exemplo = excluded.exemplo;

-- Os 6 e-books (reais). O PDF de cada um fica no bucket privado "conteudo", pasta ebooks/.
insert into public.produtos (id, slug, tipo, titulo, subtitulo, capa_url, gratuito, oferta, publicado, ordem) values
('b0000000-0000-4000-8000-000000000001', 'ebook-como-orcar-e-cobrar', 'ebook', 'Como orçar e cobrar o serviço',
 'Diária, empreitada e material: preço justo e pagamento combinado por escrito.', '../escola/img/capas/como-orcar-e-cobrar-o-servico.jpg', true,
 '{"recebe":["E-book em PDF, para ler no celular ou imprimir"]}', true, 41),
('b0000000-0000-4000-8000-000000000002', 'ebook-7-erros', 'ebook', '7 erros que fazem o profissional perder dinheiro',
 'Onde a diária escapa, quanto custa cada furo e o que fazer no lugar.', '../escola/img/capas/7-erros-que-fazem-o-profissional-perder-dinheiro.jpg', true,
 '{"recebe":["E-book em PDF, para ler no celular ou imprimir"]}', true, 42),
('b0000000-0000-4000-8000-000000000003', 'ebook-checklist-servico', 'ebook', 'Checklist antes de começar o serviço',
 'Frente, medida, material e base: meia hora aqui evita um dia perdido.', '../escola/img/capas/checklist-antes-de-comecar-o-servico.jpg', true,
 '{"recebe":["Checklist em PDF, para imprimir e levar para a obra"]}', true, 43),
('b0000000-0000-4000-8000-000000000004', 'ebook-seguranca', 'ebook', 'Checklist de segurança básica no canteiro',
 'Conferência de início de dia: se o item não passa, o serviço não começa.', '../escola/img/capas/checklist-de-seguranca-basica-no-canteiro.jpg', true,
 '{"recebe":["Checklist em PDF, para imprimir e levar para a obra"]}', true, 44),
('b0000000-0000-4000-8000-000000000005', 'ebook-ler-planta', 'ebook', 'Como ler planta e projeto no canteiro',
 'O que olhar, em que ordem e como conferir o papel com a obra.', '../escola/img/capas/como-ler-planta-e-projeto-no-canteiro.jpg', true,
 '{"recebe":["E-book em PDF, para ler no celular ou imprimir"]}', true, 45),
('b0000000-0000-4000-8000-000000000006', 'ebook-ser-encontrado', 'ebook', 'Como ser encontrado',
 'Portfólio, WhatsApp e indicação: serviço bem feito vira cliente novo.', '../escola/img/capas/como-ser-encontrado.jpg', true,
 '{"recebe":["E-book em PDF, para ler no celular ou imprimir"]}', true, 46)
on conflict (id) do update set slug = excluded.slug, titulo = excluded.titulo, subtitulo = excluded.subtitulo, capa_url = excluded.capa_url,
  oferta = excluded.oferta, publicado = excluded.publicado, ordem = excluded.ordem;

-- ---------- Profissões de cada produto ----------
delete from public.produto_profissoes where produto_id in (select id from public.produtos where id::text like 'a0000000-%' or id::text like 'b0000000-%');
insert into public.produto_profissoes (produto_id, profissao_id) values
  ('a0000000-0000-4000-8000-000000000001','pedreiro-pintor'), ('a0000000-0000-4000-8000-000000000001','mestre-obras'),
  ('a0000000-0000-4000-8000-000000000002','pedreiro-pintor'), ('a0000000-0000-4000-8000-000000000002','mestre-obras'),
  ('a0000000-0000-4000-8000-000000000003','pedreiro-pintor'), ('a0000000-0000-4000-8000-000000000003','mestre-obras'), ('a0000000-0000-4000-8000-000000000003','engenheiro-arquiteto'),
  ('a0000000-0000-4000-8000-000000000004','engenheiro-arquiteto'), ('a0000000-0000-4000-8000-000000000004','loja-industria'), ('a0000000-0000-4000-8000-000000000004','mestre-obras'),
  ('b0000000-0000-4000-8000-000000000001','pedreiro-pintor'), ('b0000000-0000-4000-8000-000000000001','mestre-obras'),
  ('b0000000-0000-4000-8000-000000000002','pedreiro-pintor'), ('b0000000-0000-4000-8000-000000000002','mestre-obras'),
  ('b0000000-0000-4000-8000-000000000003','pedreiro-pintor'), ('b0000000-0000-4000-8000-000000000003','mestre-obras'),
  ('b0000000-0000-4000-8000-000000000004','pedreiro-pintor'), ('b0000000-0000-4000-8000-000000000004','mestre-obras'), ('b0000000-0000-4000-8000-000000000004','engenheiro-arquiteto'),
  ('b0000000-0000-4000-8000-000000000005','pedreiro-pintor'), ('b0000000-0000-4000-8000-000000000005','mestre-obras'), ('b0000000-0000-4000-8000-000000000005','engenheiro-arquiteto'),
  ('b0000000-0000-4000-8000-000000000006','pedreiro-pintor'), ('b0000000-0000-4000-8000-000000000006','loja-industria'),
  ('a0000000-0000-4000-8000-000000000001','eletricista-encanador'), ('a0000000-0000-4000-8000-000000000002','eletricista-encanador'),
  ('b0000000-0000-4000-8000-000000000001','eletricista-encanador'), ('b0000000-0000-4000-8000-000000000003','eletricista-encanador'),
  ('b0000000-0000-4000-8000-000000000004','eletricista-encanador'), ('b0000000-0000-4000-8000-000000000006','eletricista-encanador')
on conflict do nothing;

-- ---------- Módulos e aulas ----------
insert into public.modulos (id, produto_id, titulo, ordem) values
  ('c0000000-0000-4000-8000-000000000011', 'a0000000-0000-4000-8000-000000000001', 'Preço', 1),
  ('c0000000-0000-4000-8000-000000000012', 'a0000000-0000-4000-8000-000000000001', 'Orçamento e pagamento', 2)
on conflict (id) do update set titulo = excluded.titulo, ordem = excluded.ordem;

insert into public.aulas (id, produto_id, modulo_id, titulo, ordem, tipo, duracao_min, previa) values
  -- minicurso
  ('d0000000-0000-4000-8000-000000000101','a0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000011','O problema do preço "de cabeça"',1,'texto',5,true),
  ('d0000000-0000-4000-8000-000000000102','a0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000011','Quanto a sua diária precisa valer',2,'texto',8,false),
  ('d0000000-0000-4000-8000-000000000103','a0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000011','Diária, empreitada ou preço por metro',3,'texto',7,false),
  ('d0000000-0000-4000-8000-000000000104','a0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000012','Material: quem compra e como entra na conta',4,'texto',6,false),
  ('d0000000-0000-4000-8000-000000000105','a0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000012','O orçamento por escrito',5,'texto',7,false),
  ('d0000000-0000-4000-8000-000000000106','a0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000012','Combinar o pagamento e receber sem discussão',6,'texto',6,false),
  -- kit (arquivos de exemplo: suba os reais no Storage com o mesmo caminho)
  ('d0000000-0000-4000-8000-000000000201','a0000000-0000-4000-8000-000000000002',null,'Planilha de orçamento',1,'arquivo',null,false),
  ('d0000000-0000-4000-8000-000000000202','a0000000-0000-4000-8000-000000000002',null,'Modelo de contrato de prestação de serviço',2,'arquivo',null,false),
  ('d0000000-0000-4000-8000-000000000203','a0000000-0000-4000-8000-000000000002',null,'Recibo e termo de entrega',3,'arquivo',null,false),
  -- trilha de exemplo
  ('d0000000-0000-4000-8000-000000000301','a0000000-0000-4000-8000-000000000003',null,'Antes do produto: de onde vem a umidade',1,'texto',8,false),
  ('d0000000-0000-4000-8000-000000000302','a0000000-0000-4000-8000-000000000003',null,'Base, cura e tempo entre demãos',2,'video',12,false),
  ('d0000000-0000-4000-8000-000000000303','a0000000-0000-4000-8000-000000000003',null,'Conferência antes de entregar',3,'texto',6,false),
  -- e-books: uma "aula" de arquivo cada
  ('d0000000-0000-4000-8000-000000000401','b0000000-0000-4000-8000-000000000001',null,'Baixar o e-book (PDF)',1,'arquivo',null,false),
  ('d0000000-0000-4000-8000-000000000402','b0000000-0000-4000-8000-000000000002',null,'Baixar o e-book (PDF)',1,'arquivo',null,false),
  ('d0000000-0000-4000-8000-000000000403','b0000000-0000-4000-8000-000000000003',null,'Baixar o checklist (PDF)',1,'arquivo',null,false),
  ('d0000000-0000-4000-8000-000000000404','b0000000-0000-4000-8000-000000000004',null,'Baixar o checklist (PDF)',1,'arquivo',null,false),
  ('d0000000-0000-4000-8000-000000000405','b0000000-0000-4000-8000-000000000005',null,'Baixar o e-book (PDF)',1,'arquivo',null,false),
  ('d0000000-0000-4000-8000-000000000406','b0000000-0000-4000-8000-000000000006',null,'Baixar o e-book (PDF)',1,'arquivo',null,false)
on conflict (id) do update set titulo = excluded.titulo, ordem = excluded.ordem, tipo = excluded.tipo, duracao_min = excluded.duracao_min,
  previa = excluded.previa, modulo_id = excluded.modulo_id;

insert into public.aulas_conteudo (aula_id, texto, aviso, video_provedor, video_embed_url, arquivo_path, arquivo_nome) values
('d0000000-0000-4000-8000-000000000101',
$t$Muito profissional fecha serviço com um número chutado, olhando a parede. Se o chute sai baixo, o prejuízo vem depois: material que faltou, dia a mais de obra, serviço extra de graça. Se sai alto sem explicação, o cliente chama outro.

## O que você vai fazer neste minicurso
- Descobrir quanto a sua diária precisa valer.
- Escolher entre diária, empreitada ou preço por metro.
- Definir quem compra o material e como isso entra na conta.
- Montar o orçamento e combinar o pagamento por escrito.

## Tarefa desta aula
Pegue os três últimos serviços que você fechou. Para cada um, anote: quanto cobrou, quantos dias levou de verdade e quanto gastou com transporte e material que não estava previsto. Você vai usar esses números na próxima aula.$t$,
'Vídeo em gravação. Enquanto isso, esta aula está em texto. Quem se inscreve agora recebe o vídeo sem custo.', null, null, null, null),
('d0000000-0000-4000-8000-000000000102',
$t$A diária não é só o que você quer ganhar. Ela tem que cobrir o que você quer ganhar no mês mais o que você gasta para trabalhar, dividido pelos dias em que você realmente consegue cobrar.

## A conta
Diária mínima = (quanto quero ganhar no mês + custos do mês) ÷ dias realmente trabalhados e cobrados.

## Custos que muita gente esquece
- Transporte e combustível.
- Desgaste e troca de ferramenta, EPI.
- Celular e internet.
- Dias parados por chuva, falta de serviço ou doença.
- O tempo gasto fazendo orçamento que não fecha.

## Exemplo ilustrativo (troque pelos seus números)
Quero ganhar R$ 6.000 no mês e gasto R$ 1.200 para trabalhar: preciso de R$ 7.200. Se consigo cobrar 20 dias, e não os 26 do calendário, a diária mínima é R$ 360. Quem divide por 26 chega a R$ 277 e trabalha o mês inteiro para fechar no vermelho.$t$,
'Vídeo em gravação. Enquanto isso, esta aula está em texto.', null, null, null, null),
('d0000000-0000-4000-8000-000000000103',
$t$Cada forma de cobrar transfere o risco para um lado.

## Diária
Bom para serviço com muita incerteza (reforma, reparo, conserto). O risco do imprevisto fica com o cliente. Combine o que conta como dia trabalhado.

## Empreitada (preço fechado)
Bom quando o escopo está claro e medido. O risco fica com você: se atrasar, você perde. Só feche empreitada depois de medir e conferir a base.

## Preço por metro
Bom para serviço repetitivo (reboco, pintura, piso). Combine como mede: vão de porta e janela desconta ou não? Arremate entra?

## Regra prática
Quanto menos você sabe do serviço, mais perto da diária você deve cobrar.$t$,
'Vídeo em gravação. Enquanto isso, esta aula está em texto.', null, null, null, null),
('d0000000-0000-4000-8000-000000000104',
$t$Material é onde mais se perde dinheiro sem perceber.

## Quem compra?
- O cliente compra: você passa a lista com quantidade e especificação. Deixe por escrito que atraso de material é dia parado.
- Você compra: o preço do material entra com margem para perda, frete e o seu tempo de compra.

## A lista que evita briga
Para cada item: quantidade, marca ou especificação mínima e data em que precisa estar na obra. Mande pelo WhatsApp e peça um "ok".$t$,
'Vídeo em gravação. Enquanto isso, esta aula está em texto.', null, null, null, null),
('d0000000-0000-4000-8000-000000000105',
$t$Orçamento por escrito não é burocracia: é o que protege você quando o cliente "achava que estava incluso".

## O que não pode faltar
- O que está incluso e o que não está.
- Prazo e o que pode mudar o prazo (chuva, material, alteração do cliente).
- Preço e forma de cobrar (diária, empreitada ou metro).
- Validade do orçamento.

## Dica
Mande em PDF ou foto legível pelo WhatsApp e guarde a conversa. Um orçamento claro também passa mais confiança e fecha mais serviço.$t$,
'Vídeo em gravação. Enquanto isso, esta aula está em texto.', null, null, null, null),
('d0000000-0000-4000-8000-000000000106',
$t$Combine o pagamento antes de começar, nunca no fim.

## Um modelo que funciona
- Sinal na contratação (cobre o material ou a mobilização).
- Parcelas por etapa concluída e conferida.
- Saldo na entrega, com a conferência feita junto com o cliente.

## Serviço extra
Qualquer coisa fora do combinado vira um orçamento novo, por escrito, antes de fazer. É assim que o serviço extra deixa de ser de graça.

Parabéns: concluindo esta aula, o seu certificado é emitido na hora.$t$,
'Vídeo em gravação. Enquanto isso, esta aula está em texto.', null, null, null, null),
-- kit (EXEMPLO: troque pelos arquivos reais)
('d0000000-0000-4000-8000-000000000201', 'Planilha para abrir no celular ou no computador.', 'EXEMPLO: arquivo de demonstração.', null, null, 'kits/kit-de-gestao/planilha-de-orcamento.xlsx', 'planilha-de-orcamento.xlsx'),
('d0000000-0000-4000-8000-000000000202', 'Modelo editável. Revise com o seu cliente antes de assinar.', 'EXEMPLO: arquivo de demonstração.', null, null, 'kits/kit-de-gestao/modelo-de-contrato.docx', 'modelo-de-contrato.docx'),
('d0000000-0000-4000-8000-000000000203', 'Recibo e termo de entrega para imprimir.', 'EXEMPLO: arquivo de demonstração.', null, null, 'kits/kit-de-gestao/recibo-e-termo-de-entrega.pdf', 'recibo-e-termo-de-entrega.pdf'),
-- trilha (EXEMPLO)
('d0000000-0000-4000-8000-000000000301', $t$Conteúdo de exemplo. Antes de escolher o produto, descubra de onde vem a água: infiltração por cima, umidade que sobe do solo ou condensação pedem soluções diferentes.

## Três perguntas
- A mancha piora depois da chuva?
- Fica na parte de baixo da parede, perto do piso?
- Aparece em parede fria, em banheiro ou cozinha?$t$, 'EXEMPLO: trilha de demonstração do formato patrocinado.', null, null, null, null),
('d0000000-0000-4000-8000-000000000302', 'Conteúdo de exemplo para aula em vídeo.', 'EXEMPLO: o vídeo desta aula ainda não foi enviado ao provedor.', 'panda', null, null, null),
('d0000000-0000-4000-8000-000000000303', $t$Conteúdo de exemplo. Antes de entregar, confira com o cliente: cobrimento de cantos e ralos, número de demãos e tempo de cura, teste de estanqueidade quando couber.$t$, 'EXEMPLO: trilha de demonstração do formato patrocinado.', null, null, null, null),
-- e-books
('d0000000-0000-4000-8000-000000000401', null, null, null, null, 'ebooks/como-orcar-e-cobrar-o-servico.pdf', 'Como orçar e cobrar o serviço - ConstruExpert.pdf'),
('d0000000-0000-4000-8000-000000000402', null, null, null, null, 'ebooks/7-erros-que-fazem-o-profissional-perder-dinheiro.pdf', '7 erros que fazem o profissional perder dinheiro - ConstruExpert.pdf'),
('d0000000-0000-4000-8000-000000000403', null, null, null, null, 'ebooks/checklist-antes-de-comecar-o-servico.pdf', 'Checklist antes de começar o serviço - ConstruExpert.pdf'),
('d0000000-0000-4000-8000-000000000404', null, null, null, null, 'ebooks/checklist-de-seguranca-basica-no-canteiro.pdf', 'Checklist de segurança básica no canteiro - ConstruExpert.pdf'),
('d0000000-0000-4000-8000-000000000405', null, null, null, null, 'ebooks/como-ler-planta-e-projeto-no-canteiro.pdf', 'Como ler planta e projeto no canteiro - ConstruExpert.pdf'),
('d0000000-0000-4000-8000-000000000406', null, null, null, null, 'ebooks/como-ser-encontrado.pdf', 'Como ser encontrado - ConstruExpert.pdf')
on conflict (aula_id) do update set texto = excluded.texto, aviso = excluded.aviso, video_provedor = excluded.video_provedor,
  video_embed_url = excluded.video_embed_url, arquivo_path = excluded.arquivo_path, arquivo_nome = excluded.arquivo_nome;
