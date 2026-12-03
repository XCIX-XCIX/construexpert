// Plano escrito pela IA para o diagnóstico de entrada. Desligado sem ANTHROPIC_API_KEY (responde 404 e o site
// mostra só a recomendação por regras). Recebe as respostas e os cursos que as regras já escolheram:
// a IA só explica a ordem e dá 3 passos práticos, sem inventar cursos.
import { cabecalhosCors, json } from "../_shared/http.ts";

export interface DepsDiagnostico {
  chave: string | null;
  modelo: string;
  origens: string[];
  fetchFn?: typeof fetch;
}

const PERFIS: Record<string, string> = {
  "pedreiro-pintor": "pedreiro ou pintor", "eletricista-encanador": "eletricista ou encanador", "mestre-obras": "mestre de obras ou empreiteiro",
  "engenheiro-arquiteto": "engenheiro ou arquiteto", "loja-industria": "loja ou indústria de materiais", "outro": "profissional da construção",
};
const OBJETIVOS: Record<string, string> = {
  "cobrar-melhor": "cobrar melhor e não ter prejuízo", "mais-clientes": "conseguir mais clientes", "seguranca": "trabalhar com segurança",
  "ler-projeto": "ler planta e projeto", "gestao-obra": "organizar a obra", "tecnica": "melhorar a técnica de execução",
};
const EXPERIENCIA: Record<string, string> = { "ate-2": "até 2 anos", "2-10": "de 2 a 10 anos", "10+": "mais de 10 anos" };
const TRABALHO: Record<string, string> = { autonomo: "por conta própria", empregado: "empregado", empresa: "com empresa ou equipe" };

export function montarPedido(respostas: Record<string, unknown>, cursos: { titulo: string; tipo: string }[]): string | null {
  const perfil = PERFIS[String(respostas?.perfil ?? "")];
  const objetivo = OBJETIVOS[String(respostas?.objetivo ?? "")];
  if (!perfil || !objetivo) return null;
  const exp = EXPERIENCIA[String(respostas?.experiencia ?? "")] ?? "não informado";
  const trab = TRABALHO[String(respostas?.trabalho ?? "")] ?? "não informado";
  const uf = /^[A-Z]{2}$/.test(String(respostas?.uf ?? "")) ? String(respostas.uf) : "não informado";
  const lista = cursos.slice(0, 3).map((c, i) => `${i + 1}. ${String(c.titulo).slice(0, 120)} (${String(c.tipo).slice(0, 20)})`).join("\n");
  return `Perfil: ${perfil}. Experiência: ${exp}. Trabalha: ${trab}. Estado: ${uf}. Quer: ${objetivo}.
Cursos já escolhidos para esta pessoa, nesta ordem:
${lista}

Escreva um plano curto para esta pessoa começar na Escola ConstruExpert.`;
}

const SISTEMA = `Você é o orientador da Escola ConstruExpert, escola online para profissionais da construção civil no Brasil.
Escreva em português do Brasil, direto, para alguém que lê no celular. Use exatamente este formato:
uma frase de abertura que mostre que você entendeu a situação da pessoa;
depois 3 linhas que começam com "- ", cada uma um passo prático desta semana, citando os cursos da lista pelo nome quando fizer sentido.
No máximo 110 palavras no total. Não cite cursos fora da lista, não prometa renda, emprego ou certificação oficial,
não use emojis nem negrito, não faça perguntas.`;

export function criarHandlerDiagnostico(deps: DepsDiagnostico) {
  const f = deps.fetchFn ?? fetch;
  return async (req: Request): Promise<Response> => {
    const cors = cabecalhosCors(req, deps.origens);
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (req.method !== "POST") return json({ erro: "metodo_nao_permitido" }, 405, cors);
    if (!deps.chave) return json({ erro: "desligado" }, 404, cors);
    const corpo = await req.json().catch(() => null);
    if (!corpo || JSON.stringify(corpo).length > 3000) return json({ erro: "pedido_invalido" }, 400, cors);
    const cursos = Array.isArray(corpo.cursos) ? corpo.cursos.filter((c: any) => c && typeof c.titulo === "string") : [];
    const pedido = montarPedido(corpo.respostas ?? {}, cursos);
    if (!pedido || !cursos.length) return json({ erro: "pedido_invalido" }, 400, cors);
    try {
      const r = await f("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": deps.chave, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model: deps.modelo, max_tokens: 400, system: SISTEMA, messages: [{ role: "user", content: pedido }] }),
      });
      if (!r.ok) { console.error("[diagnostico-ia] anthropic", r.status, (await r.text()).slice(0, 200)); return json({ erro: "ia_indisponivel" }, 502, cors); }
      const j = await r.json();
      const texto = (j?.content ?? []).filter((b: any) => b?.type === "text").map((b: any) => b.text).join("\n").trim();
      if (!texto) return json({ erro: "ia_indisponivel" }, 502, cors);
      return json({ plano: texto.replace(/\*\*/g, "").slice(0, 1200) }, 200, cors);
    } catch (e) {
      console.error("[diagnostico-ia]", e);
      return json({ erro: "ia_indisponivel" }, 502, cors);
    }
  };
}
