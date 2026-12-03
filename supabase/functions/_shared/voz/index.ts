// Síntese de voz para o áudio das aulas. Dois provedores, escolhidos por TTS_PROVEDOR:
//   google (padrão): Google Cloud Text-to-Speech, chave em TTS_API_KEY; vozes pt-BR Neural2 A, B e C.
//   openai: OpenAI Audio Speech, chave em TTS_API_KEY; modelo em TTS_MODELO.
// TTS_VOZES (opcional) troca as vozes: {"a":"pt-BR-Neural2-A","b":"pt-BR-Neural2-B","c":"pt-BR-Neural2-C"}.

export interface Voz { voz: string; nome: string; id: string }
export interface Sintetizador { vozes: Voz[]; sintetizar(texto: string, voz: Voz): Promise<Uint8Array> }

export class ErroVoz extends Error {
  constructor(public codigo: string, mensagem: string) { super(mensagem); }
}

const NOMES: Record<string, string> = { a: "Ana", b: "Bruno", c: "Carla" };

/** Markdown simples da aula ("## título", "- item") vira texto corrido para leitura em voz alta. */
export function textoParaFala(titulo: string, texto: string): string {
  const linhas = String(texto || "").split(/\n/).map((l) => l.trim());
  const partes: string[] = [];
  if (titulo) partes.push(`${titulo.replace(/\s+/g, " ").trim()}.`);
  for (const l of linhas) {
    if (!l) continue;
    let t = l.replace(/^##\s+/, "").replace(/^-\s+/, "").replace(/\*\*|__|`/g, "").replace(/\s+/g, " ").trim();
    if (!t) continue;
    if (!/[.!?:…]$/.test(t)) t += ".";
    partes.push(t);
  }
  return partes.join("\n");
}

/** Divide o texto em pedaços de até `max` bytes, quebrando em linhas e, se preciso, em frases. */
export function dividir(texto: string, max = 4500): string[] {
  const enc = new TextEncoder();
  const tam = (s: string) => enc.encode(s).length;
  const pedacos: string[] = [];
  let atual = "";
  const unidades = texto.split(/\n/).flatMap((l) => tam(l) <= max ? [l] : l.split(/(?<=[.!?])\s+/));
  for (const u0 of unidades) {
    let u = u0;
    while (tam(u) > max) { pedacos.push(u.slice(0, Math.floor(max / 3))); u = u.slice(Math.floor(max / 3)); }
    const junto = atual ? atual + "\n" + u : u;
    if (tam(junto) > max) { if (atual) pedacos.push(atual); atual = u; } else atual = junto;
  }
  if (atual) pedacos.push(atual);
  return pedacos;
}

function base64ParaBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function juntar(partes: Uint8Array[]): Uint8Array {
  const total = partes.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let i = 0;
  for (const p of partes) { out.set(p, i); i += p.length; }
  return out;
}

export function obterSintetizador(env: (k: string) => string | undefined, fetchFn: typeof fetch = fetch): Sintetizador | null {
  const chave = (env("TTS_API_KEY") ?? "").trim();
  if (!chave) return null;
  const provedor = (env("TTS_PROVEDOR") ?? "google").trim().toLowerCase();
  let ids: Record<string, string>;
  try { ids = JSON.parse(env("TTS_VOZES") ?? "null") ?? {}; } catch { ids = {}; }
  const padrao = provedor === "openai" ? { a: "nova", b: "onyx", c: "shimmer" } : { a: "pt-BR-Neural2-A", b: "pt-BR-Neural2-B", c: "pt-BR-Neural2-C" };
  const vozes: Voz[] = (["a", "b", "c"] as const).map((v) => ({ voz: v, nome: NOMES[v], id: ids[v] || padrao[v] }));

  if (provedor === "openai") {
    const modelo = env("TTS_MODELO") ?? "gpt-4o-mini-tts";
    return {
      vozes,
      async sintetizar(texto, voz) {
        const partes: Uint8Array[] = [];
        for (const p of dividir(texto, 4000)) {
          const r = await fetchFn("https://api.openai.com/v1/audio/speech", {
            method: "POST", headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
            body: JSON.stringify({ model: modelo, voice: voz.id, input: p, response_format: "mp3", instructions: "Fale em português do Brasil, em tom calmo e didático." }),
          });
          if (!r.ok) throw new ErroVoz("erro_voz", `OpenAI ${r.status}: ${(await r.text()).slice(0, 160)}`);
          partes.push(new Uint8Array(await r.arrayBuffer()));
        }
        return juntar(partes);
      },
    };
  }

  return {
    vozes,
    async sintetizar(texto, voz) {
      const partes: Uint8Array[] = [];
      for (const p of dividir(texto, 4500)) {
        const r = await fetchFn(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${encodeURIComponent(chave)}`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ input: { text: p }, voice: { languageCode: "pt-BR", name: voz.id }, audioConfig: { audioEncoding: "MP3", speakingRate: 1.0 } }),
        });
        if (!r.ok) throw new ErroVoz("erro_voz", `Google TTS ${r.status}: ${(await r.text()).slice(0, 160)}`);
        const j = await r.json();
        if (!j?.audioContent) throw new ErroVoz("erro_voz", "Google TTS sem áudio na resposta");
        partes.push(base64ParaBytes(j.audioContent));
      }
      return juntar(partes);
    },
  };
}
