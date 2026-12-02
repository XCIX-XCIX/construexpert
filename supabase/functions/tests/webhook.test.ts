import { criarHandlerWebhook } from "../asaas-webhook/handler.ts";
import { acaoDoEvento, criarGatewayAsaas } from "../_shared/pagamento/asaas.ts";
import { bancoFalso, igual, verdade } from "./apoio.ts";

const TOKEN = "token-do-webhook-de-teste";
const PEDIDO = "11111111-2222-4333-8444-555555555555";

function evento(id: string, tipo: string, extra: Record<string, unknown> = {}) {
  return { id, event: tipo, dateCreated: "2026-12-02 10:00:00",
    payment: { object: "payment", id: "pay_123", customer: "cus_1", value: 47, netValue: 45.5, billingType: "PIX",
               status: "RECEIVED", externalReference: PEDIDO, ...extra } };
}

function montar(op: Parameters<typeof bancoFalso>[0] = {}) {
  const b = bancoFalso(op);
  const notas: string[] = [];
  const h = criarHandlerWebhook({
    banco: b.banco,
    gateway: criarGatewayAsaas({ apiKey: "", webhookToken: TOKEN }),
    emitirNotaFiscal: async (id) => { notas.push(id); return { status: "pendente" }; },
  });
  const post = (corpo: unknown, token = TOKEN) => h(new Request("https://fn/asaas-webhook", {
    method: "POST", headers: { "asaas-access-token": token, "content-type": "application/json" }, body: JSON.stringify(corpo),
  }));
  return { b, notas, post, h };
}

Deno.test("mapa de eventos do Asaas", () => {
  igual(["PAYMENT_CONFIRMED", "PAYMENT_RECEIVED", "PAYMENT_REFUNDED", "PAYMENT_CHARGEBACK_REQUESTED", "PAYMENT_CREATED", "PAYMENT_PARTIALLY_REFUNDED"].map(acaoDoEvento),
        ["liberar", "liberar", "revogar", "revogar", "nenhuma", "nenhuma"]);
});

Deno.test("token errado ou ausente: 401 sem tocar no banco", async () => {
  const { b, post, h } = montar();
  igual((await post(evento("evt_1", "PAYMENT_RECEIVED"), "errado")).status, 401);
  igual((await h(new Request("https://fn", { method: "POST", body: "{}" }))).status, 401);
  igual(b.rpcs.length, 0);
});

Deno.test("PAYMENT_RECEIVED libera; repetido é duplicado; nota fiscal chamada uma vez", async () => {
  const { b, notas, post } = montar();
  const r1 = await post(evento("evt_1", "PAYMENT_RECEIVED"));
  igual([r1.status, (await r1.json()).resultado], [200, "acesso_liberado"]);
  const a = b.rpcs[0].args;
  igual([a.p_provedor, a.p_evento_id, a.p_acao, a.p_cobranca_ref, a.p_referencia, a.p_valor_centavos], ["asaas", "evt_1", "liberar", "pay_123", PEDIDO, 4700]);
  verdade(b.rpcs[0].token === undefined, "webhook usa service_role (sem token de aluno)");
  const r2 = await post(evento("evt_1", "PAYMENT_RECEIVED"));
  igual([r2.status, (await r2.json()).resultado], [200, "duplicado"]);
  igual(notas, [PEDIDO]);
});

Deno.test("PAYMENT_CONFIRMED (cartão) libera; estorno e chargeback revogam", async () => {
  const { post } = montar();
  igual((await (await post(evento("evt_a", "PAYMENT_CONFIRMED", { billingType: "CREDIT_CARD", installment: "ins_9" }))).json()).resultado, "acesso_liberado");
  igual((await (await post(evento("evt_b", "PAYMENT_REFUNDED"))).json()).resultado, "acesso_revogado");
  igual((await (await post(evento("evt_c", "PAYMENT_CHARGEBACK_REQUESTED"))).json()).resultado, "acesso_revogado");
});

Deno.test("evento sem ação e formato desconhecido: 200", async () => {
  const { b, post } = montar();
  igual((await (await post(evento("evt_x", "PAYMENT_CREATED"))).json()).resultado, "ignorado");
  igual((await (await post({ qualquer: 1 })).json()).resultado, "formato_desconhecido");
  igual(b.rpcs.length, 1);
});

Deno.test("banco fora do ar: 500 para o Asaas tentar de novo", async () => {
  const { post, notas } = montar({ falhar: true });
  igual((await post(evento("evt_1", "PAYMENT_RECEIVED"))).status, 500);
  igual(notas.length, 0);
});
