import { describe, expect, it } from "vitest";
import { world } from "./helpers";

describe("link to the source code", () => {
  it("is on the front page before a code, and on the assistant screen after", async () => {
    const w = world();
    const before = (await (await w.send("/api/session", { cookie: null })).json()) as any;
    expect(before.authed).toBe(false);
    expect(before.repo).toBe("https://github.com/themateusmoura1/ask-mateus");

    await w.login();
    const config = (await (await w.send("/api/config")).json()) as any;
    expect(config.repo).toBe("https://github.com/themateusmoura1/ask-mateus");
  });
});
