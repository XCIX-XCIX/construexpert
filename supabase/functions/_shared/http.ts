// Respostas JSON e CORS comuns às funções.
export function origemPermitida(req: Request, origens: string[]): string {
  const o = req.headers.get("origin") ?? "";
  if (origens.length === 0 || origens.includes("*")) return "*";
  return origens.includes(o) ? o : origens[0];
}

export function cabecalhosCors(req: Request, origens: string[]): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origemPermitida(req, origens),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

export function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...extra },
  });
}

export function lerOrigens(valor: string | undefined): string[] {
  return (valor ?? "*").split(",").map((s) => s.trim()).filter(Boolean);
}
