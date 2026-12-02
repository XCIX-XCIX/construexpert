// Escolha do gateway pelas variáveis de ambiente. Para trocar de provedor: implemente Gateway (./tipos.ts)
// num arquivo novo e acrescente um caso aqui. Checkout, webhook e banco não mudam.
import { criarGatewayAsaas } from "./asaas.ts";
import { Gateway } from "./tipos.ts";
export * from "./tipos.ts";

// Valores colados no painel costumam vir com espaço, quebra de linha ou aspas nas pontas.
export function limparSegredo(v: string | undefined): string {
  return (v ?? "").trim().replace(/^["']|["']$/g, "").trim();
}

// Descreve o formato da chave sem revelar o valor (para os logs quando o Asaas recusa a chave).
export function formatoChaveAsaas(bruta: string | undefined): string {
  const b = bruta ?? "";
  const k = limparSegredo(b);
  const tipo = k.startsWith("$aact_prod_") ? "producao" : k.startsWith("$aact_hmlg_") ? "sandbox"
    : k.startsWith("aact_") ? "sem_cifrao" : k ? "desconhecido" : "vazia";
  return `tipo=${tipo} tamanho=${k.length} limpeza_mudou=${b !== k}`;
}

export function obterGateway(env: (k: string) => string | undefined, fetchFn: typeof fetch = fetch): Gateway {
  const provedor = (env("PAGAMENTO_PROVEDOR") ?? "asaas").toLowerCase();
  switch (provedor) {
    case "asaas": {
      let apiKey = limparSegredo(env("ASAAS_API_KEY"));
      // O "$" do começo da chave às vezes fica para trás ao copiar.
      if (apiKey.startsWith("aact_")) apiKey = "$" + apiKey;
      return criarGatewayAsaas({
        apiKey,
        webhookToken: limparSegredo(env("ASAAS_WEBHOOK_TOKEN")),
        ambiente: limparSegredo(env("ASAAS_AMBIENTE")) === "producao" ? "producao" : "sandbox",
        baseUrl: env("ASAAS_BASE_URL") || undefined,
      }, fetchFn);
    }
    default:
      throw new Error(`Provedor de pagamento desconhecido: ${provedor}`);
  }
}
