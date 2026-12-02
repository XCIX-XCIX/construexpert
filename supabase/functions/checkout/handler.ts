// Checkout: aluno logado escolhe Pix ou cartão; a função confere o produto no banco, cria/reaproveita
// o cliente no gateway, cria a cobrança e devolve o QR do Pix ou o link da página de pagamento.
// O acesso NÃO é liberado aqui: só quando o webhook confirmar o pagamento.
import { cabecalhosCors, json } from "../_shared/http.ts";
import { Banco, ErroBanco } from "../_shared/supabase.ts";
import { documentoValido } from "../_shared/documento.ts";
import { ErroGateway, Forma, Gateway } from "../_shared/pagamento/index.ts";

export interface DepsCheckout {
  banco: Banco;
  gateway: Gateway;
  origens: string[];
  hoje?: () => Date;
}

interface Pedido {
  pedido_id?: string;
  ja_tem_acesso?: boolean;
  produto: string;
  slug: string;
  valor_centavos: number;
  forma: Forma;
  parcelas: number;
  email: string;
  nome: string | null;
  whatsapp: string | null;
}

// Vencimento: hoje + 2 dias, na data de Brasília.
export function vencimento(agora: Date, dias = 2): string {
  const d = new Date(agora.getTime() - 3 * 3600_000 + dias * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export function criarHandlerCheckout(deps: DepsCheckout) {
  return async (req: Request): Promise<Response> => {
    const cors = cabecalhosCors(req, deps.origens);
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (req.method !== "POST") return json({ erro: "metodo_nao_permitido" }, 405, cors);

    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    const usuario = token ? await deps.banco.usuario(token) : null;
    if (!usuario) return json({ erro: "login_necessario" }, 401, cors);

    let corpo: { produto_id?: string; forma?: string; parcelas?: number; cpf_cnpj?: string; nome?: string };
    try { corpo = await req.json(); } catch { return json({ erro: "corpo_invalido" }, 400, cors); }
    const forma = corpo.forma === "CREDIT_CARD" ? "CREDIT_CARD" : corpo.forma === "PIX" ? "PIX" : null;
    if (!corpo.produto_id || !forma) return json({ erro: "dados_incompletos" }, 400, cors);
    const doc = documentoValido(corpo.cpf_cnpj ?? "");
    if (!doc) return json({ erro: "cpf_cnpj_invalido" }, 400, cors);

    // 1) pedido no banco, com o token do aluno (preço e parcelas vêm do banco, nunca do navegador)
    let pedido: Pedido;
    try {
      pedido = await deps.banco.rpc<Pedido>("criar_pedido",
        { p_produto: corpo.produto_id, p_forma: forma, p_parcelas: Number(corpo.parcelas) || 1 }, token);
    } catch (e) {
      if (e instanceof ErroBanco) return json({ erro: e.message || "pedido_recusado" }, e.status >= 500 ? 502 : 400, cors);
      throw e;
    }
    if (pedido.ja_tem_acesso) return json({ ja_tem_acesso: true, slug: pedido.slug }, 200, cors);

    // 2) cliente e cobrança no gateway
    try {
      const salvo = await deps.banco.rpc<{ cliente_ref: string | null }>("obter_cliente_gateway",
        { p_user: usuario.id, p_provedor: deps.gateway.nome });
      const nome = (corpo.nome ?? "").trim() || pedido.nome || usuario.email;
      const cli = await deps.gateway.garantirCliente({
        clienteRef: salvo?.cliente_ref, nome, email: usuario.email, cpfCnpj: doc,
        telefone: pedido.whatsapp, referencia: usuario.id,
      });
      if (cli.novo || cli.clienteRef !== salvo?.cliente_ref) {
        await deps.banco.rpc("salvar_cliente_gateway", { p_user: usuario.id, p_provedor: deps.gateway.nome, p_cliente_ref: cli.clienteRef });
      }
      const cob = await deps.gateway.criarCobranca({
        clienteRef: cli.clienteRef,
        valorCentavos: pedido.valor_centavos,
        forma: pedido.forma,
        parcelas: pedido.parcelas,
        descricao: `ConstruExpert · ${pedido.produto}`,
        referencia: pedido.pedido_id!,
        vencimento: vencimento(deps.hoje ? deps.hoje() : new Date()),
      });
      await deps.banco.rpc("registrar_cobranca", {
        p_pedido: pedido.pedido_id, p_provedor: deps.gateway.nome, p_cliente_ref: cli.clienteRef,
        p_cobranca_ref: cob.cobrancaRef, p_parcelamento_ref: cob.parcelamentoRef ?? null, p_link: cob.link,
        p_pix_payload: cob.pix?.payload ?? null, p_pix_expira_em: cob.pix?.expiraEm ?? null,
      });
      return json({
        pedido_id: pedido.pedido_id, forma: pedido.forma, parcelas: pedido.parcelas,
        valor_centavos: pedido.valor_centavos, link: cob.link,
        pix: cob.pix ? { payload: cob.pix.payload, imagem_base64: cob.pix.imagemBase64, expira_em: cob.pix.expiraEm } : null,
      }, 200, cors);
    } catch (e) {
      console.error("[checkout] falha no gateway", e instanceof Error ? e.message : e);
      try {
        await deps.banco.rpc("registrar_cobranca", {
          p_pedido: pedido.pedido_id, p_provedor: deps.gateway.nome, p_cliente_ref: null, p_cobranca_ref: null, p_erro: true,
        });
      } catch { /* sem efeito no aluno */ }
      const msg = e instanceof ErroGateway && e.status < 500 ? "pagamento_recusado" : "gateway_indisponivel";
      return json({ erro: msg }, 502, cors);
    }
  };
}
