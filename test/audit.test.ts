import { describe, expect, it } from "vitest";
import { chooseTool, validJudgement, type AuditProcess } from "../src/audit-demo";
import { BUNDLE, world } from "./helpers";

// The automation audit on the made-up company in knowledge.example/: the
// model judges how much reasoning each process needs, and code picks the tool.

async function run(w: ReturnType<typeof world>, scenarioId: string) {
  await w.login();
  const res = await w.send("/api/demo/audit/run", { body: { scenarioId } });
  return { status: res.status, data: (await res.json()) as any };
}
const fields = (data: any, label: string) => Object.fromEntries(data.blocks.find((b: any) => b.type === "fields" && b.label === label).rows);
const demo = BUNDLE.demos!.find((d: any) => d.id === "audit") as any;
const sales: AuditProcess[] = demo.scenarios[0].processes;
const base: AuditProcess = { id: "x", name: "x", how: "x", hoursPerWeek: 4, runsPerWeek: 10, systems: ["a", "b"], apis: true, leavesCompany: false };

describe("the rules that pick the tool", () => {
  it("leaves small work alone, whatever the model thought of it", () => {
    expect(chooseTool({ ...base, hoursPerWeek: 0.5 }, "a lot", 1)).toBe("leave");
  });
  it("uses a small flow for rule-based work between two systems with APIs", () => {
    expect(chooseTool(base, "none", 1)).toBe("n8n");
  });
  it("uses a script when there are more systems or no API", () => {
    expect(chooseTool({ ...base, systems: ["a", "b", "c"] }, "none", 1)).toBe("script");
    expect(chooseTool({ ...base, apis: false }, "none", 1)).toBe("script");
  });
  it("brings a model in only as far as the work needs", () => {
    expect(chooseTool(base, "some", 1)).toBe("script+model");
    expect(chooseTool(base, "a lot", 1)).toBe("agent");
  });
});

describe("the check on what the model returned", () => {
  const good = demo.scenarios[0].prepared.items;
  it("accepts the prepared answer", () => expect(validJudgement(good, sales)).toBe(true));
  it("refuses a missing process, an unknown label and a link", () => {
    expect(validJudgement(good.slice(1), sales)).toBe(false);
    expect(validJudgement(good.map((i: any) => (i.id === "s1" ? { ...i, judgement: "lots" } : i)), sales)).toBe(false);
    expect(validJudgement(good.map((i: any) => (i.id === "s1" ? { ...i, why: "see https://example.com" } : i)), sales)).toBe(false);
  });
});

describe("the automation audit", () => {
  it("runs with no model in stub mode and ranks by time freed", async () => {
    const w = world();
    const { status, data } = await run(w, "a-sales");
    expect(status).toBe(200);
    expect(w.modelCalls()).toHaveLength(0);
    const plan = fields(data, "What to build for each process");
    expect(Object.keys(plan)[0]).toBe("Find new companies to contact");
    expect(plan["Find new companies to contact"]).toMatch(/^A script with one model step\./);
    expect(plan["Write the first email to a lead"]).toMatch(/^An agent, with approval before anything is sent\./);
    expect(plan["Log call notes in the CRM"]).toMatch(/^A small n8n flow\./);
    expect(plan["Weekly pipeline screenshot"]).toMatch(/^Leave it\./);
  });

  it("puts a cost next to the time freed, and none where no model runs", async () => {
    const { data } = await run(world(), "a-sales");
    const cost = fields(data, "Time freed against model cost, each week");
    expect(cost["Find new companies to contact"]).toBe("About 5.6 h freed. About $0.50 in model calls (250 runs).");
    expect(cost["Log call notes in the CRM"]).toBe("About 2.7 h freed. No model calls.");
    expect(cost["Weekly pipeline screenshot"]).toBeUndefined();
  });

  it("writes the note in code and names what to count", async () => {
    const { data } = await run(world(), "a-operations");
    const note = data.blocks.find((b: any) => b.type === "output").text;
    expect(note).toContain("Build first: Check supplier invoices against purchase orders. A script with one model step.");
    expect(note).toContain("Count each week: Invoices checked each week, and mismatches found per hundred. If that number goes up, the build worked.");
    expect(note).toContain("That time goes back into the work counted above.");
    expect(note).toContain("Left alone: Rename uploaded files.");
    expect(data.trace.map((s: any) => s.label)).toContain("Choose the tool");
  });

  it("shows what to count before the time freed", async () => {
    const { data } = await run(world(), "a-sales");
    const labels = data.blocks.filter((b: any) => b.type === "fields").map((b: any) => b.label);
    expect(labels.indexOf("What to count to know it worked")).toBeLessThan(labels.indexOf("Time freed against model cost, each week"));
    expect(fields(data, "What to count to know it worked")["Write the first email to a lead"]).toBe("Meetings booked from first emails each week");
  });

  it("is described without its prepared answers", async () => {
    const w = world();
    await w.login();
    const info = (await (await w.send("/api/demo/audit")).json()) as any;
    expect(info).toMatchObject({ type: "flow", flow: "audit", agentName: "Automation audit" });
    expect(JSON.stringify(info)).not.toContain("prepared");
  });
});
