// NOTA FISCAL: ponto único de emissão. Hoje NÃO emite nada (o contador vai definir o modelo:
// NFS-e pelo próprio Asaas, pela prefeitura ou por um emissor como eNotas/Focus NFe).
// É chamado pelo webhook logo depois que um pagamento libera o acesso. Quando a emissão existir:
//   1. implemente aqui a chamada ao emissor;
//   2. grave o resultado em public.pedidos.nota_fiscal_status ('emitida' ou 'erro');
//   3. se a emissão for lenta, troque por uma fila (pedidos com status 'pago' e nota 'pendente').
export interface ResultadoNota {
  status: "pendente" | "emitida" | "erro" | "nao_aplicavel";
  detalhe?: string;
}

export type EmitirNotaFiscal = (pedidoId: string) => Promise<ResultadoNota>;

export const emitirNotaFiscal: EmitirNotaFiscal = async (pedidoId) => {
  console.log(`[nota-fiscal] pedido ${pedidoId}: emissão ainda não configurada (fica pendente).`);
  return { status: "pendente" };
};
