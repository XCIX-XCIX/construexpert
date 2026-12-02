// supabase functions deploy checkout
// Variáveis: ASAAS_API_KEY, ASAAS_AMBIENTE (sandbox|producao), SITE_ORIGINS (ex.: https://construexpert.com.br)
// SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY são fornecidas pelo Supabase.
import { criarHandlerCheckout } from "./handler.ts";
import { criarBanco } from "../_shared/supabase.ts";
import { formatoChaveAsaas, obterGateway } from "../_shared/pagamento/index.ts";
import { lerOrigens } from "../_shared/http.ts";

const env = (k: string) => Deno.env.get(k);
// Só o formato (tipo, tamanho), nunca o valor: ajuda a achar chave colada errada.
console.log("[checkout] chave Asaas:", formatoChaveAsaas(env("ASAAS_API_KEY")), "ambiente:", env("ASAAS_AMBIENTE") ?? "sandbox");

Deno.serve(criarHandlerCheckout({
  banco: criarBanco({ url: env("SUPABASE_URL")!, anonKey: env("SUPABASE_ANON_KEY")!, serviceKey: env("SUPABASE_SERVICE_ROLE_KEY")! }),
  gateway: obterGateway(env),
  origens: lerOrigens(env("SITE_ORIGINS")),
}));
