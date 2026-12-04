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
});
