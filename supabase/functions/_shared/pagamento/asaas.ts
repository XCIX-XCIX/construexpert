// Gateway Asaas (https://docs.asaas.com). Sandbox por padrão.
// Autenticação: cabeçalho access_token com a chave da API (só nas variáveis da função, nunca no site).
// Webhook: o Asaas envia o token configurado no cabeçalho asaas-access-token.
import { Acao, Cobranca, DadosCliente, DadosCobranca, ErroGateway, EventoPagamento, Gateway } from "./tipos.ts";

export const ASAAS_URLS = {
  sandbox: "https://api-sandbox.asaas.com/v3",
  producao: "https://api.asaas.com/v3",
};

export interface ConfigAsaas {
  apiKey: string;
  webhookToken: string;
  ambiente?: "sandbox" | "producao";
  baseUrl?: string; // sobrescreve o ambiente (testes)
  userAgent?: string;
}

// Eventos de cobrança → o que fazer com o acesso.
const LIBERAR = new Set(["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED"]);
const REVOGAR = new Set(["PAYMENT_REFUNDED", "PAYMENT_CHARGEBACK_REQUESTED"]);
// PAYMENT_PARTIALLY_REFUNDED, PAYMENT_CHARGEBACK_DISPUTE etc. ficam registrados e são decididos à mão.

// Situações da cobrança (GET /payments/{id}) que confirmam a ação pedida pelo evento.
const PAGO = new Set(["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"]);
const DESFEITO = new Set(["REFUNDED", "CHARGEBACK_REQUESTED", "CHARGEBACK_DISPUTE", "AWAITING_CHARGEBACK_REVERSAL"]);

export function acaoConfirmada(acaoDoAviso: Acao, situacao: string): Acao {
  if (acaoDoAviso === "liberar" && PAGO.has(situacao)) return "liberar";
  if (acaoDoAviso === "revogar" && DESFEITO.has(situacao)) return "revogar";
  return "nenhuma";
}

export function acaoDoEvento(evento: string): Acao {
  if (LIBERAR.has(evento)) return "liberar";
  if (REVOGAR.has(evento)) return "revogar";
  return "nenhuma";
}

function iguaisTempoConstante(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a), eb = new TextEncoder().encode(b);
  let dif = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) dif |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return dif === 0;
}

const reais = (centavos: number) => Math.round(centavos) / 100;

export function criarGatewayAsaas(cfg: ConfigAsaas, fetchFn: typeof fetch = fetch): Gateway {
  const base = (cfg.baseUrl || ASAAS_URLS[cfg.ambiente ?? "sandbox"]).replace(/\/+$/, "");
  const ua = cfg.userAgent ?? "ConstruExpert-Escola/1.0";

  async function chamar<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
    if (!cfg.apiKey) throw new ErroGateway(500, "ASAAS_API_KEY não configurada");
    const r = await fetchFn(base + caminho, {
      method: metodo,
      headers: { "access_token": cfg.apiKey, "Content-Type": "application/json", "User-Agent": ua },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    const texto = await r.text();
    let dados: any = null;
    try { dados = texto ? JSON.parse(texto) : null; } catch { dados = { bruto: texto }; }
    if (!r.ok) {
      const msg = dados?.errors?.map((e: any) => e.description).join("; ") || `HTTP ${r.status}`;
      throw new ErroGateway(r.status, `Asaas: ${msg}`);
    }
    return dados as T;
  }

  return {
    nome: "asaas",

    async garantirCliente(d: DadosCliente) {
      const dados = {
        name: d.nome, email: d.email, cpfCnpj: d.cpfCnpj,
        mobilePhone: d.telefone ? d.telefone.replace(/\D/g, "") : undefined,
        externalReference: d.referencia,
      };
      if (d.clienteRef) {
        try {
          await chamar("PUT", `/customers/${encodeURIComponent(d.clienteRef)}`, dados);
          return { clienteRef: d.clienteRef, novo: false };
        } catch (e) {
          if (!(e instanceof ErroGateway) || e.status !== 404) throw e; // cliente apagado no Asaas: cria outro
        }
      }
      const c = await chamar<{ id: string }>("POST", "/customers", dados);
      return { clienteRef: c.id, novo: true };
    },

    async criarCobranca(d: DadosCobranca): Promise<Cobranca> {
      const corpo: Record<string, unknown> = {
        customer: d.clienteRef,
        billingType: d.forma,
        dueDate: d.vencimento,
        description: d.descricao.slice(0, 500),
        externalReference: d.referencia,
      };
      if (d.forma === "CREDIT_CARD" && d.parcelas > 1) {
        corpo.installmentCount = d.parcelas;
        corpo.totalValue = reais(d.valorCentavos); // o Asaas divide e ajusta o centavo na última parcela
      } else {
        corpo.value = reais(d.valorCentavos);
      }
      const p = await chamar<{ id: string; invoiceUrl?: string; installment?: string | null }>("POST", "/payments", corpo);
      let pix: Cobranca["pix"] = null;
      if (d.forma === "PIX") {
        const q = await chamar<{ encodedImage: string; payload: string; expirationDate?: string }>(
          "GET", `/payments/${encodeURIComponent(p.id)}/pixQrCode`);
        pix = { payload: q.payload, imagemBase64: q.encodedImage, expiraEm: q.expirationDate ?? null };
      }
      return { cobrancaRef: p.id, parcelamentoRef: p.installment ?? null, link: p.invoiceUrl ?? null, pix };
    },

    webhookAutentico(headers: Headers): boolean {
      const recebido = headers.get("asaas-access-token") ?? "";
      return !!cfg.webhookToken && iguaisTempoConstante(recebido, cfg.webhookToken);
    },

    async confirmarEvento(ev: EventoPagamento): Promise<EventoPagamento | null> {
      if (!ev.cobrancaRef) return null;
      let p: { id: string; status?: string; externalReference?: string | null; value?: number };
      try {
        p = await chamar("GET", `/payments/${encodeURIComponent(ev.cobrancaRef)}`);
      } catch (e) {
        if (e instanceof ErroGateway && e.status === 404) return null;
        throw e;
      }
      return {
        ...ev,
        acao: acaoConfirmada(ev.acao, String(p.status ?? "")),
        referencia: p.externalReference ?? null,
        valorCentavos: typeof p.value === "number" ? Math.round(p.value * 100) : null,
      };
    },

    interpretarEvento(corpo: unknown): EventoPagamento | null {
      const c = corpo as { id?: string; event?: string; payment?: Record<string, any> };
      if (!c || typeof c !== "object" || !c.event || !c.id) return null;
      const p = c.payment ?? null;
      return {
        eventoId: String(c.id),
        evento: String(c.event),
        acao: p ? acaoDoEvento(String(c.event)) : "nenhuma",
        cobrancaRef: p?.id ?? null,
        referencia: p?.externalReference ?? null,
        valorCentavos: typeof p?.value === "number" ? Math.round(p.value * 100) : null,
      };
    },
  };
}
