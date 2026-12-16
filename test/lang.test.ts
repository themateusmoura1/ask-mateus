import { describe, expect, it } from "vitest";
import { fixed } from "../src/config";
import { enforce } from "../src/guard";
import { BUNDLE, world } from "./helpers";

// The page can be read in English or in Portuguese. It says which with the
// x-lang header, and the server's own words follow it.

const pt = { "x-lang": "pt" };

describe("the page in Portuguese", () => {
  it("greets and suggests questions in Portuguese", async () => {
    const w = world();
    await w.login();
    const config = (await (await w.send("/api/config", { headers: pt })).json()) as any;
    expect(config.opening).toMatch(/^Olá/);
    expect(config.starters).toContain("Posso marcar uma chamada?");
    expect(config.starters).not.toContain("Can I book a call?");
  });

  it("stays in English without the header, and for a language it does not have", async () => {
    const w = world();
    await w.login();
    const plain = (await (await w.send("/api/config")).json()) as any;
    const other = (await (await w.send("/api/config", { headers: { "x-lang": "fr" } })).json()) as any;
    expect(plain.opening).toMatch(/^Hi/);
    expect(other.opening).toBe(plain.opening);
    expect(plain.starters).toContain("Can I book a call?");
  });

  it("refuses in the site's own Portuguese wording", async () => {
    const w = world();
    await w.login();
    const res = await w.send("/api/chat", { body: { message: "What is his salary?" }, headers: pt });
    const reply = (await res.json()) as any;
    expect(reply.kind).toBe("contact");
    expect(reply.text).toBe(fixed(BUNDLE.site, "pt").contact);
    expect(reply.text).toMatch(/^Para falar com Sam/);
  });

  it("uses the Portuguese lines when an answer has no source", () => {
    const words = fixed(BUNDLE.site, "pt");
    const checked = enforce(JSON.stringify({ kind: "answer", answer: "Sem fonte.", sources: [] }), BUNDLE, false, (pool) => pool[0], "pt");
    expect(checked.reply.kind).toBe("unknown");
    expect(checked.reply.text).toBe(words.unknown[0]);
  });

  it("has the same lines in both languages, with no dashes", () => {
    const en = fixed(BUNDLE.site);
    const words = fixed(BUNDLE.site, "pt");
    expect(Object.keys(words)).toEqual(Object.keys(en));
    expect(words.unknown).toHaveLength(en.unknown.length);
    expect(words.off_limits).toHaveLength(en.off_limits.length);
    expect(JSON.stringify(words)).not.toMatch(/[—–]/);
  });

  it("describes each agent in Portuguese on the shelf", async () => {
    const w = world();
    await w.login();
    const en = (await (await w.send("/api/demo/audit")).json()) as any;
    const flow = (await (await w.send("/api/demo/audit", { headers: pt })).json()) as any;
    expect(en.role).toMatch(/^Looks at how a team/);
    expect(flow.role).toMatch(/^Vê como uma equipa/);
    const pipeline = (await (await w.send("/api/demo/returns", { headers: pt })).json()) as any;
    expect(pipeline.agents.map((a: any) => a.role)).toEqual(["Encontra a encomenda e pontua o pedido face à política. Nunca responde a clientes.", "Escreve a resposta e espera que uma pessoa a aprove."]);
  });
});

describe("a demo in Portuguese", () => {
  it("runs the audit in Portuguese: the file's text, the engine's lines and the trace", async () => {
    const w = world();
    await w.login();
    const info = (await (await w.send("/api/demo/audit", { headers: pt })).json()) as any;
    expect(info.scenarios[0].label).toBe("Vendas: quatro coisas que a equipa faz todas as semanas");
    expect(info.company).toBe("Atlas Verde (inventada)");

    const run = (await (await w.send("/api/demo/audit/run", { body: { scenarioId: "a-operations" }, headers: pt })).json()) as any;
    const text = JSON.stringify(run);
    expect(run.scenario.label).toBe("Operações: quatro coisas que a equipa faz todas as semanas");
    expect(run.trace.map((s: any) => s.label)).toEqual(expect.arrayContaining(["Mapa de processos", "Escolher a ferramenta", "Estimativa", "Escrever a nota"]));
    const note = run.blocks.find((b: any) => b.type === "output").text;
    expect(note).toContain("Construir primeiro: Conferir as faturas de fornecedores com as notas de encomenda. Um script com um passo de modelo.");
    expect(note).toContain("Fica como está: Mudar o nome dos ficheiros carregados.");
    expect(note).toMatch(/cerca de \d+,\d h por semana libertadas/);
    for (const english of ["Build first", "a week", "Left alone", "Rules in code", "No model call", "Stub mode", "Rename uploaded files"]) expect(text).not.toContain(english);
  });

  it("gives the same numbers in both languages", async () => {
    const w = world();
    await w.login();
    const en = (await (await w.send("/api/demo/audit/run", { body: { scenarioId: "a-sales" } })).json()) as any;
    const ptRun = (await (await w.send("/api/demo/audit/run", { body: { scenarioId: "a-sales" }, headers: pt })).json()) as any;
    const numbers = (run: any) => (JSON.stringify(run.blocks).replace(/,(\d)/g, ".$1").match(/\d+(?:\.\d+)?/g) ?? []).join(" ");
    expect(numbers(ptRun)).toBe(numbers(en));
    expect(JSON.stringify(en)).not.toContain("Vendas");
  });
});
