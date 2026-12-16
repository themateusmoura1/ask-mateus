import { describe, expect, it } from "vitest";
import { keywordNotes } from "../src/search";
import type { Note } from "../src/types";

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
});
