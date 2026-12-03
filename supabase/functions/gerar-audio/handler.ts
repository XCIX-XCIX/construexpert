// Gera o áudio de uma aula nas 3 vozes a partir do texto e grava no bucket privado "conteudo".
// Só para o fundador (confere e_admin com o token de quem chamou). Grava a lista com admin_salvar_audios,
// que também valida os caminhos.
import { cabecalhosCors, json } from "../_shared/http.ts";
import { Banco, ErroBanco } from "../_shared/supabase.ts";
import { ErroVoz, Sintetizador, textoParaFala } from "../_shared/voz/index.ts";

export interface Armazenamento { enviar(caminho: string, bytes: Uint8Array, tipo: string): Promise<void> }

export interface DepsAudio {
  banco: Banco;
  voz: Sintetizador | null;
  armazenamento: Armazenamento;
  origens: string[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface AulaAdmin { id: string; titulo: string; texto: string | null }
interface ProdutoAdmin { aulas: AulaAdmin[] }

export function criarHandlerAudio(deps: DepsAudio) {
  return async (req: Request): Promise<Response> => {
    const cors = cabecalhosCors(req, deps.origens);
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (req.method !== "POST") return json({ erro: "metodo_nao_permitido" }, 405, cors);
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s*/i, "").trim();
    if (!token) return json({ erro: "login_necessario" }, 401, cors);
    try {
      const admin = await deps.banco.rpc<boolean>("e_admin", {}, token);
      if (admin !== true) return json({ erro: "sem_permissao" }, 403, cors);
      if (!deps.voz) return json({ erro: "sem_chave_voz" }, 503, cors);
      const corpo = await req.json().catch(() => ({}));
      const aulaId = String(corpo?.aula_id ?? "");
      if (!UUID.test(aulaId)) return json({ erro: "aula_invalida" }, 400, cors);

      const d = await deps.banco.rpc<{ produtos: ProdutoAdmin[] }>("admin_produtos", {}, token);
      const aula = (d?.produtos ?? []).flatMap((p) => p.aulas ?? []).find((a) => a.id === aulaId);
      if (!aula) return json({ erro: "aula_invalida" }, 404, cors);
      const fala = textoParaFala(aula.titulo, aula.texto ?? "");
      if (fala.replace(aula.titulo, "").trim().length < 40) return json({ erro: "aula_sem_texto" }, 422, cors);

      const palavras = fala.split(/\s+/).filter(Boolean).length;
      const duracao = Math.round(palavras / 150 * 60);   // estimativa: 150 palavras por minuto
      const versao = Date.now();
      const audios = [];
      for (const v of deps.voz.vozes) {
        const bytes = await deps.voz.sintetizar(fala, v);
        const caminho = `audios/${aulaId}/${v.voz}-${versao}.mp3`;
        await deps.armazenamento.enviar(caminho, bytes, "audio/mpeg");
        audios.push({ voz: v.voz, nome: v.nome, path: caminho, duracao_s: duracao });
      }
      await deps.banco.rpc("admin_salvar_audios", { p_aula: aulaId, p_audios: audios }, token);
      return json({ ok: true, audios }, 200, cors);
    } catch (e) {
      if (e instanceof ErroVoz) { console.error("[gerar-audio]", e.message); return json({ erro: "erro_voz", detalhe: e.message.slice(0, 200) }, 502, cors); }
      if (e instanceof ErroBanco) { console.error("[gerar-audio] banco", e.status, e.codigo); return json({ erro: e.message || "erro_banco" }, e.status === 401 ? 401 : 500, cors); }
      console.error("[gerar-audio]", e);
      return json({ erro: "erro_interno" }, 500, cors);
    }
  };
}

/** Envio ao Storage com a chave de serviço (só no servidor). */
export function criarArmazenamento(cfg: { url: string; serviceKey: string; bucket: string }, fetchFn: typeof fetch = fetch): Armazenamento {
  const base = cfg.url.replace(/\/+$/, "");
  return {
    async enviar(caminho, bytes, tipo) {
      const r = await fetchFn(`${base}/storage/v1/object/${cfg.bucket}/${caminho.split("/").map(encodeURIComponent).join("/")}`, {
        method: "POST", body: new Blob([bytes as BlobPart], { type: tipo }),
        headers: { apikey: cfg.serviceKey, Authorization: `Bearer ${cfg.serviceKey}`, "Content-Type": tipo, "x-upsert": "true" },
      });
      if (!r.ok) throw new Error(`storage ${r.status}: ${(await r.text()).slice(0, 160)}`);
    },
  };
}
