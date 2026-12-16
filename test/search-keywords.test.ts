import { describe, expect, it } from "vitest";
import { keywordNotes, withContext } from "../src/search";
import type { Note } from "../src/types";
import { LIVE, world } from "./helpers";

// A short question can sit far from every section in embedding space. The
// keywords the owner put on a note bring that note along anyway.

const note = (id: string, keywords: string[]): Note => ({ id, title: id, source: "", body: "text", keywords }) as Note;
const notes = [note("looking", ["start", "start date", "availability", "remote"]), note("stack", ["stack", "cloudflare", "start"]), note("cv", ["education", "degree"])];

describe("keyword matches in search", () => {
  it("finds the note whose keywords are in a short question", () => {
    expect(keywordNotes(notes, "When can he start?")).toContain("looking");
  });

  it("puts the note with more matches first, and returns two at most", () => {
    expect(keywordNotes(notes, "What is his start date and availability for remote work on the Cloudflare stack?")).toEqual(["looking", "stack"]);
  });

  it("matches whole words only, and nothing for small words", () => {
    expect(keywordNotes(notes, "Is he a starter?")).toEqual([]);
    expect(keywordNotes(notes, "What can you do with this?")).toEqual([]);
  });

  it("ignores accents, and reads a follow-up together with the question before it", () => {
    const more = [...notes, note("sales", ["scoutmaster", "obstáculos"]), note("other", ["obstáculos"])];
    expect(keywordNotes(more, "que obstaculos teve")).toContain("sales");
    expect(keywordNotes(more, withContext("que obstaculos e que ele teve na construcao", ["Como funciona o Scoutmaster?"]))[0]).toBe("sales");
    expect(withContext("one question")).toBe("one question");
  });
});

// A small model reads the question, with the ones before it, and writes what to search for.
describe("understanding the question before the search", () => {
  const on = { env: { ...LIVE, OPENAI_API_KEY: "test-openai-key" } };

  it("searches for what the small model understood, and shows it in the trace", async () => {
    const w = world({ ...on, modelSays: (body: any) => (String(body.system).startsWith("You prepare a search") ? { query: "problems building the support agent and how they were fixed" } : { kind: "unknown", answer: "", sources: [] }) });
    const res = await w.ask("que obstaculos e que ele teve na construcao", { earlier: ["How does the support agent work?"] });
    const reply = res.reply as { trace: { id: string; detail: string }[] };
    expect(w.intentCalls()).toHaveLength(1);
    expect(JSON.stringify(w.intentCalls()[0].body.messages)).toContain("How does the support agent work?");
    expect(reply.trace.find((s) => s.id === "intent")?.detail).toContain("problems building the support agent");
    const searched = w.calls.filter((c) => c.url.endsWith("/embeddings")).at(-1)!.body.input[0] as string;
    expect(searched).toContain("problems building the support agent");
    expect(searched).toContain("que obstaculos");
  });

  it("falls back to the visitor's own words when the small model gives nothing usable", async () => {
    const w = world(on);
    const res = await w.ask("What is his start date?");
    const reply = res.reply as { trace: { id: string }[] };
    expect(reply.trace.some((s) => s.id === "intent")).toBe(false);
    expect(reply.trace.some((s) => s.id === "search")).toBe(true);
  });
});
