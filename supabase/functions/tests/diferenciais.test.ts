// Testes das funções novas: gerar-audio (voz das aulas) e diagnostico-ia (plano escrito pela IA).
import { igual, verdade } from "./apoio.ts";
import { dividir, obterSintetizador, textoParaFala } from "../_shared/voz/index.ts";
import { criarHandlerAudio } from "../gerar-audio/handler.ts";
import { criarHandlerDiagnostico, montarPedido } from "../diagnostico-ia/handler.ts";
import { Banco } from "../_shared/supabase.ts";

const AULA = "d0000000-0000-4000-8000-000000000102";
const TEXTO = "A diária não é só o que você quer ganhar.\n\n## A conta\nDiária mínima = (quanto quero ganhar + custos) ÷ dias cobrados\n- Transporte e combustível\n- Desgaste de ferramenta";

function req(corpo: unknown, token = "tok-admin", metodo = "POST") {
  return new Request("https://x/functions/v1/f", { method: metodo, headers: { authorization: `Bearer ${token}`, origin: "https://xcix-xcix.github.io", "content-type": "application/json" }, body: metodo === "POST" ? JSON.stringify(corpo) : undefined });
}

function bancoAudio() {
  const rpcs: { fn: string; args: any; token?: string }[] = [];
  const banco: Banco = {
    async usuario() { return null; },
    async rpc<T>(fn: string, args: Record<string, unknown>, token?: string): Promise<T> {
      rpcs.push({ fn, args, token });
      if (fn === "e_admin") return (token === "tok-admin") as T;
      if (fn === "admin_produtos") return { produtos: [{ aulas: [{ id: AULA, titulo: "Quanto a sua diária precisa valer", texto: TEXTO }, { id: "d0000000-0000-4000-8000-000000000199", titulo: "Vazia", texto: "" }] }] } as T;
      if (fn === "admin_salvar_audios") return null as T;
      throw new Error("rpc inesperada " + fn);
    },
  };
  return { banco, rpcs };
}

const vozFalsa = {
  vozes: [{ voz: "a", nome: "Ana", id: "A" }, { voz: "b", nome: "Bruno", id: "B" }, { voz: "c", nome: "Carla", id: "C" }],
  feitas: [] as string[],
  async sintetizar(texto: string, v: { id: string }) { this.feitas.push(v.id); return new TextEncoder().encode("MP3:" + v.id + ":" + texto.length); },
};

Deno.test("textoParaFala tira a marcação e fecha as frases", () => {
  const t = textoParaFala("Quanto a sua diária precisa valer", TEXTO);
  verdade(t.startsWith("Quanto a sua diária precisa valer."), t);
  verdade(!t.includes("##") && !t.includes("- "), t);
  verdade(t.includes("A conta.") && t.includes("Transporte e combustível."), t);
});

Deno.test("dividir respeita o limite de bytes do provedor", () => {
  const longo = Array.from({ length: 400 }, (_, i) => `Frase número ${i} com acentuação é ção.`).join(" ");
  const p = dividir(longo, 1000);
  verdade(p.length > 5, "devia quebrar");
  verdade(p.every((x) => new TextEncoder().encode(x).length <= 1000), "pedaço grande demais");
  igual(p.join(" ").replace(/\s+/g, " "), longo.replace(/\s+/g, " "), "não pode perder texto");
});

Deno.test("sintetizador fica desligado sem chave e usa as vozes Neural2 do Google por padrão", () => {
  igual(obterSintetizador(() => undefined), null);
  const s = obterSintetizador((k) => k === "TTS_API_KEY" ? "x" : undefined)!;
  igual(s.vozes.map((v) => v.id), ["pt-BR-Neural2-A", "pt-BR-Neural2-B", "pt-BR-Neural2-C"]);
  const o = obterSintetizador((k) => ({ TTS_API_KEY: "x", TTS_PROVEDOR: "openai" } as Record<string, string>)[k])!;
  igual(o.vozes.map((v) => v.id), ["nova", "onyx", "shimmer"]);
});

Deno.test("Google TTS: junta os pedaços e manda pt-BR", async () => {
  const chamadas: any[] = [];
  const f: typeof fetch = async (_u, init) => { chamadas.push(JSON.parse(String(init!.body))); return new Response(JSON.stringify({ audioContent: btoa("abc") }), { status: 200 }); };
  const s = obterSintetizador((k) => k === "TTS_API_KEY" ? "x" : undefined, f)!;
  const bytes = await s.sintetizar("Olá.\n" + "a".repeat(5000), s.vozes[1]);
  verdade(chamadas.length >= 2, "devia dividir em mais de um pedido");
  igual(chamadas[0].voice, { languageCode: "pt-BR", name: "pt-BR-Neural2-B" });
  igual(bytes.length, 3 * chamadas.length);
});

