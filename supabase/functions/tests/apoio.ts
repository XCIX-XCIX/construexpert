// Apoio aos testes: asserts simples, Asaas simulado (fetch falso) e banco simulado em memória.
import { Banco, ErroBanco } from "../_shared/supabase.ts";

export function igual(a: unknown, b: unknown, msg = "") {
  const ja = JSON.stringify(a), jb = JSON.stringify(b);
  if (ja !== jb) throw new Error(`${msg}\n  esperado: ${jb}\n  recebido: ${ja}`);
}
export function verdade(c: unknown, msg = "") { if (!c) throw new Error(msg || "condição falsa"); }

export interface Chamada { metodo: string; url: string; corpo: any; headers: Record<string, string> }

/** Asaas falso: responde clientes, cobranças e QR do Pix e guarda as chamadas. */
export function asaasFalso(opcoes: { falharPagamento?: boolean; cliente404?: boolean } = {}) {
  const chamadas: Chamada[] = [];
  let n = 0;
  const fetchFn: typeof fetch = async (input, init) => {
    const url = String(input);
    const metodo = init?.method ?? "GET";
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    const corpo = init?.body ? JSON.parse(String(init.body)) : null;
    chamadas.push({ metodo, url, corpo, headers });
    const j = (s: number, b: unknown) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });
    if (url.endsWith("/customers") && metodo === "POST") return j(200, { id: `cus_${String(++n).padStart(6, "0")}` });
    if (/\/customers\/[^/]+$/.test(url) && metodo === "PUT") return opcoes.cliente404 ? j(404, { errors: [{ description: "not found" }] }) : j(200, { id: url.split("/").pop() });
    if (url.endsWith("/payments") && metodo === "POST") {
      if (opcoes.falharPagamento) return j(400, { errors: [{ code: "invalid_value", description: "Valor inválido" }] });
      return j(200, { id: "pay_123", invoiceUrl: "https://sandbox.asaas.com/i/pay_123", installment: corpo.installmentCount ? "ins_9" : null, status: "PENDING" });
    }
    if (/\/payments\/[^/]+\/pixQrCode$/.test(url)) return j(200, { encodedImage: "iVBORw0KGgo=", payload: "00020126580014br.gov.bcb.pix", expirationDate: "2026-12-04 23:59:59" });
    return j(404, { errors: [{ description: "rota desconhecida" }] });
  };
  return { fetchFn, chamadas };
}

/** Banco falso: imita as funções SQL usadas pelas funções do servidor. */
export function bancoFalso(opcoes: { jaTemAcesso?: boolean; clienteSalvo?: string | null; falhar?: boolean } = {}) {
  const rpcs: { fn: string; args: any; token?: string }[] = [];
  const eventos = new Map<string, string>();
  const banco: Banco = {
    async usuario(token) { return token === "tok-aluno" ? { id: "u-1", email: "aluno@exemplo.com" } : null; },
    async rpc(fn, args, token) {
      rpcs.push({ fn, args, token });
      if (opcoes.falhar) throw new ErroBanco(500, "XX000", "banco fora do ar");
      switch (fn) {
        case "criar_pedido":
          if (opcoes.jaTemAcesso) return { ja_tem_acesso: true, slug: "kit-de-gestao" } as any;
          if ((args.p_parcelas as number) > 3) throw new ErroBanco(400, "22023", "parcelas_invalidas");
          return { pedido_id: "11111111-2222-4333-8444-555555555555", produto: "Kit de gestão do serviço", slug: "kit-de-gestao",
                   valor_centavos: 4700, forma: args.p_forma, parcelas: args.p_forma === "PIX" ? 1 : args.p_parcelas,
                   email: "aluno@exemplo.com", nome: "Aluno Teste", whatsapp: "(51) 99999-0000" } as any;
        case "obter_cliente_gateway": return { cliente_ref: opcoes.clienteSalvo ?? null } as any;
        case "salvar_cliente_gateway": return { ok: true } as any;
        case "registrar_cobranca": return { ok: true } as any;
        case "registrar_evento_pagamento": {
          const k = `${args.p_provedor}:${args.p_evento_id}`;
          if (eventos.has(k)) return { resultado: "duplicado", anterior: eventos.get(k) } as any;
          const r = args.p_acao === "liberar" ? "acesso_liberado" : args.p_acao === "revogar" ? "acesso_revogado" : "ignorado";
          eventos.set(k, r);
          return { resultado: r, pedido_id: args.p_referencia } as any;
        }
      }
      throw new Error("rpc inesperada " + fn);
    },
  };
  return { banco, rpcs };
}
