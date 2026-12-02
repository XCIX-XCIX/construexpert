import { criarHandlerWebhook } from "../asaas-webhook/handler.ts";
import { acaoConfirmada, acaoDoEvento, criarGatewayAsaas } from "../_shared/pagamento/asaas.ts";
import { bancoFalso, igual, verdade } from "./apoio.ts";

const TOKEN = "token-do-webhook-de-teste";
const PEDIDO = "11111111-2222-4333-8444-555555555555";

function evento(id: string, tipo: string, extra: Record<string, unknown> = {}) {
  return { id, event: tipo, dateCreated: "2026-12-02 10:00:00",
    payment: { object: "payment", id: "pay_123", customer: "cus_1", value: 47, netValue: 45.5, billingType: "PIX",
               status: "RECEIVED", externalReference: PEDIDO, ...extra } };
}

/** API do Asaas falsa para GET /payments/{id}: situação e valores "verdadeiros" da cobrança. */
function apiPagamentos(cobrancas: Record<string, { status: string; value: number; externalReference: string }>, fora = false) {
  const consultas: string[] = [];
  const fetchFn: typeof fetch = async (input) => {
    const url = String(input);
    consultas.push(url);
    if (fora) return new Response("erro", { status: 503 });
    const id = decodeURIComponent(url.split("/").pop() ?? "");
    const c = cobrancas[id];
    return c ? new Response(JSON.stringify({ id, ...c }), { status: 200 })
             : new Response(JSON.stringify({ errors: [{ description: "not found" }] }), { status: 404 });
  };
  return { fetchFn, consultas };
}

function montar(op: Parameters<typeof bancoFalso>[0] = {}, fetchFn?: typeof fetch) {
  const b = bancoFalso(op);
  const notas: string[] = [];
  const h = criarHandlerWebhook({
    banco: b.banco,
    gateway: criarGatewayAsaas({ apiKey: "$aact_teste", webhookToken: TOKEN }, fetchFn),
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

Deno.test("token errado e cobrança inexistente na API: 401 sem tocar no banco", async () => {
  const api = apiPagamentos({});
  const { b, post, h } = montar({}, api.fetchFn);
  igual((await post(evento("evt_1", "PAYMENT_RECEIVED"), "errado")).status, 401);
  igual((await h(new Request("https://fn", { method: "POST", body: "{}" }))).status, 401);
  igual((await h(new Request("https://fn", { method: "POST", body: "não é json" }))).status, 401);
  igual(b.rpcs.length, 0);
  igual(api.consultas.length, 1);
});

Deno.test("token errado: vale o que a API diz (situação, referência e valor), não o corpo", async () => {
  const api = apiPagamentos({ pay_123: { status: "RECEIVED", value: 5, externalReference: PEDIDO } });
  const { b, post } = montar({}, api.fetchFn);
  const forjado = evento("evt_f", "PAYMENT_RECEIVED", { value: 0.01, externalReference: "outro-pedido" });
  const r = await post(forjado, "errado");
  igual([r.status, (await r.json()).resultado], [200, "acesso_liberado"]);
  const a = b.rpcs[0].args;
  igual([a.p_acao, a.p_referencia, a.p_valor_centavos], ["liberar", PEDIDO, 500]);
});

Deno.test("token errado e cobrança ainda pendente na API: não libera", async () => {
  const api = apiPagamentos({ pay_123: { status: "PENDING", value: 5, externalReference: PEDIDO } });
  const { post } = montar({}, api.fetchFn);
  igual((await (await post(evento("evt_p", "PAYMENT_RECEIVED"), "errado")).json()).resultado, "ignorado");
});

Deno.test("token errado e API fora do ar: 503 para o Asaas tentar de novo", async () => {
  const api = apiPagamentos({}, true);
  const { b, post } = montar({}, api.fetchFn);
  igual((await post(evento("evt_1", "PAYMENT_RECEIVED"), "errado")).status, 503);
  igual(b.rpcs.length, 0);
});

Deno.test("ação confirmada pela situação da cobrança", () => {
  igual([acaoConfirmada("liberar", "CONFIRMED"), acaoConfirmada("liberar", "PENDING"), acaoConfirmada("revogar", "REFUNDED"),
         acaoConfirmada("revogar", "RECEIVED"), acaoConfirmada("nenhuma", "RECEIVED")], ["liberar", "nenhuma", "revogar", "nenhuma", "nenhuma"]);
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
