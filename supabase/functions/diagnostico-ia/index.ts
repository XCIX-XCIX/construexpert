// supabase functions deploy diagnostico-ia
// Variáveis: ANTHROPIC_API_KEY (sem ela a função responde 404 e o site usa só as regras),
// DIAGNOSTICO_MODELO (padrão claude-haiku-5-5), SITE_ORIGINS.
// No site, ligue com DIAGNOSTICO_IA: true em assets/config.js.
import { criarHandlerDiagnostico } from "./handler.ts";
import { lerOrigens } from "../_shared/http.ts";

const env = (k: string) => Deno.env.get(k);

Deno.serve(criarHandlerDiagnostico({
  chave: (env("ANTHROPIC_API_KEY") ?? "").trim() || null,
  modelo: env("DIAGNOSTICO_MODELO") ?? "claude-haiku-5-5",
  origens: lerOrigens(env("SITE_ORIGINS")),
}));
