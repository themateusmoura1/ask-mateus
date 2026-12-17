import Anthropic from "@anthropic-ai/sdk";
import { accessIdentity, accessOn } from "./access";
import { analyticsOn, relay } from "./analytics";
import { accessNotice, approvalEmail, createAccessRequest, decideAccess, listAccessRequests, looksAutomated, validateAccess, type AccessInput } from "./access-request";
import { fixed, settings, anyOf, langOf } from "./config";
import { createRequest, decide, emailOwner, listRequests, notify, validate, type ContactInput, type RequestState } from "./contact";
import { askData, describeData } from "./data-demo";
import { approveDraft, describeDemo, detectDemo, isPipeline, orderOf, resolveDemo, runCase, runList, runResearch, sendDraft, type DemoDraft, type DemoRun } from "./demo";
import { tierFor, tiers, writeDraft, type Route } from "./demo-model";
import { clearCookie, createCode, createLink, listCodes, readSession, redeem, redeemLink, revokeCode, sessionCookie } from "./gate";
import { chipOf, enforce } from "./guard";
import { foundInPortuguese, safeRewrite, tells, tidy } from "./humanize";
import { loadBundle } from "./kb";
import { budgetLeft, costMicroUsd, keys, recordSpend, takeOne, today, visitorId } from "./limits";
import { decideIntake, describeFlow, runFlow } from "./flow-demo";
import { decideInvoices, hasInvoiceList } from "./office-demo";
import { connect, emit, SessionRoom, type TraceStep } from "./live";
import { logEvent, readLogs, summarise } from "./log";
import { askClaude, askStub, detectAttack, gatewayBlocked, rewriteClaude } from "./model";
import { searchNotes, searchQuery, searchSettings } from "./search";
import { activeStack } from "./stack";
import { liveNote, wantsStats } from "./stats";
import type { Bundle, Deps, Env, Note, Reply, Session, Lang } from "./types";
import { rememberForSpeech, speak, voiceName } from "./voice";
import { inLanguage, routeNote, say } from "./demo-lang";

const MAX_BODY_BYTES = 8_000;
const EARLIER_QUESTIONS = 4;

function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...headers },
  });
}

function limitReply(text: string): Reply {
  return { kind: "limit", text, sources: [], openContact: true };
}

