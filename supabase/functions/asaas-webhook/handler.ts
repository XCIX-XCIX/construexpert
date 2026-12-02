// Webhook do gateway: valida o token, registra o evento (idempotente pelo id) e libera ou revoga o acesso.
// Toda a regra de negócio fica na função SQL registrar_evento_pagamento (uma transação só).
// Responde 200 para eventos registrados (inclusive repetidos e ignorados), 401 para token errado
// e 500 só se o banco falhar (o gateway tenta de novo; como o evento não foi marcado processado, nada se perde).
import { json } from "../_shared/http.ts";
import { Banco } from "../_shared/supabase.ts";
import { Gateway } from "../_shared/pagamento/index.ts";
import { EmitirNotaFiscal } from "../_shared/nota-fiscal.ts";

export interface DepsWebhook {
  banco: Banco;
  gateway: Gateway;
  emitirNotaFiscal: EmitirNotaFiscal;
}

export function criarHandlerWebhook(deps: DepsWebhook) {
  return async (req: Request): Promise<Response> => {
    if (req.method !== "POST") return json({ erro: "metodo_nao_permitido" }, 405);
    if (!deps.gateway.webhookAutentico(req.headers)) return json({ erro: "token_invalido" }, 401);

    let corpo: unknown;
    try { corpo = await req.json(); } catch { return json({ erro: "corpo_invalido" }, 400); }
    const ev = deps.gateway.interpretarEvento(corpo);
    if (!ev) return json({ ok: true, resultado: "formato_desconhecido" }, 200);

    let r: { resultado: string; pedido_id?: string | null };
    try {
      r = await deps.banco.rpc("registrar_evento_pagamento", {
        p_provedor: deps.gateway.nome, p_evento_id: ev.eventoId, p_evento: ev.evento, p_acao: ev.acao,
        p_cobranca_ref: ev.cobrancaRef, p_referencia: ev.referencia, p_valor_centavos: ev.valorCentavos, p_payload: corpo,
      });
    } catch (e) {
      console.error("[webhook] falha ao registrar evento", ev.eventoId, e instanceof Error ? e.message : e);
      return json({ erro: "falha_temporaria" }, 500);
    }

    // NOTA FISCAL: ponto de emissão (hoje não emite; ver _shared/nota-fiscal.ts)
    if (r.resultado === "acesso_liberado" && r.pedido_id) {
      try { await deps.emitirNotaFiscal(r.pedido_id); } catch (e) { console.error("[webhook] nota fiscal", e); }
    }
    return json({ ok: true, resultado: r.resultado, evento: ev.evento }, 200);
  };
}
