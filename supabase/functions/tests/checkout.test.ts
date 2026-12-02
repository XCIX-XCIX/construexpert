import { criarHandlerCheckout, vencimento } from "../checkout/handler.ts";
import { criarGatewayAsaas } from "../_shared/pagamento/asaas.ts";
import { documentoValido } from "../_shared/documento.ts";
import { asaasFalso, bancoFalso, igual, verdade } from "./apoio.ts";

const CPF = "529.982.247-25"; // CPF válido de teste
const hoje = () => new Date("2026-12-02T15:00:00Z");

function montar(op: Parameters<typeof bancoFalso>[0] = {}, opA: Parameters<typeof asaasFalso>[0] = {}) {
  const a = asaasFalso(opA), b = bancoFalso(op);
  const gateway = criarGatewayAsaas({ apiKey: "$aact_teste", webhookToken: "x", baseUrl: "https://asaas.teste/v3" }, a.fetchFn);
  const h = criarHandlerCheckout({ banco: b.banco, gateway, origens: ["https://site.teste"], hoje });
  const req = (corpo: unknown, token = "tok-aluno") => h(new Request("https://fn/checkout", {
    method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json", origin: "https://site.teste" },
    body: JSON.stringify(corpo),
  }));
  return { a, b, req, h };
}

Deno.test("CPF e CNPJ: dígitos verificadores", () => {
  igual(documentoValido(CPF), "52998224725");
  igual(documentoValido("111.111.111-11"), null);
  igual(documentoValido("123.456.789-00"), null);
  igual(documentoValido("11.222.333/0001-81"), "11222333000181");
  igual(documentoValido("11.222.333/0001-82"), null);
});

Deno.test("vencimento: hoje + 2 dias em Brasília", () => {
  igual(vencimento(new Date("2026-12-02T15:00:00Z")), "2026-12-04");
  igual(vencimento(new Date("2026-12-03T01:00:00Z")), "2026-12-04"); // ainda dia 2 em Brasília
});

Deno.test("Pix: cria cliente, cobrança à vista e devolve QR", async () => {
  const { a, b, req } = montar();
  const r = await req({ produto_id: "p-kit", forma: "PIX", parcelas: 3, cpf_cnpj: CPF });
  igual(r.status, 200);
  const j = await r.json();
  igual(j.forma, "PIX"); igual(j.parcelas, 1); igual(j.valor_centavos, 4700);
  igual(j.pix.payload, "00020126580014br.gov.bcb.pix");
  igual(r.headers.get("access-control-allow-origin"), "https://site.teste");
  const pay = a.chamadas.find((c) => c.url.endsWith("/payments"))!;
  igual(pay.corpo.billingType, "PIX"); igual(pay.corpo.value, 47); igual(pay.corpo.dueDate, "2026-12-04");
  igual(pay.corpo.externalReference, "11111111-2222-4333-8444-555555555555");
  verdade(pay.corpo.installmentCount === undefined, "Pix não parcela");
  igual(pay.headers["access_token"], "$aact_teste"); verdade(pay.headers["user-agent"], "User-Agent obrigatório");
  const cli = a.chamadas.find((c) => c.url.endsWith("/customers"))!;
  igual(cli.corpo.cpfCnpj, "52998224725"); igual(cli.corpo.email, "aluno@exemplo.com"); igual(cli.corpo.mobilePhone, "51999990000");
  igual(b.rpcs.find((x) => x.fn === "criar_pedido")!.token, "tok-aluno", "pedido criado com o token do aluno");
  igual(b.rpcs.find((x) => x.fn === "salvar_cliente_gateway")!.args.p_cliente_ref, "cus_000001");
  const reg = b.rpcs.find((x) => x.fn === "registrar_cobranca")!.args;
  igual([reg.p_cobranca_ref, reg.p_pix_payload], ["pay_123", "00020126580014br.gov.bcb.pix"]);
});

Deno.test("Cartão em 3x: parcelamento pelo total, link da fatura", async () => {
  const { a, b, req } = montar({ clienteSalvo: "cus_existente" });
  const r = await req({ produto_id: "p-kit", forma: "CREDIT_CARD", parcelas: 3, cpf_cnpj: CPF });
  const j = await r.json();
  igual(r.status, 200); igual(j.link, "https://sandbox.asaas.com/i/pay_123"); igual(j.pix, null);
  const pay = a.chamadas.find((c) => c.url.endsWith("/payments"))!;
  igual([pay.corpo.billingType, pay.corpo.installmentCount, pay.corpo.totalValue, pay.corpo.value], ["CREDIT_CARD", 3, 47, undefined]);
  verdade(a.chamadas.some((c) => c.metodo === "PUT" && c.url.endsWith("/customers/cus_existente")), "reaproveita o cliente salvo");
  verdade(!a.chamadas.some((c) => c.metodo === "POST" && c.url.endsWith("/customers")), "não cria cliente novo");
  verdade(!b.rpcs.some((x) => x.fn === "salvar_cliente_gateway"), "não regrava o cliente");
  igual(b.rpcs.find((x) => x.fn === "registrar_cobranca")!.args.p_parcelamento_ref, "ins_9");
});

Deno.test("Cliente apagado no Asaas (404): cria outro e salva", async () => {
  const { a, b, req } = montar({ clienteSalvo: "cus_apagado" }, { cliente404: true });
  igual((await req({ produto_id: "p", forma: "PIX", cpf_cnpj: CPF })).status, 200);
  verdade(a.chamadas.some((c) => c.metodo === "POST" && c.url.endsWith("/customers")));
  igual(b.rpcs.find((x) => x.fn === "salvar_cliente_gateway")!.args.p_cliente_ref, "cus_000001");
});

Deno.test("Recusas: sem login, CPF inválido, parcelas demais, já tem acesso", async () => {
  let m = montar();
  igual((await m.req({ produto_id: "p", forma: "PIX", cpf_cnpj: CPF }, "token-falso")).status, 401);
  m = montar();
  const r = await m.req({ produto_id: "p", forma: "PIX", cpf_cnpj: "123" });
  igual([r.status, (await r.json()).erro], [400, "cpf_cnpj_invalido"]);
  igual(m.a.chamadas.length, 0, "nenhuma chamada ao Asaas");
  m = montar();
  const r2 = await m.req({ produto_id: "p", forma: "CREDIT_CARD", parcelas: 6, cpf_cnpj: CPF });
  igual([r2.status, (await r2.json()).erro], [400, "parcelas_invalidas"]);
  m = montar({ jaTemAcesso: true });
  const r3 = await m.req({ produto_id: "p", forma: "PIX", cpf_cnpj: CPF });
  igual((await r3.json()).ja_tem_acesso, true); igual(m.a.chamadas.length, 0);
  const pre = await m.h(new Request("https://fn/checkout", { method: "OPTIONS", headers: { origin: "https://site.teste" } }));
  igual(pre.status, 200);
});

Deno.test("Asaas recusa a cobrança: 502 e pedido marcado com erro", async () => {
  const { b, req } = montar({}, { falharPagamento: true });
  const r = await req({ produto_id: "p", forma: "PIX", cpf_cnpj: CPF });
  igual([r.status, (await r.json()).erro], [502, "pagamento_recusado"]);
  igual(b.rpcs.filter((x) => x.fn === "registrar_cobranca").pop()!.args.p_erro, true);
});