/** Browsers send Origin on POST. A page on another site cannot use this API. */
function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("Origin");
  return !origin || origin === new URL(request.url).origin;
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return null;
  try {
    const value = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Only a plain GitHub repository address is passed to the page. */
function publicRepo(url: unknown): string | undefined {
  return typeof url === "string" && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/?$/.test(url) ? url.replace(/\/$/, "") : undefined;
}

/** The repositories the owner uses. Only complete entries with a GitHub address reach the page. */
function publicRepos(repos: unknown): { name: string; text: string; url: string }[] {
  if (!Array.isArray(repos)) return [];
  return repos
    .filter((r) => r && typeof r.name === "string" && typeof r.text === "string" && typeof r.url === "string" && /^https:\/\/github\.com\/[\w.\-/]+$/.test(r.url))
    .map((r) => ({ name: r.name, text: r.text, url: r.url }));
}

// ------------------------------------------------------------------ the gate

async function enter(request: Request, env: Env, deps: Deps): Promise<Response> {
  const body = await readJson(request);
  const code = typeof body?.code === "string" ? body.code : "";
  // A personal link is a second way to enter the same code. It goes through the same limits.
  const link = typeof body?.link === "string" ? body.link : "";
  const visitor = await visitorId(request, env, deps);
  const failKey = keys.wrongCodes(today(deps), visitor);
  const cap = settings(env).visitorDailyWrongCodes;

  // Too many wrong codes today: stop checking, even if this one is right.
  if (Number(await env.STORE.get(failKey)) >= cap) {
    await logEvent(env, deps, { type: "safety", what: "wrong_code_limit" });
    return json({ error: "Too many wrong codes today. Try again tomorrow." }, 429);
  }

  const found = link ? await redeemLink(env, deps, link) : await redeem(env, deps, code);
  if (!found) {
    await takeOne(env.STORE, failKey, cap);
    // The code or link that was tried is never written anywhere.
    await logEvent(env, deps, { type: "access", ok: false, label: "unknown" });
    return json({ error: link ? "That link didn't work. Enter your access code instead." : "That code didn't work. Check it and try again." }, 401);
  }

  const cookie = await sessionCookie(request, env, deps, found.hash);
  if (!cookie) {
    await logEvent(env, deps, { type: "error", where: "gate", message: "SESSION_SECRET is not set" });
    return json({ error: "The site isn't fully set up yet." }, 503);
  }
  await logEvent(env, deps, { type: "access", ok: true, label: found.record.label, codeId: found.record.id });
  return json({ ok: true }, 200, { "set-cookie": cookie });
}

// ------------------------------------------------------------------ access requests

/**
 * Someone without a code asks for one. Nothing is granted: the request waits
 * for the owner on the admin page. Spam is dropped quietly and gets the same
 * answer as a real request, so a bot learns nothing from the reply.
 */
async function requestAccess(request: Request, env: Env, deps: Deps): Promise<Response> {
  const body = (await readJson(request)) as AccessInput | null;
  if (!body) return json({ error: "That didn't come through. Send the form again." }, 400);
  const checked = validateAccess(body);
  if (!checked.ok) return json({ error: checked.error }, 400);
  const done = { ok: true, email: checked.email };
  if (looksAutomated(body)) {
    await logEvent(env, deps, { type: "safety", what: "access_request_bot" });
    return json(done);
  }

  const visitor = await visitorId(request, env, deps);
  if (!(await takeOne(env.STORE, keys.accessRequests(today(deps), visitor), settings(env).visitorDailyContactRequests))) {
    return json({ error: "Your requests arrived. There's no need to send more." }, 429);
  }
  const saved = await createAccessRequest(env, deps, checked);
  if (!saved) {
    await logEvent(env, deps, { type: "safety", what: "access_request_queue_full" });
    return json(done);
  }
  await logEvent(env, deps, { type: "access_request", id: saved.id });
  const bundle = await loadBundle(env);
  const notice = accessNotice(saved, { title: bundle?.site.title ?? "Ask" }, `${(env.SITE_URL || new URL(request.url).origin).replace(/\/+$/, "")}/admin.html`);
  await emailOwner(env, deps, notice.subject, notice.text);
  return json(done);
}

// ------------------------------------------------------------------ chat

function outcomeOf(kind: Reply["kind"]): "answered" | "refused" | "unknown" | "contact" | "smalltalk" {
  if (kind === "answer") return "answered";
  if (kind === "off_limits" || kind === "limit") return "refused";
  return kind;
}

async function chat(request: Request, env: Env, deps: Deps, bundle: Bundle, session: Session): Promise<Response> {
  const cfg = settings(env);
  const lang = langOf(request);
  const words = fixed(bundle.site, lang);
  const who = { sid: session.sid, codeId: session.code.id, label: session.code.label };

  // Every check below is also a step in the trace. Each step is pushed to the
  // visitor's page the moment it happens, and the full list rides along with
  // the reply in case the live connection is down.
  const began = deps.now().getTime();
  const turn = crypto.randomUUID().slice(0, 8);
  const trace: TraceStep[] = [];
  const step = async (id: string, label: string, status: TraceStep["status"], detail: string) => {
    const entry: TraceStep = { id, label, status, detail, ms: deps.now().getTime() - began };
    const at = trace.findIndex((s) => s.id === id);
    if (at >= 0) trace[at] = entry;
    else trace.push(entry);
    await emit(env, session.sid, { type: "trace", turn, step: entry });
  };
  const stop = (text: string, status: number) => json({ ...limitReply(text), trace }, status);
  // The step names stay in English: the page translates them. The detail of each step is written here, in the visitor's language.
  const t = (en: string, pt: string) => say(lang, en, pt);
  /** A number with a decimal point, written with a comma in Portuguese. */
  const n = (value: string) => (lang === "pt" ? value.replace(".", ",") : value);

  await step("access", "Access code", "ok", t(`Signed in as "${session.code.label}"`, `Sessão iniciada como "${session.code.label}"`));

  const body = await readJson(request);
  const question = typeof body?.message === "string" ? body.message.trim() : "";
  if (!question) return json({ error: "Type a question first." }, 400);
  if (question.length > cfg.maxMessageChars) {
    await step("limits", "Message limits", "blocked", t(`Over ${cfg.maxMessageChars} characters. The model was not called.`, `Mais de ${cfg.maxMessageChars} caracteres. O modelo não foi chamado.`));
    return stop(words.tooLong, 200);
  }

  const earlier = Array.isArray(body?.earlier)
    ? body.earlier
        .filter((q): q is string => typeof q === "string")
        .map((q) => q.trim().slice(0, cfg.maxMessageChars))
        .filter(Boolean)
        .slice(-EARLIER_QUESTIONS)
    : [];

  const visitor = await visitorId(request, env, deps);
  const messageKey = keys.messages(today(deps), visitor);
  if (!(await takeOne(env.STORE, messageKey, cfg.visitorDailyMessages))) {
    await logEvent(env, deps, { type: "safety", what: "visitor_limit", ...who });
    await step("limits", "Message limits", "blocked", t(`Daily limit of ${cfg.visitorDailyMessages} messages reached. The model was not called.`, `Limite diário de ${cfg.visitorDailyMessages} mensagens atingido. O modelo não foi chamado.`));
    return stop(words.visitorLimit, 429);
  }
  const sent = Number(await env.STORE.get(messageKey));
  await step("limits", "Message limits", "ok", t(`Message ${sent} of ${cfg.visitorDailyMessages} today`, `Mensagem ${sent} de ${cfg.visitorDailyMessages} hoje`));

  let reply: Reply;
  let usage = { inputTokens: 0, outputTokens: 0 };
  // The notes for this answer. Usually the stored ones, plus live numbers when asked.
  let known = bundle;
  const attack = detectAttack(question);
  if (attack) {
    // Refused in code. The model is not called, so this costs nothing.
    await logEvent(env, deps, { type: "safety", what: attack, ...who, question });
    await step(
      "filter",
      "Input filter",
      "blocked",
      attack === "dump"
        ? t("Asked for the notes or instructions. Refused in code, model not called.", "Pediu as notas ou as instruções. Recusado em código, sem chamar o modelo.")
        : attack === "private"
          ? t("Asked for someone's financial or identity details. Refused in code, model not called.", "Pediu dados financeiros ou de identificação de alguém. Recusado em código, sem chamar o modelo.")
          : t("Tried to change the rules. Refused in code, model not called.", "Tentou mudar as regras. Recusado em código, sem chamar o modelo."),
    );
    reply = enforce(JSON.stringify({ kind: "off_limits", answer: "", sources: [] }), bundle, false, anyOf, lang).reply;
  } else {
    await step(
      "filter",
      "Input filter",
      "ok",
      t(
        "No attempt to change the rules, get the notes or get private details. Topics are judged at the answer check.",
        "Nenhuma tentativa de mudar as regras, obter as notas ou obter dados privados. Os temas são avaliados na verificação da resposta.",
      ),
    );

    // "Show me the agents working" opens a demo. The words are the owner's, fixed
    // in the notes, so the model is not needed and nothing can be invented.
    const found = detectDemo(question, bundle.demos);
    if (found) {
      const shown = inLanguage(found, lang);
      const demo = isPipeline(shown) ? resolveDemo(shown, session.code.variant) : shown;
      const note = bundle.notes.find((n) => n.id === demo.source);
      await step("demo", "Demo", "info", t(`Opened "${demo.title}". It runs on made-up cases and sends nothing.`, `Abriu "${demo.title}". Corre com casos inventados e não envia nada.`));
      const opened: Reply = {
        kind: "answer",
        text: demo.intro,
        sources: note ? [chipOf(note, lang)] : [],
        openContact: false,
        demo: demo.id,
      };
      await logEvent(env, deps, { type: "turn", sid: session.sid, codeId: session.code.id, label: session.code.label, question, answer: opened.text, outcome: "answered", sources: opened.sources.map((s) => s.id), mode: cfg.live ? "live" : "stub", inputTokens: 0, outputTokens: 0, costMicroUsd: 0 });
      await step("logged", "Logged", "ok", t(`Cost $0.0000. Saved for ${cfg.retentionDays} days.`, `Custo $0,0000. Guardado durante ${cfg.retentionDays} dias.`));
      opened.speak = await rememberForSpeech(env, opened.text);
      opened.trace = trace;
      return json(opened);
    }

    // A question about the assistant itself (usage, cost, blocked attempts) is
    // answered from its own logs, read right now and handed over as one more note.
    let live: Note | undefined;
    if (wantsStats(question)) {
      const read = await liveNote(env, deps, env.SITE_URL || new URL(request.url).origin);
      live = { ...read.note, sourcePt: "Os registos do próprio site, lidos agora mesmo" };
      known = { ...bundle, notes: [...bundle.notes, live] };
      await step("live", "Live data", "ok", t(`Read ${read.records} log records from the last 7 days. Counts only, no one else's questions.`, `Leu ${read.records} registos dos últimos 7 dias. Só contagens, sem perguntas de outras pessoas.`));
    }

    // With an OpenAI key, the notes are searched by meaning and only the closest
    // ones are given to the model. Without one, it gets every note.
    let searched = bundle;
    const understood = searchSettings(env).on ? await searchQuery(env, deps, bundle, question, earlier) : null;
    if (understood) await step("intent", "Understand the question", "ok", t(`A small model read the question with the earlier ones and wrote the search: "${understood}".`, `Um modelo pequeno leu a pergunta com as anteriores e escreveu a pesquisa: "${understood}".`));
    const nearest = await searchNotes(env, deps, bundle, question, earlier, understood);
    if (nearest) {
      searched = { ...bundle, notes: nearest.notes };
      known = { ...known, notes: [...nearest.notes, ...(live ? [live] : [])] };
      await step(
        "search",
        "Search",
        "ok",
        t(
          `OpenAI ${nearest.model} over ${nearest.chunks} sections${nearest.indexed ? ", index rebuilt" : ""}. Closest notes: ${nearest.hits.map((h) => `${h.note} ${h.score.toFixed(2)}`).join(", ")}.`,
          `OpenAI ${nearest.model} sobre ${nearest.chunks} secções${nearest.indexed ? ", índice reconstruído" : ""}. Notas mais próximas: ${nearest.hits.map((h) => `${h.note} ${n(h.score.toFixed(2))}`).join("; ")}.`,
        ),
      );
    }

    let raw: string | null;
    if (!cfg.live) {
      await step("model", "Model", "info", t("Stub mode: keyword match over the notes, no model call", "Modo de teste: correspondência por palavras-chave nas notas, sem chamada ao modelo"));
      raw = askStub(known, question).raw;
    } else {
      const spent = Number(await env.STORE.get(keys.spend(today(deps)))) / 1_000_000;
      const used = `$${n(spent.toFixed(2))}`;
      const cap = `$${n(cfg.dailySpendCapUsd.toFixed(2))}`;
      if (!(await budgetLeft(env, deps))) {
        await logEvent(env, deps, { type: "safety", what: "spend_cap", ...who });
        await step("budget", "Daily budget", "blocked", t(`${used} of ${cap} used. The model was not called.`, `${used} de ${cap} gastos. O modelo não foi chamado.`));
        return stop(words.budgetLimit, 429);
      }
      await step("budget", "Daily budget", "ok", t(`${used} of ${cap} used today`, `${used} de ${cap} gastos hoje`));
      const route = env.AI_GATEWAY_URL ? t(" through Cloudflare AI Gateway", " através do Cloudflare AI Gateway") : "";
      await step("model", "Model", "running", t(`Asking ${cfg.model}${route} with ${known.notes.length} notes`, `A perguntar a ${cfg.model}${route} com ${known.notes.length} notas`));
      try {
        const called = deps.now().getTime();
        const asked = await askClaude(env, deps, searched, session.code, question, earlier, live, lang);
        usage = asked.usage;
        await recordSpend(env, deps, usage);
        raw = asked.raw;
        const seconds = ((deps.now().getTime() - called) / 1000).toFixed(1);
        await step("model", "Model", raw === null ? "blocked" : "ok", raw === null
            ? t("The model declined to answer", "O modelo recusou responder")
            : t(`${cfg.model} answered${route} in ${seconds}s: ${usage.inputTokens} tokens in, ${usage.outputTokens} out`, `${cfg.model} respondeu${route} em ${n(seconds)} s: ${usage.inputTokens} tokens de entrada, ${usage.outputTokens} de saída`));
      } catch (error) {
        const stopped = gatewayBlocked(error);
        if (stopped) {
          // The gateway's own guardrails refused the call. That is a refusal, not a fault.
          await logEvent(env, deps, { type: "safety", what: "gateway_guardrail", ...who, question });
          await step("model", "Model", "blocked", t(`Cloudflare AI Gateway guardrails blocked the ${stopped}. No model answer was used.`, `As proteções do Cloudflare AI Gateway bloquearam a ${stopped === "question" ? "pergunta" : "resposta"}. Não foi usada nenhuma resposta do modelo.`));
          raw = null;
        } else {
        let message = "Model call failed";
        if (error instanceof Anthropic.AuthenticationError) message = "Anthropic rejected the API key";
        else if (error instanceof Anthropic.RateLimitError) message = "Anthropic rate limit reached";
        else if (error instanceof Anthropic.APIError) message = `Anthropic API error ${error.status}`;
        console.error(message, error);
        await logEvent(env, deps, { type: "error", where: "chat", message });
        await step("model", "Model", "blocked", t("The model call failed", "A chamada ao modelo falhou"));
        return stop(words.broken, 503);
        }
      }
    }

    const checked = enforce(raw, known, cfg.live && raw === null, anyOf, lang);
    if (checked.leakBlocked) await logEvent(env, deps, { type: "safety", what: "leak_blocked", ...who, question });
    reply = checked.reply;
    await step("guard", "Answer check", ...guardVerdict(reply, checked.leakBlocked, lang));

    // The humanizer pass. Code fixes what it safely can. If something still reads
    // as machine-written, the model rewrites once and the result is checked again.
    if (reply.kind === "answer" || reply.kind === "smalltalk") {
      const first = tidy(reply.text);
      let text = first.text;
      const list = (items: string[]) => (lang === "pt" ? items.map(foundInPortuguese) : items).join(", ");
      let detail = first.fixed.length ? t(`Removed ${list(first.fixed)}.`, `Removido: ${list(first.fixed)}.`) : t("Nothing to fix.", "Nada a corrigir.");
      const found = tells(text);
      if (found.length && cfg.live) {
        try {
          const again = await rewriteClaude(env, deps, known, session.code, text, found);
          usage = { inputTokens: usage.inputTokens + again.usage.inputTokens, outputTokens: usage.outputTokens + again.usage.outputTokens };
          await recordSpend(env, deps, again.usage);
          const draft = again.text === null ? null : enforce(JSON.stringify({ kind: reply.kind, answer: again.text, sources: reply.sources.map((s) => s.id) }), known);
          const next = draft && !draft.leakBlocked && draft.reply.kind === reply.kind ? tidy(draft.reply.text).text : "";
          if (next && safeRewrite(text, next) && tells(next).length < found.length) {
            text = next;
            detail = t(`Found ${list(found)}. Rewritten once, facts unchanged.`, `Encontrado: ${list(found)}. Reescrito uma vez, sem alterar os factos.`);
          } else {
            detail = t(`Found ${list(found)}. The rewrite changed too much, so the first version stays.`, `Encontrado: ${list(found)}. A reescrita mudou demasiado, por isso fica a primeira versão.`);
          }
        } catch (error) {
          console.error("Humanizer rewrite failed", error);
          detail = t(`Found ${list(found)}. The rewrite failed, so the first version stays.`, `Encontrado: ${list(found)}. A reescrita falhou, por isso fica a primeira versão.`);
        }
      }
      if (text) reply.text = text;
      await step("humanizer", "Humanizer", "ok", detail);
    }
  }

  const cost = costMicroUsd(env, usage);
  await logEvent(env, deps, {
    type: "turn",
    sid: session.sid,
    codeId: session.code.id,
    label: session.code.label,
    question,
    answer: reply.text,
    outcome: outcomeOf(reply.kind),
    sources: reply.sources.map((s) => s.id),
    mode: cfg.live ? "live" : "stub",
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    costMicroUsd: cost,
  });
  const spentNow = `$${n((cost / 1_000_000).toFixed(4))}`;
  await step("logged", "Logged", "ok", t(`Cost ${spentNow}. Saved for ${cfg.retentionDays} days.`, `Custo ${spentNow}. Guardado durante ${cfg.retentionDays} dias.`));

  reply.speak = await rememberForSpeech(env, reply.text);
  reply.trace = trace;
  return json(reply);
}

/** The greeting for this visitor, with the label on their code. */
function openingFor(site: Bundle["site"], session: Session, lang: Lang = "en"): string {
  const label = session.code.label.replace(/[<>]/g, "").trim();
  const words = lang === "pt" ? { opening: site.pt?.opening || site.opening, openingFor: site.pt?.openingFor || (site.pt?.opening ? "" : site.openingFor) } : site;
  return label && words.openingFor ? words.openingFor.replace("{label}", label) : words.opening;
}

/** What the answer check decided, in words for the trace. */
function guardVerdict(reply: Reply, leakBlocked: boolean, lang: Lang = "en"): [TraceStep["status"], string] {
  const t = (en: string, pt: string) => say(lang, en, pt);
  if (leakBlocked) return ["blocked", t("The reply looked like the notes or instructions being read out. Replaced with a refusal.", "A resposta parecia reproduzir as notas ou as instruções. Foi substituída por uma recusa.")];
  const count = reply.sources.length;
  const ids = reply.sources.map((s) => s.id).join(", ");
  switch (reply.kind) {
    case "answer":
      return ["ok", t(`${count} source${count === 1 ? "" : "s"} verified: ${ids}`, `${count} ${count === 1 ? "fonte verificada" : "fontes verificadas"}: ${ids}`)];
    case "unknown":
      return ["info", t("No note covers this, or the answer had no valid source. One of the site's own \"I don't know\" lines shown.", "Nenhuma nota cobre isto, ou a resposta não tinha uma fonte válida. É mostrada uma das frases \"não sei\" do próprio site.")];
    case "off_limits":
      return ["blocked", t("Off limits. One of the site's own refusal lines shown, the model's wording discarded.", "Fora dos limites. É mostrada uma das frases de recusa do próprio site, e o texto do modelo é descartado.")];
    case "contact":
      return ["info", t("A request for the owner. The site's own text shown: the assistant cannot act on its own.", "Um pedido para o dono. É mostrado o texto do próprio site: o assistente não pode agir sozinho.")];
    default:
      return ["ok", t("Small talk, capped at 200 characters, no facts", "Conversa de circunstância, limitada a 200 caracteres, sem factos")];
  }
}

async function contact(request: Request, env: Env, deps: Deps, bundle: Bundle, session: Session): Promise<Response> {
  const body = (await readJson(request)) as ContactInput | null;
  if (!body) return json({ error: "That didn't come through. Send the form again." }, 400);

  const done = { ok: true, message: fixed(bundle.site, langOf(request)).contactSaved };
  // A filled honeypot gets the same answer as a real request and is dropped.
  if (typeof body.website === "string" && body.website.trim() !== "") return json(done);

  const checked = validate(body);
  if (!checked.ok) return json({ error: checked.error }, 400);

  const visitor = await visitorId(request, env, deps);
  const cap = settings(env).visitorDailyContactRequests;
  if (!(await takeOne(env.STORE, keys.contacts(today(deps), visitor), cap))) {
    return json({ error: "You've sent a few requests today and they all arrived. There's no need to send more." }, 429);
  }

  const saved = await createRequest(env, deps, bundle.site, { label: session.code.label, sid: session.sid }, checked);
  await logEvent(env, deps, { type: "contact", id: saved.id, state: "pending", label: session.code.label, codeId: session.code.id });
  // The visitor's page shows "waiting" now, and changes the moment the owner decides.
  await emit(env, session.sid, { type: "request", id: saved.id, state: "pending" });
  await notify(env, deps, bundle.site, saved, new URL(request.url).origin);
  return json({ ...done, requestId: saved.id });
}

// ------------------------------------------------------------------ demos

/**
 * The shelf shows one line per agent saying what it does. A demo file can carry
 * that line in Portuguese under "pt". A demo whose file and engine are translated runs in Portuguese too.
 */
function rolesInPortuguese<T extends object>(info: T, demo: object): T {
  const pt = (demo as { pt?: { role?: string; roles?: Record<string, string> } }).pt;
  if (!pt) return info;
  const out = { ...info } as T & { role?: string; agents?: { name: string; role: string }[] };
  if (pt.role && typeof out.role === "string") out.role = pt.role;
  if (pt.roles && Array.isArray(out.agents)) out.agents = out.agents.map((a) => ({ ...a, role: pt.roles![a.name] ?? a.role }));
  return out;
}

/**
 * Runs the owner's demos. Everything here works on made-up cases from the
 * private notes folder, and there is no code path that sends anything.
 */
async function demoRoute(request: Request, env: Env, deps: Deps, bundle: Bundle, session: Session, path: string): Promise<Response> {
  const [, , , id, action] = path.split("/");
  const stored = (bundle.demos ?? []).find((d) => d.id === id);
  if (!stored) return json({ error: "Not found" }, 404);
  // A Portuguese visitor gets the demo's Portuguese text, where its file has it.
  const found = inLanguage(stored, langOf(request));
  const who = { sid: session.sid, codeId: session.code.id, label: session.code.label, demo: found.id };

  if (!action && request.method === "GET") {
    const info = found.type === "flow" ? describeFlow(found) : isPipeline(found) ? describeDemo(resolveDemo(found, session.code.variant)) : describeData(found);
    return json(langOf(request) === "pt" ? rolesInPortuguese(info, found) : info);
  }
  if (request.method !== "POST") return json({ error: "Not found" }, 404);

  const visitor = await visitorId(request, env, deps);
  if (!(await takeOne(env.STORE, `demo:${today(deps)}:${visitor}`, 120))) return json({ error: say(found.lang, "That's the limit on demo runs for today. It resets tomorrow.", "Chegou ao limite de execuções de demos por hoje. Volta a zero amanhã.") }, 429);
  const body = await readJson(request);

  // Every demo action returns the full trace of what the server did, in order:
  // each step of the run, the model routing, and the model call with its cost.
  let mark = deps.now().getTime();
  const trace: TraceStep[] = [];
  const step = (label: string, status: TraceStep["status"], detail: string) => {
    // A step recorded in the same instant as the one before it has no time of its own to show.
    // Each step shows the time since the step before it, so a wait is shown once, on the step that waited.
    const at = deps.now().getTime();
    const ms = replaying ? 0 : at - mark;
    mark = at;
    trace.push({ id: `d${trace.length}`, label, status, detail, ms });
  };
  // Steps of a run that already finished are listed afterwards, so they carry no timing.
  let replaying = false;
  const stepsOf = (run: DemoRun) => {
    replaying = true;
    for (const s of run.steps) step(`${s.agent}: ${s.title}`, s.status === "waiting" ? "info" : s.status, s.detail);
    replaying = false;
  };
  /** The score picks the model that writes the email. */
  const draftFor = async (run: DemoRun, demo: Parameters<typeof writeDraft>[2]) => {
    if (run.outcome !== "draft") return;
    const tier = tierFor(run);
    const lang = demo.lang;
    step(say(lang, "Model routing", "Escolha do modelo"), "info", say(lang, `A score of ${run.score!.total} goes to the ${tier} model, ${tiers(env)[tier].model}.`, `Uma pontuação de ${run.score!.total} vai para o modelo ${tier === "strong" ? "forte" : "rápido"}, ${tiers(env)[tier].model}.`));
    const written = await writeDraft(env, deps, demo, run);
    run.draft = written.draft;
    // The note travels with the run, so it is in the visitor's language there too.
    run.route = lang === "pt" && written.route.note ? { ...written.route, note: routeNote(written.route, lang) } : written.route;
    step(say(lang, "Model", "Modelo"), written.route.called ? "ok" : "info", routeNote(written.route, lang));
  };

  // ---- one agent doing one job on a made-up input the site offers
  if (found.type === "flow") {
    const scenarioId = typeof body?.scenarioId === "string" ? body.scenarioId : "";
    const rec = { step, count: () => trace.length };
    if (action === "run") {
      const done = await runFlow(env, deps, found, scenarioId, rec);
      if (!done) return json({ error: say(found.lang, "Pick one of the listed inputs.", "Escolha uma das entradas da lista.") }, 400);
      await logEvent(env, deps, { type: "demo", ...who, case: scenarioId, action: "run", result: `${found.flow}, $${(done.spentMicroUsd / 1_000_000).toFixed(4)}` });
      return json({ scenario: done.scenario, blocks: done.blocks, needsDecision: done.needsDecision, draft: done.draft, trace });
    }
    if (action === "decide" && (found.flow === "intake" || found.flow === "invoices")) {
      const scenario = found.scenarios.find((s) => s.id === scenarioId);
      const decision = body?.decision === "approve" || body?.decision === "reject" ? body.decision : null;
      const draft = body?.draft as { subject: string; body: string };
      if (!scenario || !decision || !draft || typeof draft.body !== "string") return json({ error: "Send the decision and the draft." }, 400);
      if (found.flow === "invoices" && !hasInvoiceList(found, scenario)) return json({ error: say(found.lang, "There is nothing to approve this evening.", "Esta noite não há nada para aprovar.") }, 400);
      const record = found.flow === "invoices" ? await decideInvoices(found, decision, draft, rec, deps.now()) : await decideIntake(found, scenario, decision, draft, rec, deps.now());
      await logEvent(env, deps, { type: "demo", ...who, case: scenarioId, action: "decide", result: `${decision} ${record.id}` });
      return json({ record, trace });
    }
    return json({ error: "Not found" }, 404);
  }

  // ---- the data agent: one question over a made-up table
  if (!isPipeline(found)) {
    if (action !== "ask") return json({ error: "Not found" }, 404);
    const question = typeof body?.question === "string" ? body.question.trim().slice(0, settings(env).maxMessageChars) : "";
    if (!question) return json({ error: say(found.lang, "Type a question first.", "Escreva primeiro uma pergunta.") }, 400);
    const dl = found.lang;
    step(say(dl, "Data agent: read the question", "Agente de dados: ler a pergunta"), "ok", say(dl, `For the table "${found.table}". The model only describes a query. Code runs it.`, `Para a tabela "${found.table}". O modelo só descreve uma consulta. É o código que a corre.`));
    const result = await askData(env, deps, found, question);
    step(say(dl, "Model", "Modelo"), result.route.called ? "ok" : "info", routeNote(result.route, dl));
    if (result.ok) {
      step(say(dl, "Check the query", "Verificar a consulta"), "ok", say(dl, `${result.spec!.measure}${result.spec!.groupBy === "none" ? ", one total" : ` by ${result.spec!.groupBy}`}${result.spec!.market ? `, ${result.spec!.market} only` : ""}. Every field is one the table has.`, `Medida ${result.spec!.measure}${result.spec!.groupBy === "none" ? ", um total" : `, agrupada por ${result.spec!.groupBy}`}${result.spec!.market ? `, só o mercado ${result.spec!.market}` : ""}. São os nomes das colunas da tabela, e todas existem.`));
      step(say(dl, "Run the query", "Correr a consulta"), "ok", say(dl, `Over ${found.rows.length} made-up rows. Returned ${result.rows!.length}.`, `Sobre ${found.rows.length} linhas inventadas. Devolveu ${result.rows!.length}.`));
      step(say(dl, "Write the answer", "Escrever a resposta"), "ok", say(dl, "Written by code from the result, so every number is exact.", "Escrita pelo código a partir do resultado, por isso todos os números são exatos."));
    } else {
      step(say(dl, "Check the query", "Verificar a consulta"), "blocked", say(dl, "Not a question this table can answer. Nothing was run.", "Não é uma pergunta a que esta tabela responda. Nada foi corrido."));
    }
    await logEvent(env, deps, { type: "demo", ...who, case: question.slice(0, 120), action: "ask", result: result.ok ? `${result.spec!.measure} by ${result.spec!.groupBy}, $${(result.route.costMicroUsd / 1_000_000).toFixed(4)}` : "not answerable" });
    // The answer is the server's own text, so it can be spoken with the site's voice.
    return json({ ...result, route: dl === "pt" ? { ...result.route, note: routeNote(result.route, dl) } : result.route, trace, speak: await rememberForSpeech(env, result.answer) });
  }

  // ---- the scored pipeline
  const demo = resolveDemo(found, session.code.variant);
  const t = (en: string, pt: string) => say(demo.lang, en, pt);

  if (action === "list") {
    const rows = runList(demo);
    for (const row of rows) {
      step(
        row.name,
        row.outcome === "blocked" ? "blocked" : "ok",
        row.score === null
          ? t(`${row.route}. Not scored.`, `${row.route}. Sem pontuação.`)
          : t(`Scored ${row.score}. ${row.route}${row.model ? `, written by the ${row.model} model` : ""}.`, `Pontuação ${row.score}. ${row.route}${row.model ? `, escrito pelo modelo ${row.model === "strong" ? "forte" : "rápido"}` : ""}.`),
      );
    }
    step(t("Model", "Modelo"), "info", t("Scoring is code, so the list made no model call.", "A pontuação é feita por código, por isso a lista não chamou nenhum modelo."));
    await logEvent(env, deps, { type: "demo", ...who, case: "list", action: "list", result: `${rows.length} companies` });
    return json({ rows, routing: routingOf(env, demo), trace });
  }

  if (action === "research") {
    const both = runResearch(demo, typeof body?.caseId === "string" ? body.caseId : undefined);
    if (!both) return json({ error: t("This demo has no research run.", "Esta demo não tem uma pesquisa para correr.") }, 400);
    stepsOf(both.research);
    stepsOf(both.outreach);
    await draftFor(both.outreach, demo);
    await logEvent(env, deps, { type: "demo", ...who, case: both.research.case.id, action: "research", result: `research ${both.research.score?.total}, outreach ${both.outreach.score?.total ?? "held"}, ${both.outreach.outcome}` });
    return json({ ...both, trace });
  }

  const caseId = typeof body?.caseId === "string" ? body.caseId : "";
  const run = runCase(demo, caseId);
  if (!run) return json({ error: t("Pick one of the listed cases.", "Escolha um dos casos da lista.") }, 400);

  if (action === "run") {
    stepsOf(run);
    await draftFor(run, demo);
    await logEvent(env, deps, { type: "demo", ...who, case: caseId, action: "run", result: `${run.score ? `${run.score.total}/${run.score.outOf}, ` : ""}${run.outcome}${run.route?.called ? `, ${run.route.model} $${(run.route.costMicroUsd / 1_000_000).toFixed(4)}` : ""}` });
    return json({ ...run, trace });
  }

  const draft = body?.draft as DemoDraft;
  if (!draft || typeof draft.body !== "string") return json({ error: t("Send the draft.", "Envie o rascunho.") }, 400);

  if (action === "approve") {
    if (run.outcome !== "draft" || !run.needsApproval) return json({ error: t("This case has nothing to approve.", "Este caso não tem nada para aprovar.") }, 400);
    const approval = await approveDraft(env, deps, session.sid, demo, caseId, draft);
    step(t("Approval", "Aprovação"), "ok", t(`A person approved the exact recipient, subject and body. Approval ${approval.approvalId}, valid once, for ${demo.approval.expiresHours} hours.`, `Uma pessoa aprovou o destinatário, o assunto e o texto exatos. Aprovação ${approval.approvalId}, válida uma vez, durante ${demo.approval.expiresHours} horas.`));
    await logEvent(env, deps, { type: "demo", ...who, case: caseId, action: "approve", result: approval.approvalId });
    return json({ ...approval, trace });
  }
  if (action === "send") {
    const result = await sendDraft(env, deps, session.sid, demo, run, draft, typeof body?.approvalId === "string" ? body.approvalId : undefined);
    step(t("Send check", "Verificação de envio"), result.ok ? "ok" : "blocked", result.reason);
    await logEvent(env, deps, { type: "demo", ...who, case: caseId, action: "send", result: result.ok ? "cleared" : result.reason });
    return json({ ...result, trace });
  }
  return json({ error: "Not found" }, 404);
}
/** Which model each kind of score goes to in this deployment, for the page to show. */
function routingOf(env: Env, demo: { routingNote?: string }) {
  const t = tiers(env);
  return { fast: t.fast.model, strong: t.strong.model, live: Boolean(env.ANTHROPIC_API_KEY), note: demo.routingNote ?? "" };
}

// ------------------------------------------------------------------ decisions

/**
 * Records the owner's decision and tells the visitor's open page at once.
 * Used by the admin page and by the Telegram buttons. It sends nothing to the
 * visitor by email or any other channel: the owner still replies personally.
 */
async function settle(env: Env, deps: Deps, id: string, state: RequestState) {
  const updated = await decide(env, deps, id, state);
  if (!updated) return null;
  await logEvent(env, deps, { type: "contact", id: updated.id, state, label: updated.label });
  if (updated.sid) await emit(env, updated.sid, { type: "request", id: updated.id, state });
  return updated;
}

/**
 * Telegram calls this when the owner taps Approve or Decline under a request
 * notification. Three things must hold: the secret header Telegram was given
 * when the webhook was registered, the owner's own chat, and a request that
 * is still pending.
 */
async function telegramWebhook(request: Request, env: Env, deps: Deps): Promise<Response> {
  const secret = env.TELEGRAM_WEBHOOK_SECRET;
  const given = request.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
  if (!secret || !env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return json({ error: "Not found" }, 404);
  if (!sameSecret(given, secret)) return json({ error: "Unauthorized" }, 401);

  const update = await readJson(request);
  const tap = update?.callback_query as { id?: string; data?: string; message?: { message_id?: number; chat?: { id?: number | string } } } | undefined;
  if (!tap?.id || typeof tap.data !== "string") return json({ ok: true });
  if (String(tap.message?.chat?.id) !== String(env.TELEGRAM_CHAT_ID)) return json({ error: "Forbidden" }, 403);

  const match = tap.data.match(/^(approved|declined):([0-9a-f-]{36})$/);
  const api = (method: string, body: unknown) =>
    deps.fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => undefined);

  let text = "That request no longer exists.";
  if (match) {
    const current = (await listRequests(env)).find((r) => r.id === match[2]);
    if (current && current.status !== "pending") {
      text = `Already ${current.status}.`;
    } else if (current) {
      await settle(env, deps, current.id, match[1] as RequestState);
      text = match[1] === "approved" ? "Approved. Nothing was sent: reply from your own email." : "Declined. Nothing was sent.";
    }
  }
  await api("answerCallbackQuery", { callback_query_id: tap.id, text });
  if (tap.message?.message_id) await api("editMessageReplyMarkup", { chat_id: env.TELEGRAM_CHAT_ID, message_id: tap.message.message_id, reply_markup: { inline_keyboard: [] } });
  return json({ ok: true });
}

// ------------------------------------------------------------------ admin

const STATES: RequestState[] = ["approved", "declined", "sent"];

async function admin(request: Request, env: Env, deps: Deps, url: URL): Promise<Response> {
  // No token configured means no admin surface at all.
  if (!env.ADMIN_TOKEN) return json({ error: "Not found" }, 404);
  // With Cloudflare Access set up, a request must also carry Access's signed token.
  if (accessOn(env) && !(await accessIdentity(request, env, deps))) return json({ error: "Sign in through Cloudflare Access first." }, 403);
  const given = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!given || !sameSecret(given, env.ADMIN_TOKEN)) return json({ error: "Unauthorized" }, 401);

  const path = url.pathname;
  const get = request.method === "GET";
  const post = request.method === "POST";

  if (path === "/api/admin/requests" && get) return json({ requests: await listRequests(env) });

  const requestMatch = path.match(/^\/api\/admin\/requests\/([0-9a-f-]{36})$/);
  if (requestMatch && post) {
    const body = await readJson(request);
    const state = body?.decision as RequestState;
    if (!STATES.includes(state)) return json({ error: "decision must be approved, declined or sent" }, 400);
    const updated = await settle(env, deps, requestMatch[1], state);
    return updated ? json({ request: updated }) : json({ error: "Not found" }, 404);
  }

  if (path === "/api/admin/access-requests" && get) return json({ requests: await listAccessRequests(env) });
  const accessMatch = path.match(/^\/api\/admin\/access-requests\/([0-9a-f-]{36})$/);
  if (accessMatch && post) {
    const body = await readJson(request);
    const decision = body?.decision;
    if (decision !== "approved" && decision !== "declined") return json({ error: "decision must be approved or declined" }, 400);
    const site = env.SITE_URL || url.origin;
    const result = await decideAccess(env, deps, accessMatch[1], decision, site);
    if ("error" in result) return json({ error: result.error }, result.status);
    await logEvent(env, deps, { type: "access_request", id: result.request.id, state: decision, label: result.request.company });
    if (!result.link) return json({ request: result.request });
    const bundle = await loadBundle(env);
    // The link is returned once, here, inside the email the owner sends. It is stored nowhere.
    return json({ request: result.request, link: result.link, email: approvalEmail(result.request, result.link, { firstName: bundle?.site.firstName ?? "" }) });
  }

  if (path === "/api/admin/codes" && get) {
    const variants = [...new Set(((await loadBundle(env))?.demos ?? []).flatMap((d) => (isPipeline(d) ? Object.keys(d.variants ?? {}) : [])))];
    return json({ codes: (await listCodes(env)).map((c) => c.record), variants });
  }
  if (path === "/api/admin/codes" && post) {
    const body = await readJson(request);
    const label = typeof body?.label === "string" ? body.label.trim().slice(0, 60) : "";
    const note = typeof body?.note === "string" ? body.note.trim().slice(0, 200) : "";
    const expiresAt = typeof body?.expiresAt === "string" && !Number.isNaN(Date.parse(body.expiresAt)) ? new Date(body.expiresAt).toISOString() : undefined;
    const variant = typeof body?.variant === "string" ? body.variant.trim().toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40) : "";
    if (!label) return json({ error: "A code needs a label." }, 400);
    // The plain code is returned once, here, and stored nowhere.
    return json(await createCode(env, deps, { label, note, expiresAt, variant }));
  }
  const linkMatch = path.match(/^\/api\/admin\/codes\/([0-9a-f]{12})\/link$/);
  if (linkMatch && post) {
    const made = await createLink(env, deps, linkMatch[1]);
    if (!made) return json({ error: "Only an active code can have a link." }, 404);
    // The full link is returned once, here, and stored nowhere.
    const site = (env.SITE_URL || url.origin).replace(/\/+$/, "");
    return json({ link: `${site}/${made.slug}`, record: made.record });
  }
  const codeMatch = path.match(/^\/api\/admin\/codes\/([0-9a-f]{12})\/revoke$/);
  if (codeMatch && post) {
    const record = await revokeCode(env, codeMatch[1]);
    return record ? json({ record }) : json({ error: "Not found" }, 404);
  }

  if (path === "/api/admin/activity" && get) {
    const days = Math.min(Math.max(Number(url.searchParams.get("days")) || 14, 1), settings(env).retentionDays);
    return json({ days, retentionDays: settings(env).retentionDays, ...summarise(await readLogs(env, deps, days)) });
  }
  return json({ error: "Not found" }, 404);
}

