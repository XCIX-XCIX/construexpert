// Escolha do gateway pelas variáveis de ambiente. Para trocar de provedor: implemente Gateway (./tipos.ts)
// num arquivo novo e acrescente um caso aqui. Checkout, webhook e banco não mudam.
import { criarGatewayAsaas } from "./asaas.ts";
import { Gateway } from "./tipos.ts";
export * from "./tipos.ts";

export function obterGateway(env: (k: string) => string | undefined, fetchFn: typeof fetch = fetch): Gateway {
  const provedor = (env("PAGAMENTO_PROVEDOR") ?? "asaas").toLowerCase();
  switch (provedor) {
    case "asaas":
      return criarGatewayAsaas({
        apiKey: env("ASAAS_API_KEY") ?? "",
        webhookToken: env("ASAAS_WEBHOOK_TOKEN") ?? "",
        ambiente: env("ASAAS_AMBIENTE") === "producao" ? "producao" : "sandbox",
        baseUrl: env("ASAAS_BASE_URL") || undefined,
      }, fetchFn);
    default:
      throw new Error(`Provedor de pagamento desconhecido: ${provedor}`);
  }
}
