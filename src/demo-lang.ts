import type { Route } from "./demo-model";
import type { Lang } from "./types";

/**
 * A demo file can carry its text in Portuguese under "pt", in the same shape
 * as the file itself. For a Portuguese visitor that text is laid over the
 * English, and the demo is marked so its engine writes its own lines in
 * Portuguese too. Anything "pt" leaves out stays in English.
 */
export function inLanguage<T extends object>(demo: T, lang: Lang): T {
  const pt = (demo as { pt?: unknown }).pt;
  if (lang !== "pt") return demo;
  return { ...(isObject(pt) ? (overlay(demo, pt) as T) : demo), lang: "pt" };
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** Lists are matched by "id" where the items have one, and by position otherwise. */
function overlay(base: unknown, over: unknown): unknown {
  if (Array.isArray(base) && Array.isArray(over)) {
    return base.map((item, index) => {
      const id = isObject(item) ? item.id : undefined;
      const match = id === undefined ? over[index] : over.find((o) => isObject(o) && o.id === id);
      return match === undefined ? item : overlay(item, match);
    });
  }
  if (isObject(base) && isObject(over)) {
    const out: Record<string, unknown> = { ...base };
    for (const [key, value] of Object.entries(over)) if (key !== "id") out[key] = key in base ? overlay(base[key], value) : value;
    return out;
  }
  // Only text is replaced. A number or a flag in "pt" never changes how the demo runs.
  return typeof base === "string" && typeof over === "string" ? over : base;
}

/** Picks the line for the visitor's language. */
export const say = (lang: Lang | undefined, en: string, pt: string) => (lang === "pt" ? pt : en);

/** The one line about a model call, for the trace. */
export function routeNote(route: Route, lang: Lang | undefined): string {
  const note = route.note || "No model call was needed.";
  if (lang !== "pt") return note;
  if (!route.note) return "Não foi precisa nenhuma chamada ao modelo.";
  if (/^Stub mode/.test(note)) return `Modo de teste: nenhum modelo foi chamado. Com uma chave, isto vai para ${route.model}.`;
  if (/daily budget/.test(note)) return "O orçamento diário esgotou-se, por isso nenhum modelo foi chamado.";
  if (/could not be reached/.test(note)) return "Não foi possível chegar ao modelo, por isso é mostrada a versão preparada.";
  if (/declined/.test(note)) return `${route.model} recusou, por isso é mostrada a versão preparada.`;
  if (/failed/.test(note)) return `A chamada a ${route.model} falhou, por isso é mostrada a versão preparada.`;
  if (/tokens in/.test(note)) return `${route.model}: ${route.inputTokens} tokens de entrada, ${route.outputTokens} de saída, $${(route.costMicroUsd / 1_000_000).toFixed(4).replace(".", ",")}.`;
  return note;
}
