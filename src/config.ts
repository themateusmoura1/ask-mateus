import { hasClaude, hasElevenLabs, hasOpenAI, speaksAnswers } from "./providers";
import type { Env, Lang, Site } from "./types";

function num(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && value !== undefined && value !== "" ? n : fallback;
}

export function settings(env: Env) {
  return {
    model: env.MODEL || "claude-opus-5-5",
    priceInput: num(env.PRICE_INPUT_PER_MTOK, 4),
    priceOutput: num(env.PRICE_OUTPUT_PER_MTOK, 20),
    dailySpendCapUsd: num(env.DAILY_SPEND_CAP_USD, 2),
    visitorDailyMessages: num(env.VISITOR_DAILY_MESSAGES, 20),
    visitorDailyContactRequests: num(env.VISITOR_DAILY_CONTACT_REQUESTS, 3),
    visitorDailyWrongCodes: num(env.VISITOR_DAILY_WRONG_CODES, 8),
    maxMessageChars: num(env.MAX_MESSAGE_CHARS, 500),
    sessionDays: num(env.SESSION_DAYS, 7),
    retentionDays: Math.max(1, num(env.LOG_RETENTION_DAYS, 90)),
    dailyVoiceChars: num(env.DAILY_VOICE_CHARS, 20000),
    live: hasClaude(env),
    // ElevenLabs speaks the answers when it is set up, then OpenAI. Without either, the browser's own voice is used.
    speaks: speaksAnswers(env),
    voice: speaksAnswers(env) && (hasElevenLabs(env) || hasOpenAI(env)),
    voiceProvider: (hasElevenLabs(env) ? "elevenlabs" : "openai") as "elevenlabs" | "openai",
    elevenVoice: env.ELEVENLABS_VOICE_ID || "",
    elevenVoicePt: env.ELEVENLABS_VOICE_ID_PT || env.ELEVENLABS_VOICE_ID || "",
    elevenModel: env.ELEVENLABS_MODEL || "eleven_multilingual_v2",
    elevenModelPt: env.ELEVENLABS_MODEL_PT || env.ELEVENLABS_MODEL || "eleven_multilingual_v2",
    ttsModel: env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts",
    ttsVoice: env.OPENAI_TTS_VOICE || "cedar",
    ttsInstructions: (env.OPENAI_TTS_INSTRUCTIONS || "").trim(),
  };
}

/**
 * The site's own wording. The model never writes these, so a prompt cannot
 * change them. "unknown" and "off_limits" are small pools, so a visitor who
 * hits them twice does not read the same sentence twice.
 */
/** The lines the site says in its own words. */
export interface FixedWords {
  unknown: string[];
  off_limits: string[];
  contact: string;
  visitorLimit: string;
  budgetLimit: string;
  tooLong: string;
  broken: string;
  contactSaved: string;
}

export function fixed(site: Site, lang: Lang = "en"): FixedWords {
  const { firstName: name, pronoun } = site;
  if (lang === "pt") return fixedPt(site);
  return {
    unknown: [
      `I'm not sure about that one. ${name} is the right person to ask, and "Talk to the real ${name}" below reaches ${pronoun}.`,
      `I don't know that, and I'd rather not guess. Ask ${name} directly with the button below.`,
      `That hasn't come up in what ${name} told me. You can ask ${pronoun} yourself with the button below.`,
      `I can't say for sure, so I won't make something up. ${name} can answer that one. The button below reaches ${pronoun}.`,
      `I don't have an answer to that yet. Send it to ${name} with the button below and you'll get a real one.`,
    ],
    off_limits: [
      `That's one I stay out of. Ask me about ${name}'s work and I can help.`,
      `I'll pass on that one. I'm here for questions about ${name}'s work and how it was built.`,
      `I can't help with that here. Try me on ${name}'s projects, agents or career.`,
      `I keep to ${name}'s work, so I'll leave that alone. What would you like to know about the work?`,
    ],
    contact: `To reach ${name}, leave your name, email and reason below and you'll get a reply by email. I can't book or promise anything myself.`,
    visitorLimit: `That's the message limit for today. It resets tomorrow, or you can reach ${name} with "Talk to the real ${name}".`,
    budgetLimit: `I've used up today's budget, so I'm off until tomorrow. You can still leave ${name} a request below.`,
    tooLong: "That's too long for me. Can you ask it in a sentence or two?",
    broken: `Something broke on my side. Try again in a minute, or leave ${name} a request below.`,
    contactSaved: `Got it. ${name} reads every request and replies by email. Nothing is sent automatically.`,
  };
}

