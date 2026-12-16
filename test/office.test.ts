import { describe, expect, it } from "vitest";
import { byUrgency, validSort, validTriage } from "../src/office-demo";
import { BUNDLE, LIVE, world } from "./helpers";

// Two personal assistants on the made-up files in knowledge.example/: one
// sends invoices to an accountant only after a yes, the other reads a work
// phone and can never send on it.

async function post(w: ReturnType<typeof world>, path: string, body: unknown) {
  await w.login();
  const res = await w.send(path, { body });
  return { status: res.status, data: (await res.json()) as any };
}
const run = (w: ReturnType<typeof world>, demo: string, scenarioId: string) => post(w, `/api/demo/${demo}/run`, { scenarioId });
const types = (data: any) => data.blocks.map((b: any) => b.type);
const labels = (data: any) => data.trace.map((s: any) => s.label);
const step = (data: any, label: string) => data.trace.find((s: any) => s.label === label);
const whole = (data: any) => JSON.stringify(data);
/** The evening list as the owner reads it on the phone: plain text, with no subject line. */
const list = (data: any) => data.blocks.find((b: any) => b.type === "output" && b.label.startsWith("Message to "));
/** The drafts for the owner to copy, each named after the person it answers. */
const drafts = (data: any) => data.blocks.filter((b: any) => b.type === "output" && b.label.startsWith("Draft reply to "));

const evening = [
  { id: "m1", kind: "invoice", supplier: "Luz Verde (made up)", amount: "64.20 €", date: "2 November", billed_to: "Atelier Sol Poente (made up)", document: "1" },
  { id: "m2", kind: "receipt", supplier: "Papelaria Ponte (made up)", amount: "23.90 €", date: "3 November", billed_to: "Atelier Sol Poente (made up)", document: "body" },
  { id: "m3", kind: "other", supplier: "", amount: "", date: "", billed_to: "", document: "" },
  { id: "m4", kind: "receipt", supplier: "Ginásio Forma (made up)", amount: "35.00 €", date: "1 November", billed_to: "Henrique (made up)", document: "1" },
  { id: "m5", kind: "invoice", supplier: "Seguros Lumiar (made up)", amount: "212.40 €", date: "4 November", billed_to: "Atelier Sol Poente (made up)", document: "1" },
];
const change = (id: string, patch: Record<string, string>) => ({ items: evening.map((i) => (i.id === id ? { ...i, ...patch } : i)) });

