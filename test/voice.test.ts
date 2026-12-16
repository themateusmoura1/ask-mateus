import { describe, expect, it } from "vitest";
import { world } from "./helpers";

const ELEVEN = { ELEVENLABS_API_KEY: "test-eleven-key", ELEVENLABS_VOICE_ID: "voice123" };

describe("the ElevenLabs voice", () => {
  it("speaks the assistant's own reply in the chosen voice, ahead of OpenAI", async () => {
    const w = world({ env: { ...ELEVEN, OPENAI_API_KEY: "test-openai-key" } });
    const { reply } = await w.ask("How does the returns agent work?");
    const audio = await w.send(`/api/speak/${reply.speak}`);
    expect(audio.status).toBe(200);
    expect(audio.headers.get("content-type")).toBe("audio/mpeg");
    const call = w.calls.find((c) => c.url.startsWith("https://api.elevenlabs.io/v1/text-to-speech/"))!;
    expect(call.url).toBe("https://api.elevenlabs.io/v1/text-to-speech/voice123?output_format=mp3_44100_128");
    expect(call.body).toEqual({ text: reply.text, model_id: "eleven_multilingual_v2" });
    expect(call.headers["xi-api-key"]).toBe("test-eleven-key");
    expect(w.calls.some((c) => c.url.endsWith("/audio/speech"))).toBe(false);
  });

  it("uses the Portuguese voice when the page is in Portuguese, and the main one otherwise", async () => {
    const w = world({ env: { ...ELEVEN, ELEVENLABS_VOICE_ID_PT: "vozpt" } });
    const { reply } = await w.ask("How does the returns agent work?");
    await w.send(`/api/speak/${reply.speak}`, { headers: { "x-lang": "pt" } });
    await w.send("/api/speak/opening");
    const urls = w.calls.filter((c) => c.url.includes("api.elevenlabs.io")).map((c) => c.url);
    expect(urls[0]).toContain("/text-to-speech/vozpt?");
    expect(urls[1]).toContain("/text-to-speech/voice123?");
  });

  it("speaks Portuguese in the main voice when no Portuguese voice is set", async () => {
    const w = world({ env: ELEVEN });
    const { reply } = await w.ask("How does the returns agent work?");
    await w.send(`/api/speak/${reply.speak}`, { headers: { "x-lang": "pt" } });
    expect(w.calls.find((c) => c.url.includes("api.elevenlabs.io"))!.url).toContain("/text-to-speech/voice123?");
  });

  it("tells the Portuguese model the language, and falls back to the main model when it is refused", async () => {
    const env = { ...ELEVEN, ELEVENLABS_VOICE_ID_PT: "vozpt", ELEVENLABS_MODEL_PT: "eleven_v3" };
    const ok = world({ env });
    const first = await ok.ask("How does the returns agent work?");
    const audio = await ok.send(`/api/speak/${first.reply.speak}`, { headers: { "x-lang": "pt" } });
    expect(ok.calls.find((c) => c.url.includes("api.elevenlabs.io"))!.body).toEqual({ text: first.reply.text, model_id: "eleven_v3", language_code: "pt" });
    expect(audio.headers.get("x-voice")).toBe("ElevenLabs, eleven_v3");

    const refused = world({
      env,
      answer: (url, body) => (url.includes("api.elevenlabs.io") && body?.model_id === "eleven_v3" ? new Response("model not allowed", { status: 403 }) : undefined),
    });
    const second = await refused.ask("How does the returns agent work?");
    const spoken = await refused.send(`/api/speak/${second.reply.speak}`, { headers: { "x-lang": "pt" } });
    expect(spoken.status).toBe(200);
    expect(spoken.headers.get("x-voice")).toBe("ElevenLabs, eleven_multilingual_v2");
    const bodies = refused.calls.filter((c) => c.url.includes("api.elevenlabs.io")).map((c) => c.body);
    expect(bodies[1]).toEqual({ text: second.reply.text, model_id: "eleven_multilingual_v2" });
  });

  it("does not speak at all when spoken answers are off", async () => {
    const w = world({ env: { ...ELEVEN, OPENAI_API_KEY: "test-openai-key", SPOKEN_ANSWERS: "off" } });
    const { reply } = await w.ask("How does the returns agent work?");
    expect(reply.speak).toBeUndefined();
    expect((await w.send("/api/speak/opening")).status).toBe(404);
    const config = (await (await w.send("/api/config")).json()) as any;
    expect(config.voice).toBe(false);
    expect(config.speaks).toBe(false);
    expect(config.stack.map((s: any) => s.id)).not.toContain("elevenlabs");
    expect(w.calls.some((c) => c.url.includes("api.elevenlabs.io") || c.url.endsWith("/audio/speech"))).toBe(false);
  });

  it("needs a voice id as well as the key", async () => {
    const w = world({ env: { ELEVENLABS_API_KEY: "test-eleven-key" } });
    expect((await w.ask("How does the returns agent work?")).reply.speak).toBeUndefined();
  });

  it("shows on the stack list only when it is set up", async () => {
    const w = world({ env: ELEVEN });
    await w.login();
    const ids = ((await (await w.send("/api/config")).json()) as any).stack.map((s: any) => s.id);
    expect(ids).toContain("elevenlabs");
  });

  it("says which voice spoke, for the trace on the page", async () => {
    const w = world({ env: ELEVEN });
    const { reply } = await w.ask("How does the returns agent work?");
    const audio = await w.send(`/api/speak/${reply.speak}`);
    expect(audio.headers.get("x-voice")).toBe("ElevenLabs, eleven_multilingual_v2");
    expect(audio.headers.get("x-voice-chars")).toBe(String(reply.text.length));
    await w.login();
    expect(((await (await w.send("/api/config")).json()) as any).voiceName).toBe("ElevenLabs, eleven_multilingual_v2");
  });

  it("speaks the visitor's own greeting, and nothing else without an id", async () => {
    const w = world({ env: ELEVEN });
    await w.login();
    const config = (await (await w.send("/api/config")).json()) as any;
    expect((await w.send("/api/speak/opening")).status).toBe(200);
    const call = w.calls.find((c) => c.url.includes("api.elevenlabs.io"))!;
    expect(call.body.text).toBe(config.opening);
    expect((await w.send("/api/speak/anything-else")).status).toBe(404);
    expect((await w.send("/api/speak/opening", { cookie: null })).status).toBe(401);
  });
});