/**
 * In Portuguese from Portugal a first name takes an article: "o Rui", "do Rui",
 * "ao Rui", "pelo Rui". Which one follows the site's pronoun. With "them"
 * the name stays bare, which is also correct.
 */
export function ptName(site: { firstName: string; pronoun: string }) {
  const name = site.firstName;
  if (site.pronoun === "him") return { o: `o ${name}`, O: `O ${name}`, de: `do ${name}`, a: `ao ${name}`, por: `pelo ${name}` };
  if (site.pronoun === "her") return { o: `a ${name}`, O: `A ${name}`, de: `da ${name}`, a: `à ${name}`, por: `pela ${name}` };
  return { o: name, O: name, de: `de ${name}`, a: `a ${name}`, por: `por ${name}` };
}

/** The same wording in Portuguese from Portugal. The button it points to is "Falar diretamente com". */
function fixedPt(site: Site): FixedWords {
  const n = ptName(site);
  return {
    unknown: [
      `Não tenho a certeza sobre isso. ${n.O} é a pessoa certa para responder, e o botão "Falar diretamente com ${n.o}" abaixo serve para isso.`,
      `Não sei, e prefiro não adivinhar. Pergunte diretamente ${n.a} com o botão abaixo.`,
      `Isso não aparece no que ${n.o} me contou. Pode perguntar diretamente com o botão abaixo.`,
      `Não sei ao certo, por isso não vou inventar. ${n.O} pode responder a essa pergunta. O botão abaixo serve para isso.`,
      `Ainda não tenho resposta para isso. Envie a pergunta ${n.a} com o botão abaixo e recebe uma resposta a sério.`,
    ],
    off_limits: [
      `Nesse assunto não entro. Pergunte-me sobre o trabalho ${n.de} e posso ajudar.`,
      `Essa fica de fora. Estou aqui para perguntas sobre o trabalho ${n.de} e como foi feito.`,
      `Aqui não posso ajudar com isso. Experimente perguntar pelos projetos, pelos agentes ou pelo percurso ${n.de}.`,
      `Fico pelo trabalho ${n.de}, por isso deixo essa de lado. O que quer saber sobre o trabalho?`,
    ],
    contact: `Para falar com ${n.o}, deixe abaixo o seu nome, email e motivo, e recebe resposta por email. Eu não posso marcar nem prometer nada.`,
    visitorLimit: `Chegou ao limite de mensagens de hoje. Recomeça amanhã, ou pode usar "Falar diretamente com ${n.o}".`,
    budgetLimit: `Já gastei o orçamento de hoje, por isso só volto amanhã. Pode na mesma deixar um pedido ${n.a} abaixo.`,
    tooLong: "Isso é demasiado longo para mim. Consegue perguntar numa ou duas frases?",
    broken: `Algo falhou do meu lado. Tente outra vez daqui a um minuto, ou deixe um pedido ${n.a} abaixo.`,
    contactSaved: `Recebido. ${n.O} lê todos os pedidos e responde por email. Nada é enviado automaticamente.`,
  };
}

/** The page says which language it is in with the x-lang header. Anything else is English. */
export function langOf(request: Request): Lang {
  return request.headers.get("x-lang") === "pt" ? "pt" : "en";
}

/** Picks one line from a pool. Tests pass their own picker. */
export type Pick = (pool: string[]) => string;
export const anyOf: Pick = (pool) => pool[Math.floor(Math.random() * pool.length)];

/** True on a developer's own machine, where missing secrets get a fallback. */
export function isLocal(request: Request): boolean {
  const host = new URL(request.url).hostname;
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
}
