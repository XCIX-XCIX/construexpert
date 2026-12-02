// Contrato do gateway de pagamento. O resto do sistema (checkout, webhook, banco) só conhece esta interface:
// para trocar o Asaas por outro provedor, escreva outro arquivo que implemente Gateway e aponte em ./index.ts.

export type Forma = "PIX" | "CREDIT_CARD";
export type Acao = "liberar" | "revogar" | "nenhuma";

export interface DadosCliente {
  clienteRef?: string | null; // id já salvo no banco (reaproveitar)
  nome: string;
  email: string;
  cpfCnpj: string; // só números, já validado
  telefone?: string | null;
  referencia: string; // id do usuário no Supabase
}

export interface DadosCobranca {
  clienteRef: string;
  valorCentavos: number;
  forma: Forma;
  parcelas: number;
  descricao: string;
  referencia: string; // id do pedido (volta no webhook)
  vencimento: string; // AAAA-MM-DD
}

export interface Cobranca {
  cobrancaRef: string;
  parcelamentoRef?: string | null;
  link: string | null; // página de pagamento do provedor (cartão é digitado lá, nunca no nosso site)
  pix?: { payload: string; imagemBase64: string; expiraEm: string | null } | null;
}

export interface EventoPagamento {
  eventoId: string;
  evento: string;
  acao: Acao;
  cobrancaRef: string | null;
  referencia: string | null; // id do pedido
  valorCentavos: number | null;
}

export interface Gateway {
  nome: string; // gravado em pedidos.provedor e pagamentos.provedor
  garantirCliente(d: DadosCliente): Promise<{ clienteRef: string; novo: boolean }>;
  criarCobranca(d: DadosCobranca): Promise<Cobranca>;
  webhookAutentico(headers: Headers): boolean;
  interpretarEvento(corpo: unknown): EventoPagamento | null;
  /** Confere o evento direto na API do gateway (usado quando o token do webhook não bate).
   *  Devolve o evento com ação, referência e valor tirados da API, ou null se a cobrança não existe. */
  confirmarEvento(ev: EventoPagamento): Promise<EventoPagamento | null>;
}

export class ErroGateway extends Error {
  constructor(public status: number, mensagem: string) {
    super(mensagem);
  }
}
