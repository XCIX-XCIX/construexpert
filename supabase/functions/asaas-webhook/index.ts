// supabase functions deploy asaas-webhook --no-verify-jwt
// (o Asaas não manda JWT do Supabase; a autenticação é o token do webhook)
// Variáveis: ASAAS_WEBHOOK_TOKEN (o mesmo cadastrado no painel do Asaas) e ASAAS_API_KEY
// (usada para conferir o aviso na API quando o token não bate).
import { criarHandlerWebhook } from "./handler.ts";
import { criarBanco } from "../_shared/supabase.ts";
import { obterGateway } from "../_shared/pagamento/index.ts";
import { emitirNotaFiscal } from "../_shared/nota-fiscal.ts";

const env = (k: string) => Deno.env.get(k);

Deno.serve(criarHandlerWebhook({
  banco: criarBanco({ url: env("SUPABASE_URL")!, anonKey: env("SUPABASE_ANON_KEY")!, serviceKey: env("SUPABASE_SERVICE_ROLE_KEY")! }),
  gateway: obterGateway(env),
  emitirNotaFiscal,
}));
