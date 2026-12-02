// Acesso ao banco pela API do Supabase (PostgREST e Auth), só com fetch: sem dependências externas.
// rpc(fn, args, token): com token do aluno roda como ele (RLS vale); sem token roda como service_role.

export class ErroBanco extends Error {
  constructor(public status: number, public codigo: string, mensagem: string) {
    super(mensagem);
  }
}

export interface Usuario {
  id: string;
  email: string;
}

export interface Banco {
  rpc<T = unknown>(fn: string, args: Record<string, unknown>, tokenUsuario?: string): Promise<T>;
  usuario(tokenUsuario: string): Promise<Usuario | null>;
}

export interface ConfigBanco {
  url: string;
  anonKey: string;
  serviceKey: string;
}

function cabecalhos(chave: string, token: string): Record<string, string> {
  const h: Record<string, string> = { apikey: chave, "Content-Type": "application/json" };
  // chaves novas (sb_publishable_/sb_secret_) não são JWT: vão só em apikey
  if (/^eyJ/.test(token)) h["Authorization"] = `Bearer ${token}`;
  return h;
}

export function criarBanco(cfg: ConfigBanco, fetchFn: typeof fetch = fetch): Banco {
  const base = cfg.url.replace(/\/+$/, "");
  return {
    async rpc<T>(fn: string, args: Record<string, unknown>, tokenUsuario?: string): Promise<T> {
      const chave = tokenUsuario ? cfg.anonKey : cfg.serviceKey;
      const h = cabecalhos(chave, tokenUsuario ?? cfg.serviceKey);
      if (tokenUsuario) h["Authorization"] = `Bearer ${tokenUsuario}`;
      const r = await fetchFn(`${base}/rest/v1/rpc/${fn}`, { method: "POST", headers: h, body: JSON.stringify(args) });
      const texto = await r.text();
      let corpo: unknown = null;
      try { corpo = texto ? JSON.parse(texto) : null; } catch { corpo = texto; }
      if (!r.ok) {
        const c = (corpo ?? {}) as { message?: string; code?: string };
        throw new ErroBanco(r.status, c.code ?? String(r.status), c.message ?? String(texto).slice(0, 200));
      }
      return corpo as T;
    },
    async usuario(tokenUsuario: string): Promise<Usuario | null> {
      const r = await fetchFn(`${base}/auth/v1/user`, {
        headers: { apikey: cfg.anonKey, Authorization: `Bearer ${tokenUsuario}` },
      });
      if (!r.ok) return null;
      const u = await r.json();
      return u?.id ? { id: u.id, email: u.email } : null;
    },
  };
}
