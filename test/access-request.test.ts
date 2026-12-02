import { describe, expect, it } from "vitest";
import { world } from "./helpers";

const ADMIN = { ADMIN_TOKEN: "test-admin-token" };
const asAdmin = { Authorization: "Bearer test-admin-token" };
const person = { name: "Ana Lima", company: "Example Labs", email: "ana@example.com", note: "Hiring for an AI role.", website: "", elapsed: 9000 };

type W = ReturnType<typeof world>;
const ask = (w: W, body: Record<string, unknown> = person, ip?: string) => w.send("/api/access-request", { body, cookie: null, ip });
const list = async (w: W) => ((await (await w.send("/api/admin/access-requests", { headers: asAdmin })).json()) as any).requests as any[];
const decide = (w: W, id: string, decision: string) => w.send(`/api/admin/access-requests/${id}`, { body: { decision }, headers: asAdmin });

describe("access requests", () => {
  it("stores a request without a code and grants nothing", async () => {
    const w = world({ env: ADMIN });
    const res = await ask(w);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, email: "ana@example.com" });
    const [r] = await list(w);
    expect(r).toMatchObject({ status: "pending", name: "Ana Lima", company: "Example Labs", email: "ana@example.com" });
    expect(w.memory.dump()).not.toContain('"label":"Example Labs"');
  });

  it("asks for a name, a company and a real-looking email", async () => {
    const w = world({ env: ADMIN });
    expect((await ask(w, { ...person, name: "" })).status).toBe(400);
    expect((await ask(w, { ...person, company: "" })).status).toBe(400);
    expect((await ask(w, { ...person, email: "not-an-email" })).status).toBe(400);
    expect(await list(w)).toHaveLength(0);
  });

  it("drops bots quietly: a filled hidden field or a form sent too fast", async () => {
    const w = world({ env: ADMIN });
    const filled = await ask(w, { ...person, website: "https://spam.example" });
    const fast = await ask(w, { ...person, elapsed: 400 });
    expect(filled.status).toBe(200);
    expect(fast.status).toBe(200);
    expect(await list(w)).toHaveLength(0);
  });

  it("takes three requests a day from one visitor", async () => {
    const w = world({ env: ADMIN });
    for (let i = 0; i < 3; i++) expect((await ask(w)).status).toBe(200);
    expect((await ask(w)).status).toBe(429);
    expect((await ask(w, person, "198.51.100.9")).status).toBe(200);
  });

  it("approval makes a 90-day code labelled with the company, and a link that opens it", async () => {
    const w = world({ env: ADMIN });
    await ask(w);
    const [r] = await list(w);
    const res = await decide(w, r.id, "approved");
    expect(res.status).toBe(200);
    const data = (await res.json()) as any;
    expect(data.link).toMatch(/^https:\/\/ask\.test\/example-labs-[a-z0-9]{10}$/);
    expect(data.email.body).toContain(data.link);
    expect(data.email.body).toContain("Hi Ana");

    const codes = ((await (await w.send("/api/admin/codes", { headers: asAdmin })).json()) as any).codes;
    const code = codes.find((c: any) => c.id === data.request.codeId);
    expect(code.label).toBe("Example Labs");
    expect(code.note).not.toContain("ana@example.com");
    const days = (Date.parse(code.expiresAt) - Date.parse(code.createdAt)) / 86_400_000;
    expect(Math.round(days)).toBe(90);

    const slug = data.link.split("/").pop();
    const opened = await w.send("/api/gate", { body: { link: slug }, cookie: null });
    expect(opened.status).toBe(200);
    // The link is stored only as a hash.
    expect(w.memory.dump()).not.toContain(slug);
  });

  it("decline makes nothing, and a decided request can't be decided again", async () => {
    const w = world({ env: ADMIN });
    await ask(w);
    const [r] = await list(w);
    expect((await decide(w, r.id, "declined")).status).toBe(200);
    expect((await decide(w, r.id, "approved")).status).toBe(409);
    const codes = ((await (await w.send("/api/admin/codes", { headers: asAdmin })).json()) as any).codes;
    expect(codes).toHaveLength(0);
  });

  it("keeps the admin list behind the admin token", async () => {
    const w = world({ env: ADMIN });
    await ask(w);
    expect((await w.send("/api/admin/access-requests", { cookie: null })).status).toBe(401);
    const [r] = await list(w);
    expect((await w.send(`/api/admin/access-requests/${r.id}`, { body: { decision: "approved" }, cookie: null })).status).toBe(401);
  });

  it("deletes a request 30 days after it was made, decided or not", async () => {
    const w = world({ env: ADMIN });
    await ask(w);
    await ask(w, { ...person, email: "bo@example.com" });
    const [a] = await list(w);
    await decide(w, a.id, "declined");
    w.advanceDays(29);
    expect(await list(w)).toHaveLength(2);
    w.advanceDays(1.01);
    expect(await list(w)).toHaveLength(0);
  });

  it("emails the owner through Cloudflare when the binding and address are set", async () => {
    const sent: any[] = [];
    const w = world({ env: { ...ADMIN, NOTIFY_EMAIL_TO: "owner@example.com", NOTIFY_EMAIL_FROM: "ask@example.com", MAILER: { send: async (m: any) => void sent.push(m) } } as any });
    await ask(w);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("owner@example.com");
    expect(sent[0].subject).toContain("Ana Lima, Example Labs");
    expect(sent[0].text).toContain("Nothing has been granted or sent");
  });

  it("still stores the request when the email fails", async () => {
    const w = world({ env: { ...ADMIN, NOTIFY_EMAIL_TO: "owner@example.com", NOTIFY_EMAIL_FROM: "ask@example.com", MAILER: { send: async () => { throw new Error("down"); } } } as any });
    expect((await ask(w)).status).toBe(200);
    expect(await list(w)).toHaveLength(1);
  });
});
