import { settings } from "./config";
import { takeVoiceChars } from "./limits";
import { logEvent } from "./log";
import { openai } from "./providers";
import type { Deps, Env, Lang, Session } from "./types";

const TEN_MINUTES = 600;

/**
 * The browser never sends text to be spoken. The Worker stores each reply it
 * wrote under a random id for ten minutes, and /api/speak/:id reads it back.
 * So the voice can only ever speak the assistant's own answers.
 */
export async function rememberForSpeech(env: Env, text: string): Promise<string | undefined> {
  if (!settings(env).voice) return undefined;
  const id = crypto.randomUUID();
  await env.STORE.put(`say:${id}`, text, { expirationTtl: TEN_MINUTES });
  return id;
}

/** Speaks a stored reply with ElevenLabs when it is set up, otherwise with OpenAI text to speech. */
export async function speak(env: Env, deps: Deps, session: Session, id: string, opening?: string, lang: Lang = "en"): Promise<Response> {
  const cfg = settings(env);
  // "opening" is the greeting this visitor was given, which the server wrote too.
  if (!cfg.voice || !(id === "opening" || /^[0-9a-f-]{36}$/.test(id))) return new Response("Not found", { status: 404 });
  const text = id === "opening" ? opening || null : await env.STORE.get(`say:${id}`);
  if (!text) return new Response("Not found", { status: 404 });
  if (!(await takeVoiceChars(env, deps, text.length))) {
    await logEvent(env, deps, { type: "safety", what: "voice_cap", sid: session.sid, codeId: session.code.id, label: session.code.label });
    return new Response("Voice budget used for today", { status: 429 });
  }

  const eleven = cfg.voiceProvider === "elevenlabs";
  const began = deps.now().getTime();
  const elevenSpeak = (model: string) =>
    deps.fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(lang === "pt" ? cfg.elevenVoicePt : cfg.elevenVoice)}?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "xi-api-key": env.ELEVENLABS_API_KEY!, "content-type": "application/json", accept: "audio/mpeg" },
      // Multilingual v2 guesses the language from the text and takes no language code. The other models are told.
      body: JSON.stringify({ text, model_id: model, ...(lang === "pt" && model !== "eleven_multilingual_v2" ? { language_code: "pt" } : {}) }),
    });
  let model = lang === "pt" ? cfg.elevenModelPt : cfg.elevenModel;
  let res = eleven
    ? await elevenSpeak(model)
    : await openai(env, deps, "/audio/speech", { model: cfg.ttsModel, voice: cfg.ttsVoice, input: text, response_format: "mp3", ...(cfg.ttsInstructions ? { instructions: cfg.ttsInstructions } : {}) });
  if (eleven && !res.ok && model !== cfg.elevenModel) {
    // The Portuguese model was refused, for example by the plan. Log why and speak with the main model.
    const reason = (await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 200);
    await logEvent(env, deps, { type: "error", where: "voice", message: `ElevenLabs ${model} returned ${res.status}, so ${cfg.elevenModel} spoke. ${reason}` });
    model = cfg.elevenModel;
    res = await elevenSpeak(model);
  }
  if (!res.ok || !res.body) {
    // The provider's own reason is logged for the owner. The visitor's page falls back to the browser's voice.
    const reason = (await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 200);
    await logEvent(env, deps, { type: "error", where: "voice", message: `${eleven ? "ElevenLabs" : "OpenAI"} speech returned ${res.status}. ${reason}` });
    return new Response("Voice is unavailable right now", { status: 502 });
  }
  await logEvent(env, deps, { type: "voice", sid: session.sid, codeId: session.code.id, label: session.code.label, chars: text.length });
  // What spoke, for the trace on the page. Names only: no key, no voice settings beyond the model.
  return new Response(res.body, {
    headers: { "content-type": "audio/mpeg", "cache-control": "no-store", "x-voice": eleven ? `ElevenLabs, ${model}` : voiceName(env), "x-voice-ms": String(deps.now().getTime() - began), "x-voice-chars": String(text.length) },
  });
}

/** The voice in words, for the page: "ElevenLabs, eleven_multilingual_v2". */
export function voiceName(env: Env): string {
  const cfg = settings(env);
  if (!cfg.voice) return "";
  return cfg.voiceProvider === "elevenlabs" ? `ElevenLabs, ${cfg.elevenModel}` : `OpenAI, ${cfg.ttsModel}`;
}