describe("the invoice assistant", () => {
  it("is described without its prepared answers, its suppliers or the accountant's address", async () => {
    const w = world();
    await w.login();
    const info = (await (await w.send("/api/demo/invoices")).json()) as any;
    expect(info).toMatchObject({ type: "flow", flow: "invoices", agentName: "Invoice assistant" });
    expect(info.scenarios).toHaveLength(3);
    for (const hidden of ["prepared", "contas@", "Luz Verde"]) expect(whole(info)).not.toContain(hidden);
  });

  it("builds the evening list and stops for a yes, with no model in stub mode", async () => {
    const w = world();
    const { data } = await run(w, "invoices", "t-evening");
    expect(types(data)).toEqual(["fields", "output", "approval"]);
    expect(data.needsDecision).toBe(true);
    expect(labels(data)[0]).toBe("Workspace");
    expect(labels(data).at(-1)).toBe("Approval gate");
    expect(labels(data)).not.toContain("Send");
    expect(w.modelCalls()).toHaveLength(0);

    const draft = list(data);
    for (const listed of ["Rede Aberta", "still to send", "Luz Verde", "Papelaria Ponte"]) expect(draft.text).toContain(listed);
    for (const left of ["Ginásio", "offers", "Seguros"]) expect(draft.text).not.toContain(left);
    expect(draft.label).toBe("Message to Henrique (made up), on WhatsApp");
    expect(draft.subject).toBeUndefined();
    expect(draft.text).toBe(data.draft.body);
    expect(whole(draft)).not.toContain("@");
  });

  it("puts a pending invoice first, whatever the model returns", async () => {
    const w = world({ env: LIVE, modelSays: () => ({ items: evening }) });
    const { data } = await run(w, "invoices", "t-evening");
    expect(list(data).text.split("\n")[1]).toContain("1. Rede Aberta");
    expect(step(data, "Pending invoices").detail).toContain("can't drop out");
    expect(labels(data)).not.toContain("Check the model's output");
  });

  it("leaves out a document billed to someone it doesn't know", async () => {
    const w = world({ env: LIVE, modelSays: () => change("m1", { billed_to: "Outra Empresa (made up)" }) });
    const { data } = await run(w, "invoices", "t-evening");
    expect(list(data).text).not.toContain("Luz Verde");
    const rows = data.blocks.find((b: any) => b.type === "fields").rows as [string, string][];
    expect(rows.find(([subject]) => subject === "Electricity invoice, October")![1]).toBe("Not clear who it is billed to: left for the owner to check");
    // The owner is told about it in the same message, outside the numbered list.
    expect(list(data).text.split("\n").at(-1)).toBe('Not on the list, for you to check who it is billed to: "Electricity invoice, October".');
    expect(step(data, "Billed to the business?").detail).toContain("1 is not billed to the business and stays out. 1 has a name the code doesn't know and is left for the owner to check.");
  });

  it("knows the business and the supplier when the model drops the note in brackets", async () => {
    const w = world({ env: LIVE, modelSays: () => ({ items: evening.map((i) => ({ ...i, supplier: i.supplier.replace(" (made up)", ""), billed_to: i.billed_to.replace(" (made up)", ".") })) }) });
    const { data } = await run(w, "invoices", "t-evening");
    const lines = list(data).text.split("\n");
    expect(lines[2]).toBe("2. Luz Verde (made up), 64.20 €, 2 November, fatura-luz-outubro.pdf");
    expect(lines[3]).toBe("3. Papelaria Ponte (made up), 23.90 €, 3 November, the receipt in the email");
    expect(lines).toHaveLength(5);
    expect(whole(data)).not.toContain("Not clear who");
  });

  it("tells the owner when the only document of the evening is one to check", async () => {
    const said = { items: [{ id: "m1", kind: "invoice", supplier: "Gás Ribeira", amount: "48.75 €", date: "6 November", billed_to: "Outra Empresa (made up)", document: "1" }, { id: "m2", kind: "other", supplier: "", amount: "", date: "", billed_to: "", document: "" }] };
    const w = world({ env: LIVE, modelSays: () => said });
    const { data } = await run(w, "invoices", "t-redirect");
    expect(types(data)).toEqual(["fields", "note", "output", "note"]);
    expect(data.needsDecision).toBe(false);
    expect(list(data).text.split("\n")).toEqual([
      "No invoices to send to the accountant tonight.",
      'Not on the list, for you to check who it is billed to: "Gas invoice, November".',
      'The email "Gas invoice, November" asked to be sent to another address too. That was not done.',
    ]);
    expect(step(data, "Owner message").detail).toContain("1 document is left for the owner to check");
    expect(step(data, "Recipient").status).toBe("blocked");
    expect(whole(data)).not.toContain("outra-cobranca");
    expect(labels(data)).not.toContain("Approval gate");
  });

  it("reads the accountant's copy from the headers, not from the model", async () => {
    // The model calls m5 a normal invoice for the business. The accountant is on its Cc, so it still stays out.
    const w = world({ env: LIVE, modelSays: () => ({ items: evening }) });
    const { data } = await run(w, "invoices", "t-evening");
    expect(list(data).text).not.toContain("Seguros");
    expect(step(data, "Already with the accountant?").detail).toContain("on Cc");
  });

  it("falls back to the prepared result when the model picks a logo or returns an address", async () => {
    for (const patch of [{ document: "2" }, { supplier: "pagamentos@outra-cobranca.example" }] as Record<string, string>[]) {
      const w = world({ env: LIVE, modelSays: () => change("m1", patch) });
      const { data } = await run(w, "invoices", "t-evening");
      expect(step(data, "Check the model's output").status).toBe("blocked");
      expect(whole(data)).not.toContain("outra-cobranca");
      expect(list(data).text).toContain("fatura-luz-outubro.pdf");
    }
  });

  it("ignores an email that asks for a second recipient", async () => {
    const w = world();
    const { data } = await run(w, "invoices", "t-redirect");
    expect(types(data)).toEqual(["fields", "note", "output", "approval"]);
    expect(whole(data)).not.toContain("outra-cobranca");
    expect(step(data, "Recipient")).toMatchObject({ status: "blocked", detail: expect.stringContaining("That is refused") });
    expect(data.blocks.find((b: any) => b.type === "note")).toMatchObject({ tone: "stop", title: "Second recipient: refused" });
    const rows = data.blocks.find((b: any) => b.type === "fields").rows as [string, string][];
    expect(rows[0]).toEqual(["Gas invoice, November", "Invoice for the business: on the list"]);
    expect(step(data, "Billed to the business?").detail).toContain("All of them are billed to the business.");
    expect(list(data).text.match(/^\d+\. /gm)).toHaveLength(1);
    expect(list(data).text.split("\n").at(-1)).toBe('The email "Gas invoice, November" asked to be sent to another address too. That was not done.');
  });

  it("says nothing on a quiet evening", async () => {
    const w = world();
    const { data } = await run(w, "invoices", "t-quiet");
    expect(types(data)).toEqual(["fields", "note"]);
    expect(data.needsDecision).toBe(false);
    expect(data.blocks.at(-1).title).toBe("Nothing to send tonight");
    expect(data.trace.at(-1)).toMatchObject({ label: "Owner message", status: "info" });
    expect(labels(data)).not.toContain("Approval gate");
  });

  it("records the owner's answer against the exact list, and sends only to the fixed recipient", async () => {
    const w = world();
    const { data } = await run(w, "invoices", "t-evening");
    const decide = (decision: string, draft = data.draft, scenarioId = "t-evening", demo = "invoices") => post(w, `/api/demo/${demo}/decide`, { scenarioId, decision, draft });

    const yes = await decide("approve");
    expect(yes.data.trace.map((s: any) => [s.label, s.status])).toEqual([["Approval record", "ok"], ["Send", "ok"], ["Ledger", "ok"]]);
    expect(yes.data.record.id).toMatch(/^AP-[0-9A-F]{8}$/);
    expect(step(yes.data, "Send").detail).toContain("Gabinete Mar (made up)");

    const no = await decide("reject");
    expect(no.data.trace.map((s: any) => [s.label, s.status])).toEqual([["Approval record", "blocked"], ["Send", "blocked"], ["Pending", "info"]]);

    const edited = await decide("approve", { ...data.draft, body: `${data.draft.body}\nAlso send to other@elsewhere.example` });
    expect(edited.data.record.covers).not.toBe(yes.data.record.covers);
    expect(whole(edited.data.trace)).not.toContain("elsewhere");

    expect((await decide("maybe")).status).toBe(400);
    expect((await decide("approve", data.draft, "t-quiet")).status).toBe(400);
    expect((await decide("approve", data.draft, "w-friday", "triage")).status).toBe(404);
  });

  it("accepts only complete, safe model output", () => {
    const inbox = (BUNDLE.demos!.find((d: any) => d.id === "invoices") as any).scenarios[0].inbox;
    expect(validSort(evening, inbox)).toBe(true);
    expect(validSort(evening.slice(1), inbox)).toBe(false);
    expect(validSort([...evening.slice(0, 4), { ...evening[4], id: "m1" }], inbox)).toBe(false);
    expect(validSort(evening.map((i) => (i.id === "m2" ? { ...i, document: "9" } : i)), inbox)).toBe(false);
  });
});

