// supabase functions deploy gerar-audio
// Variáveis: TTS_API_KEY (obrigatória para gerar), TTS_PROVEDOR (google|openai, padrão google), TTS_VOZES e TTS_MODELO (opcionais),
// SITE_ORIGINS. SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY são fornecidas pelo Supabase.
import { criarArmazenamento, criarHandlerAudio } from "./handler.ts";
import { criarBanco } from "../_shared/supabase.ts";
import { lerOrigens } from "../_shared/http.ts";
import { obterSintetizador } from "../_shared/voz/index.ts";

const env = (k: string) => Deno.env.get(k);

Deno.serve(criarHandlerAudio({
  banco: criarBanco({ url: env("SUPABASE_URL")!, anonKey: env("SUPABASE_ANON_KEY")!, serviceKey: env("SUPABASE_SERVICE_ROLE_KEY")! }),
  voz: obterSintetizador(env),
  armazenamento: criarArmazenamento({ url: env("SUPABASE_URL")!, serviceKey: env("SUPABASE_SERVICE_ROLE_KEY")!, bucket: "conteudo" }),
  origens: lerOrigens(env("SITE_ORIGINS")),
}));
