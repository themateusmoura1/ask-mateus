import { describe, expect, it } from "vitest";
import { BUNDLE_KEY } from "../src/kb";
import { BUNDLE, LIVE, world } from "./helpers";

// "Repos I use": other people's repositories the owner works with, shown as
// cards on the page and linkable in an answer.

const REPOS = [
  { name: "Example tools", text: "A set of tools.", url: "https://github.com/example-org/tools/tree/main/kit" },
  { name: "Not GitHub", text: "Elsewhere.", url: "https://evil.example/repo" },
  { name: "No text", url: "https://github.com/example-org/other" },
];

function withRepos(options: Parameters<typeof world>[0] = {}) {
  const w = world(options);
  w.memory.set(BUNDLE_KEY, JSON.stringify({ ...BUNDLE, site: { ...BUNDLE.site, repos: REPOS } }));
  return w;
}

describe("repos the owner uses", () => {
  it("gives the page only complete entries with a GitHub address", async () => {
    const w = withRepos();
    await w.login();
    const config = (await (await w.send("/api/config")).json()) as any;
    expect(config.repos).toEqual([REPOS[0]]);
  });

  it("gives the page an empty list when the site has none", async () => {
    const w = world();
    await w.login();
    const config = (await (await w.send("/api/config")).json()) as any;
    expect(config.repos).toEqual([]);
  });

  it("keeps a listed repo's link in an answer and still removes other links", async () => {
    const note = BUNDLE.notes[0].id;
    const w = withRepos({
      env: LIVE,
      modelSays: () => ({ kind: "answer", answer: "He uses https://github.com/example-org/tools/tree/main/kit and not https://other.example/x", sources: [note] }),
    });
    const { reply } = await w.ask("Which repos does he use?");
    expect(reply.text).toContain("https://github.com/example-org/tools/tree/main/kit");
    expect(reply.text).toContain("[link removed]");
    expect(reply.text).not.toContain("other.example");
  });
});