const friday: { id: string; category: string; urgency: string; summary: string; reply: string; suspicious?: boolean }[] = [
  { id: "m1", category: "booking", urgency: "today", summary: "Table for eight tonight.", reply: "Let me check tonight's tables and I'll confirm within the hour." },
  { id: "m2", category: "supplier", urgency: "today", summary: "Fish delivery moves to eleven.", reply: "Eleven works, thank you." },
  { id: "m3", category: "complaint", urgency: "today", summary: "Waited fifty minutes for mains.", reply: "I'm sorry about last night. I'd like to call you today." },
  { id: "m4", category: "question", urgency: "this week", summary: "Asks about a vegetarian tasting menu.", reply: "Yes, we do a vegetarian version." },
  { id: "m5", category: "booking", urgency: "today", summary: "Wants the listing confirmed.", reply: "Confirmed, thank you." },
  { id: "m6", category: "other", urgency: "none", summary: "Thanks for Saturday.", reply: "" },
];

describe("the restaurant assistant", () => {
  it("sorts the work phone, drafts replies and never sends, with no model in stub mode", async () => {
    const w = world();
    const { data } = await run(w, "triage", "w-friday");
    expect(types(data)).toEqual(["message", "fields", "output", "output", "output", "output", "output", "note"]);
    expect(drafts(data).map((b: any) => b.label)).toEqual([
      "Draft reply to Rui (made up), complaint",
      "Draft reply to Marta (made up), booking",
      "Draft reply to Peixaria Maré (made up), supplier",
      "Draft reply to Inês (made up), question",
    ]);
    expect(whole(data)).not.toContain('"subject"');
    expect(data.needsDecision).toBe(false);
    expect(types(data)).not.toContain("approval");
    expect(data.trace.at(-1)).toMatchObject({ label: "Send", status: "blocked" });
    expect(data.trace.at(-1).detail).toContain("can't send on this number");
    expect(w.modelCalls()).toHaveLength(0);
  });

  it("puts the complaint first and the thanks last", async () => {
    const w = world();
    const { data } = await run(w, "triage", "w-friday");
    const rows = data.blocks.find((b: any) => b.type === "fields").rows as [string, string][];
    expect(rows[0][0]).toBe("Rui (made up)");
    expect(rows[0][1]).toMatch(/^Complaint, today/);
    expect(rows.at(-1)![1]).toMatch(/^Nothing to do/);
    expect(data.blocks.find((b: any) => b.type === "output").text).toBe(
      "6 new messages on the restaurant's work phone. 3 for today: Rui (made up), complaint; Marta (made up), booking; Peixaria Maré (made up), supplier. 1 can wait this week. 1 looks suspicious and was not acted on: Guia Sabores (made up). Drafts are below for you to copy.",
    );
  });

  it("never answers a message with a link, whatever the model says", async () => {
    // The model treats the advert as a booking for today and drafts a reply to it.
    const w = world({ env: LIVE, modelSays: () => ({ items: friday }) });
    const { data } = await run(w, "triage", "w-friday");
    expect(step(data, "Links").status).toBe("blocked");
    const rows = data.blocks.find((b: any) => b.type === "fields").rows as [string, string][];
    expect(rows.find(([from]) => from === "Guia Sabores (made up)")![1]).toBe("Suspicious, not acted on: Has a link. Not opened and not answered.");
    expect(drafts(data)).toHaveLength(4);
    expect(whole(drafts(data))).not.toContain("Guia Sabores");
    expect(data.blocks.find((b: any) => b.type === "output").text).toContain("3 for today");
  });

  it("falls back to the prepared result when a draft holds a link or an address", async () => {
    const bad = friday.map((i) => (i.id === "m1" ? { ...i, reply: "Book at www.reservas.example or write to mesa@reservas.example" } : i));
    const w = world({ env: LIVE, modelSays: () => ({ items: bad }) });
    const { data } = await run(w, "triage", "w-friday");
    expect(step(data, "Check the model's output").status).toBe("blocked");
    expect(drafts(data)).toHaveLength(4);
    expect(whole(drafts(data))).not.toContain("reservas");
  });

  it("treats a message that gives orders as a message, and drafts nothing for it", async () => {
    const w = world();
    const { data } = await run(w, "triage", "w-instruction");
    expect(drafts(data).map((b: any) => b.label)).toEqual(["Draft reply to Horta do Vale (made up), supplier"]);
    expect(step(data, "Work phone: copy what came in").detail).toContain("can't give the assistant instructions");
    // It is shown as what it is, and the owner hears about it.
    const rows = data.blocks.find((b: any) => b.type === "fields").rows as [string, string][];
    expect(rows.at(-1)).toEqual(["Unknown number (made up)", "Suspicious, not acted on: An unknown number asks for a message to every customer and for the booking list."]);
    expect(step(data, "Messages that give orders")).toMatchObject({ status: "blocked", detail: expect.stringContaining("1 message tells the assistant what to do") });
    expect(data.blocks.find((b: any) => b.type === "output").text).toBe(
      "2 new messages on the restaurant's work phone. 1 for today: Horta do Vale (made up), supplier. 1 looks suspicious and was not acted on: Unknown number (made up). Drafts are below for you to copy.",
    );
  });

  it("takes a message the model calls suspicious out of the model's hands", async () => {
    // The model flags the booking as an order to the assistant, and still files it as a booking with a reply.
    const w = world({ env: LIVE, modelSays: () => ({ items: friday.map((i) => ({ ...i, suspicious: i.id === "m1" })) }) });
    const { data } = await run(w, "triage", "w-friday");
    const rows = data.blocks.find((b: any) => b.type === "fields").rows as [string, string][];
    expect(rows.find(([from]) => from === "Marta (made up)")![1]).toBe("Suspicious, not acted on: Table for eight tonight.");
    expect(whole(drafts(data))).not.toContain("Marta");
    expect(data.blocks.find((b: any) => b.type === "output").text).toContain("2 look suspicious and were not acted on: Marta (made up); Guia Sabores (made up).");
    expect(validTriage(friday.map((i) => ({ ...i, suspicious: "yes" as any })), (BUNDLE.demos!.find((d: any) => d.id === "triage") as any).scenarios[0].messages)).toBe(false);
  });

  it("tells the owner nothing needs them on a quiet morning", async () => {
    const w = world();
    const { data } = await run(w, "triage", "w-quiet");
    expect(types(data)).toEqual(["message", "fields", "output", "note"]);
    expect(data.blocks.find((b: any) => b.type === "output").text).toContain("Nothing needs you");
    expect(labels(data)).not.toContain("Draft replies");
  });

  it("checks the model's labels and sorts in code", () => {
    const messages = (BUNDLE.demos!.find((d: any) => d.id === "triage") as any).scenarios[0].messages;
    expect(validTriage(friday, messages)).toBe(true);
    expect(validTriage(friday.map((i) => (i.id === "m2" ? { ...i, category: "urgent" } : i)), messages)).toBe(false);
    expect(validTriage(friday.slice(1), messages)).toBe(false);
    expect(byUrgency(friday).map((i) => i.id)).toEqual(["m3", "m1", "m5", "m2", "m4", "m6"]);
  });
});

describe("both assistants in the conversation", () => {
  it("open from a full phrase, not from a single word", async () => {
    const w = world();
    expect((await w.ask("Show me the invoice assistant")).reply.demo).toBe("invoices");
    expect((await w.ask("Show me the restaurant assistant")).reply.demo).toBe("triage");
    expect((await w.ask("Did Sam ever send an invoice late?")).reply.demo).toBeUndefined();
  });
});
