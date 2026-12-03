# Diferenciais da escola (branch `diferenciais`, 03/12/2026)

Inspirados no vídeo "Criei Minha Própria Plataforma de Cursos com IA" (Nicolas Nunes) e no modelo da Academia Rafael Toro.
Tudo pronto e testado, **ainda não publicado**.

## O que entra

| Recurso | Onde | Liga quando |
| --- | --- | --- |
| Vídeo protegido: link do Bunny que expira em 5 min, e-mail do aluno por cima do vídeo, limite de aparelhos por conta | Aula; Área do fundador > Proteção e indicação | Aula com vídeo do Bunny Stream + chave `bunny_token_key` no Vault |
| Áudio de cada aula em 3 vozes (Ana, Bruno, Carla), velocidade 1x a 1,75x | Aula; Área do fundador > aula > Áudio da aula | Chave `TTS_API_KEY` na função `gerar-audio` (ou MP3 enviado à mão) |
| Teste (quiz) por aula com pontos | Aula; Área do fundador > aula > Teste da aula | Já tem 18 perguntas no minicurso Como orçar e cobrar |
| Ranking geral, por profissão e por estado, mês ou desde sempre | /ranking/ | Na publicação |
| Diagnóstico de entrada (5 perguntas, recomenda 3 cursos) | /diagnostico/ e faixa no catálogo | Na publicação; plano escrito por IA opcional |
| Indique e ganhe (link por aluno, vale quando o colega conclui 1 aula, prêmio liberado sozinho) | Minha área; Área do fundador > Proteção e indicação | Na publicação; escolher o prêmio |
| Certificado com QR code de verificação | /certificado/ | Na publicação |
| Correções do site no ar | Aula no computador (conteúdo estava na coluna estreita); caixas de marcar da Área do fundador sem a marca | Na publicação |

Pontos do ranking: 10 por acerto na primeira tentativa de cada teste + 5 por aula concluída.
No ranking aparecem só o primeiro nome e a inicial; o aluno pode sair do ranking.

## Como publicar (nesta ordem)

1. Banco: aplicar `supabase/migrations/20261203100000_diferenciais.sql` (já testada no banco real dentro de transação desfeita).
   Parte dela já está no banco (tabelas de config, aparelhos, quiz e funções do quiz e do ranking) e não muda nada no site atual.
   A outra parte troca `aula_detalhe`, `concluir_aula`, `meu_perfil` e as funções do admin, e cria o gatilho de convite no cadastro:
   precisa da aprovação do fundador. As chamadas do site antigo continuam funcionando com as funções novas.
2. Perguntas: `20261203100100_quiz_como_orcar.sql` (já gravadas).
3. Funções do servidor: `supabase functions deploy gerar-audio` e `supabase functions deploy diagnostico-ia`.
4. Site: levar para `main` os arquivos da branch (aula, aluno, admin, certificado, escola, diagnostico, ranking, assets).
5. Conferir como aluno, no celular, com uma conta nova (regra do vídeo).

## Chaves (o fundador cola; ninguém mais)

- Bunny Stream: Stream > biblioteca > Security > Embed view token authentication. Copiar a chave e criar no Supabase,
  Project Settings > Vault, o segredo `bunny_token_key`.
- Voz: Google Cloud Text-to-Speech (vozes pt-BR Neural2 A, B e C). Criar a chave de API no Google Cloud e colar no Supabase,
  Edge Functions > Secrets, como `TTS_API_KEY`. Alternativa: `TTS_PROVEDOR=openai` com a chave da OpenAI.
- Plano por IA do diagnóstico (opcional): `ANTHROPIC_API_KEY` nos Secrets e `DIAGNOSTICO_IA: true` em `assets/config.js`.

## Testes

- Banco: `supabase/tests/diferenciais_teste.sql` (roda a migração e os testes e desfaz tudo no fim).
- Funções: `cd supabase/functions && deno test --allow-env tests/` (28 testes).
- Telas: `python3 supabase/tests/telas_teste.py` (banco simulado; aula, quiz, áudio, vídeo protegido, ranking, diagnóstico, convite, área do aluno, certificado, Área do fundador).