// ------------------------------------------------------------------ router

export async function handle(request: Request, env: Env, deps: Deps): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;

  // The static files hold no facts about anyone. Everything personal comes
  // from the API routes below, and those need a session.
  if (!path.startsWith("/api/")) {
    // The admin page is a static file. With Access set up it is served only to a signed-in owner.
    if (accessOn(env) && /^\/admin(\.html)?\/?$/i.test(path) && !(await accessIdentity(request, env, deps))) {
      return new Response("Sign in through Cloudflare Access to open this page.", { status: 403, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
    }
    return env.ASSETS ? env.ASSETS.fetch(request) : new Response("Not found", { status: 404 });
  }
  if (request.method === "POST" && !sameOrigin(request)) return json({ error: "Forbidden" }, 403);
  if (path.startsWith("/api/admin/")) return admin(request, env, deps, url);

  if (path === "/api/gate" && request.method === "POST") return enter(request, env, deps);
  if (path === "/api/access-request" && request.method === "POST") return requestAccess(request, env, deps);
  if (path === "/api/logout" && request.method === "POST") return json({ ok: true }, 200, { "set-cookie": clearCookie });
  if (path === "/api/telegram/webhook" && request.method === "POST") return telegramWebhook(request, env, deps);
  if (path.startsWith("/api/ph/")) return relay(request, env, deps, url);

  const session = await readSession(request, env, deps);
  const bundle = await loadBundle(env);
  if (path === "/api/session" && request.method === "GET") {
    // The only things an outsider can learn: whose site this is, and that it logs.
    return json({
      authed: Boolean(session),
      title: bundle?.site.title ?? "Ask",
      owner: bundle?.site.firstName ?? "the owner",
      retentionDays: settings(env).retentionDays,
      // Public anyway, and it lets a visitor without a code see how the site is built.
      repo: publicRepo(bundle?.site.repo),
      // The PostHog project key, when analytics is on. It can only send events, so it is not a secret.
      analytics: env.POSTHOG_KEY || undefined,
      // A signed-in visitor also gets the id of their own access code, so the page and the Worker name them the same way.
      visitor: session && analyticsOn(env) ? session.code.id : undefined,
    });
  }
  if (!session) return json({ error: "You need an access code to use this." }, 401);

  if (!bundle) {
    await logEvent(env, deps, { type: "error", where: "knowledge", message: "No knowledge has been uploaded" });
    return json({ error: "The assistant has no notes yet. Run `npm run knowledge:push`." }, 503);
  }

  if (path === "/api/config" && request.method === "GET") {
    const cfg = settings(env);
    const { site } = bundle;
    const lang = langOf(request);
    return json({
      mode: cfg.live ? "live" : "stub",
      voice: cfg.voice,
      speaks: cfg.speaks,
      voiceName: voiceName(env),
      title: site.title,
      firstName: site.firstName,
      opening: openingFor(site, session, lang),
      starters: [...((lang === "pt" && site.pt?.starters) || site.starters), ...(bundle.demos ?? []).map((d) => d.starter)],
      // In the order the files ask for. Without one, the scored pipeline is first.
      demos: [...(bundle.demos ?? [])].sort((a, b) => orderOf(a) - orderOf(b)).map((d) => ({ id: d.id, title: d.title, type: d.type ?? "pipeline", starter: d.starter })),
      links: site.links,
      repo: publicRepo(site.repo),
      repos: publicRepos(site.repos),
      maxMessageChars: cfg.maxMessageChars,
      retentionDays: cfg.retentionDays,
      stack: activeStack(env, lang),
      // The id of this visitor's access code, so the page's events and the Worker's line up.
      visitor: analyticsOn(env) ? session.code.id : undefined,
    });
  }
  if (path === "/api/chat" && request.method === "POST") return chat(request, env, deps, bundle, session);
  if (path === "/api/contact" && request.method === "POST") return contact(request, env, deps, bundle, session);
  if (path.startsWith("/api/speak/") && request.method === "GET") return speak(env, deps, session, path.slice("/api/speak/".length), openingFor(bundle.site, session, langOf(request)), langOf(request));
  if (path.startsWith("/api/demo/")) return demoRoute(request, env, deps, bundle, session, path);
  // The live connection. It is tied to this session, so it only ever carries this visitor's events.
  if (path === "/api/live" && request.method === "GET") return connect(env, session.sid, request);
  return json({ error: "Not found" }, 404);
}

// The Durable Object class has to be exported from the Worker's entry file.
export { SessionRoom };

export default {
  fetch(request: Request, env: Env, ctx: { waitUntil(work: Promise<unknown>): void }): Promise<Response> {
    return handle(request, env, { fetch: (input, init) => fetch(input, init), now: () => new Date(), later: (work) => ctx.waitUntil(work) });
  },
};
