import type { LogEvent } from "./log";
import type { Deps, Env } from "./types";

/**
 * Product analytics in PostHog (EU). Off until POSTHOG_KEY is set.
 *
 * Two things send events: the Worker, for what it already logs, and the page,
 * through the relay below. Both follow the same rules. A visitor is known only
 * by the id of their access code, never its label. No question, answer, name,
 * email or IP address is sent. That text stays in private KV.
 */
const HOST = "https://eu.i.posthog.com";

/** The paths the page's PostHog library posts to. Nothing else is relayed. */
const RELAYED = /^\/(e|i\/v0\/e|batch)\/?$/;
const MAX_RELAY_BYTES = 200_000;

export const analyticsOn = (env: Env) => Boolean(env.POSTHOG_KEY);

interface Captured {
  name: string;
  /** The access code's id. Missing when nobody is signed in. */
  codeId?: string;
  properties: Record<string, unknown>;
}

/** Turns a log record into an analytics event, leaving every piece of text behind. */
export function describe(event: LogEvent): Captured {
  switch (event.type) {
    case "access":
      return { name: event.ok ? "code_entered" : "code_rejected", codeId: event.codeId, properties: {} };
    case "turn":
      return {
        name: "question_asked",
        codeId: event.codeId,
        properties: {
          outcome: event.outcome,
          sources: event.sources,
          source_count: event.sources.length,
          mode: event.mode,
          input_tokens: event.inputTokens,
          output_tokens: event.outputTokens,
          cost_usd: event.costMicroUsd / 1_000_000,
        },
      };
    case "safety":
      return { name: "safety_stop", codeId: event.codeId, properties: { what: event.what } };
    case "voice":
      return { name: "answer_spoken", codeId: event.codeId, properties: { chars: event.chars } };
    case "contact":
      return { name: "contact_request", codeId: event.codeId, properties: { state: event.state } };
    case "access_request":
      return { name: "access_request", properties: { state: event.state ?? "received" } };
    case "demo":
      // A data demo's "case" is the visitor's own question, so it is left out.
      return { name: "demo_action", codeId: event.codeId, properties: { demo: event.demo, action: event.action, ...(event.action === "ask" ? {} : { case: event.case }) } };
    case "error":
      // The message can quote a provider's reply, so only the place is sent.
      return { name: "server_error", properties: { where: event.where } };
  }
}

/** Sends one log record to PostHog. It never throws and never holds up a reply. */
export async function forward(env: Env, deps: Deps, event: LogEvent, at: string): Promise<void> {
  if (!env.POSTHOG_KEY) return;
  const { name, codeId, properties } = describe(event);
  const sent = deps
    .fetch(`${HOST}/i/v0/e/`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        api_key: env.POSTHOG_KEY,
        event: name,
        // Everyone without a code shares one id, and no person is made for it.
        distinct_id: codeId ?? "signed-out",
        timestamp: at,
        // The request comes from Cloudflare, so its address says nothing about the visitor.
        properties: { ...properties, source: "worker", $geoip_disable: true, ...(codeId ? {} : { $process_person_profile: false }) },
      }),
    })
    .then((res) => {
      if (!res.ok) console.error("PostHog refused an event", res.status);
    })
    .catch((error) => console.error("PostHog capture failed", error));
  if (deps.later) deps.later(sent);
  else await sent;
}

/**
 * The page sends its events here, and the Worker passes them on. The page's
 * Content Security Policy can keep allowing no other site, and PostHog sees
 * Cloudflare's address instead of the visitor's. Only the body and its type
 * are passed on: no cookie and no other header.
 */
export async function relay(request: Request, env: Env, deps: Deps, url: URL): Promise<Response> {
  const rest = url.pathname.slice("/api/ph".length);
  const none = () => new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  if (!env.POSTHOG_KEY || request.method !== "POST" || !RELAYED.test(rest)) return none();
  const body = await request.text();
  if (body.length > MAX_RELAY_BYTES) return new Response(null, { status: 413 });
  try {
    const res = await deps.fetch(`${HOST}${rest}${url.search}`, { method: "POST", headers: { "content-type": request.headers.get("content-type") ?? "text/plain" }, body });
    return new Response(await res.text(), { status: res.status, headers: { "content-type": res.headers.get("content-type") ?? "application/json", "cache-control": "no-store" } });
  } catch (error) {
    console.error("PostHog relay failed", error);
    return new Response(null, { status: 502 });
  }
}
