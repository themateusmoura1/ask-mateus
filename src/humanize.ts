/**
 * The humanizer pass. Every reply the model writes goes through it before the
 * visitor sees it. Two parts, both plain code, in English and in Portuguese:
 *
 * - tidy() fixes what can be fixed safely without a model: dashes, a staged
 *   opener, a sign-off, exclamation marks, stray formatting.
 * - tells() lists what is left that reads as machine-written. When it finds
 *   something, the caller asks the model for one rewrite and checks it again.
 */

/** A pattern on whole words. JavaScript's \b does not know accented letters, so the edges are checked by hand. */
const words = (pattern: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, "iu");

const OPENER =
  /^\s*(?:(?:that'?s )?(?:a )?(?:great|good|excellent|interesting|fantastic) question|certainly|absolutely|of course|sure(?: thing)?|happy to help|glad you asked)\s*[!.,:]+\s*/i;
const SIGN_OFF =
  /\s*(?:let me know if[^.!?]*|i hope (?:this|that) helps[^.!?]*|feel free to (?:ask|reach)[^.!?]*|is there anything else[^.!?]*|happy to (?:share|tell you) more[^.!?]*)[.!?]*\s*$/i;

const OPENER_PT =
  /^\s*(?:(?:(?:essa )?é )?(?:uma )?(?:ótima|óptima|boa|excelente|interessante) (?:pergunta|questão)|claro(?: que sim)?|com certeza|certamente|sem dúvida|com todo o gosto|ainda bem que pergunt\p{L}+)\s*[!.,:]+\s*/iu;
const SIGN_OFF_PT =
  /\s*(?:se (?:tiver|precisar de|quiser|houver) (?:mais |alguma |outra |outras |qualquer )?(?:dúvidas?|perguntas?|questões|questão|ajuda|informações|informação|saber mais)[^.!?]*|espero (?:que (?:isto|isso) ajude|ter ajudado)[^.!?]*|não hesite em[^.!?]*|(?:estou|fico) (?:à|ao) (?:sua |seu )?(?:disposição|dispor)[^.!?]*|diga-me se[^.!?]*|posso ajudar (?:com|em) mais alguma coisa[^.!?]*)[.!?]*\s*$/iu;

/** Enough of the commonest Portuguese words to tell the reply is in Portuguese. */
const PT_WORDS = /(?<![\p{L}])(?:não|que|uma|para|com|dos|das|pelo|pela|também|é|foi|são|ele|ela)(?![\p{L}])/giu;
export function isPortuguese(text: string): boolean {
  return /[ãõ]/i.test(text) || (text.match(PT_WORDS)?.length ?? 0) >= 2;
}

export interface Tidied {
  text: string;
  /** What was changed, in words for the trace. */
  fixed: string[];
}

export function tidy(input: string): Tidied {
  const fixed: string[] = [];
  let text = input;
  const swap = (pattern: RegExp, to: string, what: string) => {
    const next = text.replace(pattern, to);
    if (next !== text) fixed.push(what);
    text = next;
  };

  swap(/\*\*|__|^#{1,6}\s+|`/gm, "", "formatting");
  swap(/(\d)\s*[–—]\s*(\d)/g, isPortuguese(input) ? "$1 a $2" : "$1 to $2", "dashes");
  swap(/\s*[—–]\s*|\s+--\s+/g, ", ", "dashes");
  swap(OPENER, "", "a staged opener");
  swap(OPENER_PT, "", "a staged opener");
  swap(SIGN_OFF, "", "a sign-off");
  swap(SIGN_OFF_PT, "", "a sign-off");
  swap(/!+/g, ".", "exclamation marks");
  text = text.replace(/,\s*([.,])/g, "$1").replace(/\.{2,}/g, ".").replace(/[ \t]{2,}/g, " ").trim();
  if (text && /^[a-zà-ÿ]/.test(text)) text = text[0].toUpperCase() + text.slice(1);
  return { text, fixed: [...new Set(fixed)] };
}

const TELLS: [RegExp, string][] = [
  [/\bnot (?:just|only|merely|simply)\b/i, "a not-just contrast"],
  [/\bit(?:'s| is|’s) not\b[^.]{1,60}[,;]\s*it(?:'s| is|’s)\b/i, "a not-X-but-Y contrast"],
  [/\b(?:at its core|the real question|what really matters|in today'?s|when it comes to|it'?s worth noting|it is worth noting|here'?s the thing)\b/i, "a stock phrase"],
  [/\b(?:testament|pivotal|delve|tapestry|showcas\w+|underscor\w+|leverag\w+|seamless\w*|cutting[- ]edge|world[- ]class|game[- ]chang\w+|passionate|robust|landscape|spearhead\w*|meticulous\w*|innovative|impressive)\b/i, "an inflated word"],
  [/\bplays? an? (?:key|crucial|vital|pivotal|important) role\b/i, "inflated importance"],
  [/\b(?:could|might|may) (?:potentially|possibly|arguably)\b/i, "stacked hedges"],
  [/[—–]/, "a dash"],

  // The same habits in Portuguese.
  [words("não (?:é |são |foi |se trata )?(?:só|apenas|somente|simplesmente|meramente)"), "a not-just contrast"],
  [words("não (?:é|são|foi|se trata de)[^.]{1,60}[,;:]\\s*(?:é|são|foi|mas sim|trata-se)"), "a not-X-but-Y contrast"],
  [words("mais do que [^.,]{1,40}, (?:é|são|foi)"), "a not-X-but-Y contrast"],
  [
    words(
      "no fundo|a verdadeira questão|o que realmente importa|o que verdadeiramente importa|no mundo de hoje|nos dias de hoje|quando se trata de|vale a pena (?:notar|referir|salientar|destacar|mencionar)|é importante (?:notar|referir|salientar|destacar|mencionar)|importa (?:notar|referir|salientar|destacar)|a verdade é que",
    ),
    "a stock phrase",
  ],
  [
    words(
      "testemunho|robust[oa]s?|inovador(?:a|es|as)?|impressionantes?|apaixonad[oa]s?|de ponta|de classe mundial|de excelência|revolucionári[oa]s?|alavanc\\p{L}+|potenci(?:ar|a|am|ou|ando)|destac(?:a|am|ou)-se|salient\\p{L}+|sublinh\\p{L}+|panorama|jornada|transformador(?:a|es|as)?|meticulos[oa]s?|mergulh\\p{L}+",
    ),
    "an inflated word",
  ],
  [words("(?:desempenh\\p{L}+|tem|têm|teve) um papel (?:fundamental|crucial|vital|essencial|importante|chave|central|decisivo)"), "inflated importance"],
  [words("(?:pode|podem|poderá|poderão|poderia|poderiam) (?:potencialmente|eventualmente|possivelmente)"), "stacked hedges"],
];

/** "Crucial" is spelled the same in both languages. It counts in English only: in Portuguese it is an everyday word, like "fundamental". */
const CRUCIAL = /\bcrucial\b/i;

export function tells(text: string): string[] {
  const found = TELLS.filter(([pattern]) => pattern.test(text)).map(([, what]) => what);
  if (CRUCIAL.test(text) && !isPortuguese(text)) found.push("an inflated word");
  return [...new Set(found)];
}

/** What tidy() and tells() found, named in Portuguese for the trace of a Portuguese visitor. */
const FOUND_PT: Record<string, string> = {
  formatting: "formatação",
  dashes: "travessões",
  "a staged opener": "uma abertura ensaiada",
  "a sign-off": "uma despedida",
  "exclamation marks": "pontos de exclamação",
  "a not-just contrast": 'um contraste "não só"',
  "a not-X-but-Y contrast": 'um contraste "não é X, é Y"',
  "a stock phrase": "uma frase feita",
  "an inflated word": "uma palavra empolada",
  "inflated importance": "importância empolada",
  "stacked hedges": "ressalvas a mais",
  "a dash": "um travessão",
};
export const foundInPortuguese = (what: string): string => FOUND_PT[what] ?? what;

/** A rewrite may reword. It may not add a number the first version did not have, or grow much. */
export function safeRewrite(before: string, after: string): boolean {
  if (!after.trim()) return false;
  if (after.length > Math.max(before.length * 1.25, before.length + 60)) return false;
  const numbers = (s: string) => new Set(s.match(/\d+(?:[.,]\d+)?/g) ?? []);
  const had = numbers(before);
  for (const n of numbers(after)) if (!had.has(n)) return false;
  return true;
}