Deno.test("gerar-audio: só o fundador", async () => {
  const { banco } = bancoAudio();
  const h = criarHandlerAudio({ banco, voz: vozFalsa as any, armazenamento: { async enviar() {} }, origens: ["https://xcix-xcix.github.io"] });
  igual((await h(req({ aula_id: AULA }, "tok-aluno"))).status, 403);
  igual((await h(req({ aula_id: AULA }, ""))).status, 401);
});

Deno.test("gerar-audio: sem chave de voz avisa em vez de quebrar", async () => {
  const { banco } = bancoAudio();
  const h = criarHandlerAudio({ banco, voz: null, armazenamento: { async enviar() {} }, origens: ["*"] });
  const r = await h(req({ aula_id: AULA }));
  igual(r.status, 503); igual((await r.json()).erro, "sem_chave_voz");
});

Deno.test("gerar-audio: aula sem texto e id inválido", async () => {
  const { banco } = bancoAudio();
  const h = criarHandlerAudio({ banco, voz: vozFalsa as any, armazenamento: { async enviar() {} }, origens: ["*"] });
  igual((await (await h(req({ aula_id: "d0000000-0000-4000-8000-000000000199" }))).json()).erro, "aula_sem_texto");
  igual((await h(req({ aula_id: "../../x" }))).status, 400);
});

Deno.test("gerar-audio: 3 vozes enviadas ao Storage e gravadas na aula", async () => {
  const { banco, rpcs } = bancoAudio();
  const enviados: string[] = [];
  vozFalsa.feitas = [];
  const h = criarHandlerAudio({ banco, voz: vozFalsa as any, armazenamento: { async enviar(c, b, t) { enviados.push(c); verdade(b.length > 0 && t === "audio/mpeg"); } }, origens: ["*"] });
  const r = await h(req({ aula_id: AULA }));
  igual(r.status, 200);
  const j = await r.json();
  igual(j.audios.map((a: any) => a.voz), ["a", "b", "c"]);
  verdade(enviados.every((c) => new RegExp(`^audios/${AULA}/[abc]-\\d+\\.mp3$`).test(c)), JSON.stringify(enviados));
  const salvo = rpcs.find((x) => x.fn === "admin_salvar_audios")!;
  igual(salvo.token, "tok-admin"); igual(salvo.args.p_aula, AULA); igual(salvo.args.p_audios.length, 3);
  verdade(j.audios[0].duracao_s > 0);
});

Deno.test("diagnostico-ia: desligado sem chave", async () => {
  const h = criarHandlerDiagnostico({ chave: null, modelo: "m", origens: ["*"] });
  igual((await h(req({ respostas: {}, cursos: [] }))).status, 404);
});

Deno.test("diagnostico-ia: recusa respostas fora da lista", async () => {
  igual(montarPedido({ perfil: "hacker", objetivo: "cobrar-melhor" }, [{ titulo: "x", tipo: "y" }]), null);
  const h = criarHandlerDiagnostico({ chave: "k", modelo: "m", origens: ["*"], fetchFn: async () => { throw new Error("não devia chamar"); } });
  igual((await h(req({ respostas: { perfil: "x", objetivo: "y" }, cursos: [{ titulo: "a", tipo: "b" }] }))).status, 400);
});

Deno.test("diagnostico-ia: chama o Claude com o modelo e devolve o plano", async () => {
  let pedido: any = null, cab: Headers | null = null;
  const f: typeof fetch = async (u, init) => {
    igual(String(u), "https://api.anthropic.com/v1/messages");
    pedido = JSON.parse(String(init!.body)); cab = new Headers(init!.headers);
    return new Response(JSON.stringify({ content: [{ type: "text", text: "Você já orça bem.\n- Faça o **minicurso** Como orçar\n- Teste\n- Revise" }] }), { status: 200 });
  };
  const h = criarHandlerDiagnostico({ chave: "k", modelo: "claude-haiku-5-5", origens: ["*"], fetchFn: f });
  const r = await h(req({ respostas: { perfil: "pedreiro-pintor", objetivo: "cobrar-melhor", experiencia: "10+", trabalho: "autonomo", uf: "RS" }, cursos: [{ titulo: "Como orçar e cobrar", tipo: "minicurso" }] }));
  igual(r.status, 200);
  const j = await r.json();
  verdade(!j.plano.includes("**"), "negrito devia sair");
  igual(pedido.model, "claude-haiku-5-5");
  verdade(pedido.messages[0].content.includes("pedreiro ou pintor") && pedido.messages[0].content.includes("Como orçar e cobrar"));
  igual(cab!.get("x-api-key"), "k");
});
