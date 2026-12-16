import { describe, expect, it } from "vitest";
import { countable } from "../src/flow-demo";
import { LIVE, world } from "./helpers";

// The four "one agent, one job" demos, run by a Portuguese visitor. The file's
// text, the engine's own lines and the trace all come out in Portuguese, and
// nothing the code decides changes with the language.

const pt = { "x-lang": "pt" };
type World = ReturnType<typeof world>;

async function run(w: World, demo: string, scenarioId: string, headers?: Record<string, string>) {
  await w.login();
  return (await (await w.send(`/api/demo/${demo}/run`, { body: { scenarioId }, headers })).json()) as any;
}
const labels = (data: any) => data.trace.map((s: any) => s.label);
const block = (data: any, type: string) => data.blocks.find((b: any) => b.type === type);
/** Every number shown, in order. References are random, so they are left out. */
const numbers = (data: any) => (JSON.stringify(data.blocks).replace(/(HO|AP)-[0-9A-F]{8}/g, "").match(/\d+/g) ?? []).join(" ");
const shape = (data: any) => [data.blocks.map((b: any) => [b.type, b.after, b.tone ?? ""]), data.trace.map((s: any) => s.status), data.needsDecision];

// English the engines and the example files use, none of which a Portuguese visitor should meet.
const ENGLISH = [
  "Model:", "Stub mode", "No model call", "Check the", "made up", "made-up", "hands over", "Hand-over", "Hand over", "the team", "approved pages", "knowledge base", "answers", "Reference",
  "Accepted", "Status", "A customer", "articles", "article", "An email", "Details", "not given", "Draft", "Approval", "Approved", "Rejected", "by a person", "Send", "Nothing is",
  "The task", "Builder", "Reviewer", "verdict", "version", "Done", " items", "corrections", "Remove", "words", "Delivery", "working days", "Quote", "Customer", "Quantity", "Needed by", "Where",
  " the ", " and ", " is ", " to ",
];
// The names of the agents and of the demo are not translated, so they are taken out before looking for English.
const withoutNames = (data: any) => JSON.stringify(data).replace(/Support agent|Client agent|Builder and reviewer/g, "");
const expectNoEnglish = (data: any) => {
  const text = withoutNames(data);
  for (const english of ENGLISH) expect(text, english).not.toContain(english);
  expect(text).not.toMatch(/[—–]/);
};

describe("the company assistant in Portuguese", () => {
  it("answers from a page, in Portuguese", async () => {
    const data = await run(world(), "desk", "q-delivery", pt);
    expect(data.scenario.label).toBe("Quanto tempo demora a chegar uma mesa feita por encomenda?");
    expect(block(data, "message").label).toBe("Uma pergunta para a equipa");
    expect(block(data, "answer")).toMatchObject({ label: "Hub responde", source: { title: "Prazos de entrega" } });
    expect(block(data, "answer").text).toContain("4 a 6 semanas");
    expect(labels(data)).toEqual(["Hub: ler a mensagem", "Hub: procurar na base de conhecimento da empresa", "Modelo: responder a partir das páginas", "Verificar a resposta"]);
    expect(data.trace[2].detail).toMatch(/^Modo de teste/);
    expectNoEnglish(data);
  });

  it("hands a task over, with the receipt and the permissions in Portuguese", async () => {
    const data = await run(world(), "desk", "t-invoice", pt);
    const rows = Object.fromEntries(block(data, "fields").rows);
    expect(block(data, "fields").label).toBe("Recibo da passagem");
    expect(rows).toMatchObject({ De: "Hub", Para: "Agente pessoal da Inês", Título: "Enviar uma fatura outra vez", Estado: "Aceite" });
    expect(rows["Referência"]).toMatch(/^HO-[0-9A-F]{8}$/);
    expect(block(data, "handover").text).toBe("Hub passa a tarefa. Quem a recebe: Agente pessoal da Inês");
    const permissions = data.trace.find((s: any) => s.label === "Agente pessoal da Inês: verificar as próprias permissões");
    expect(permissions.detail).toContain("Pode: ler documentos das finanças, escrever rascunhos de emails para a Inês. Não pode: enviar nada sem a Inês, ler os chats de outras pessoas.");
    expectNoEnglish(data);
  });

  it("says it does not know, in Portuguese", async () => {
    const data = await run(world(), "desk", "q-private", pt);
    expect(block(data, "note")).toMatchObject({ tone: "stop", title: "Não está na base de conhecimento da empresa" });
    expectNoEnglish(data);
  });
});

describe("the support agent in Portuguese", () => {
  it("answers from an article, in Portuguese", async () => {
    const data = await run(world(), "support", "q-code", pt);
    expect(block(data, "message").label).toBe("Um cliente pergunta");
    expect(block(data, "answer").source.title).toBe("Onde encontrar e usar o código do jogo");
    expect(block(data, "answer").text).toContain("dentro da tampa da caixa");
    expect(labels(data)).toEqual(expect.arrayContaining(["Procurar nos artigos de ajuda", "Modelo: responder a partir dos artigos", "Verificar a resposta"]));
    expectNoEnglish(data);
  });

  it("hands over to a person, in Portuguese", async () => {
    const data = await run(world(), "support", "q-refund", pt);
    expect(block(data, "handover").text).toBe("Support agent passa a uma pessoa");
    expect(block(data, "note").title).toBe("Passado a uma pessoa");
    expect(labels(data)).toContain("Passar a uma pessoa");
    expectNoEnglish(data);
  });
});

describe("the client agent in Portuguese", () => {
  it("records the job and drafts the reply in Portuguese", async () => {
    const data = await run(world(), "intake", "e-complete", pt);
    expect(block(data, "message")).toMatchObject({ label: "Chega um email", from: "compras@hotel-miradouro.example", subject: "Orçamento para 40 mesas de cabeceira em carvalho" });
    expect(Object.fromEntries(block(data, "fields").rows)).toEqual({ Cliente: "Hotel Miradouro (inventado)", "O que pretende": "Mesas de cabeceira em carvalho, 45 cm de largura, uma gaveta", Quantidade: "40", "Para quando": "15 de março", Onde: "Braga" });
    expect(block(data, "draft")).toMatchObject({ label: "Rascunho da resposta", to: "compras@hotel-miradouro.example" });
    expect(data.draft.body).toMatch(/^Bom dia,/);
    expect(labels(data).at(-1)).toBe("Ponto de aprovação");
    expect(data.trace.at(-1).detail).toContain("por isso o agente para.");
    // The same words as the two personal assistants use, not the English one.
    expect(data.trace[0]).toMatchObject({ label: "Espaço de trabalho", detail: "O espaço de trabalho da Oficina Norte (inventada). Um espaço de trabalho por cliente: os seus dados, as suas ligações, nada partilhado com outro cliente." });
    expect(JSON.stringify(data)).not.toMatch(/[Ww]orkspace|pára/);
    expect(data.needsDecision).toBe(true);
    expectNoEnglish(data);
  });

  it("shows what the email did not say in Portuguese, while the marker itself stays as it is", async () => {
    const data = await run(world(), "intake", "e-missing", pt);
    const rows = Object.fromEntries(block(data, "fields").rows);
    expect(rows.Quantidade).toBe("sem indicação");
    expect(rows["Para quando"]).toBe("sem indicação");
    expect(rows.Onde).toBe("Guimarães");
    expectNoEnglish(data);
  });

  it("writes the approval record in Portuguese, over the same words", async () => {
    const w = world();
    const data = await run(w, "intake", "e-complete", pt);
    const decide = async (decision: string) => (await (await w.send("/api/demo/intake/decide", { body: { scenarioId: "e-complete", decision, draft: data.draft }, headers: pt })).json()) as any;
    const yes = await decide("approve");
    expect(yes.record).toMatchObject({ decision: "approve" });
    expect(yes.trace.map((s: any) => [s.label, s.status])).toEqual([["Registo de aprovação", "ok"], ["Enviar", "ok"]]);
    expect(yes.trace[0].detail).toMatch(/^Aprovado por uma pessoa\. Registo AP-[0-9A-F]{8}, ligado a um identificador único do destinatário, do assunto e do texto/);
    const no = await decide("reject");
    expect(no.record.covers).toBe(yes.record.covers);
    expect(no.trace[0].detail).toMatch(/^Rejeitado por uma pessoa/);
    expect(no.trace.map((s: any) => s.status)).toEqual(["blocked", "blocked"]);
    expectNoEnglish(yes.trace);
    expectNoEnglish(no.trace);
  });

  it("asks the model for Portuguese, keeps the marker for a missing field, and drops a sentence that says nothing is missing", async () => {
    const said = {
      fields: { customer: "Hotel Miradouro", request: "Mesas de cabeceira", quantity: "Not given.", deadline: "15 de março", site: "Braga" },
      reply_subject: "O seu pedido",
      reply_body: "Recebemos o seu pedido de mesas de cabeceira. Não falta nenhuma informação. Alguém da equipa vai responder.",
    };
    const w = world({ env: LIVE, modelSays: () => said });
    const data = await run(w, "intake", "e-complete", pt);
    const system = String(w.modelCalls()[0].body.system);
    expect(system).toContain("European Portuguese");
    expect(system).toContain('still exactly "not given"');
    expect(Object.fromEntries(block(data, "fields").rows).Quantidade).toBe("sem indicação");
    expect(data.draft.body).toBe("Recebemos o seu pedido de mesas de cabeceira. Alguém da equipa vai responder.");
  });
});

describe("the builder and the reviewer in Portuguese", () => {
  it("runs the whole round in Portuguese", async () => {
    const data = await run(world(), "review", "t-upload", pt);
    const [first, second] = data.blocks.filter((b: any) => b.type === "checklist");
    expect(first.label).toBe("Revisor: veredicto");
    expect(first.items.map((i: any) => [i.label, i.pass])).toEqual([
      ["No máximo 25 palavras", true],
      ["Sem pontos de exclamação, e sem 'por favor', 'desculpe' ou 'desculpa'", false],
      ["Diz o que a pessoa deve fazer a seguir", false],
      ["Não culpa a pessoa", true],
      ["Sem códigos técnicos nem jargão", false],
    ]);
    expect(first.items[1].note).toBe("Retirar o ponto de exclamação.");
    expect(second.items.every((i: any) => i.pass)).toBe(true);
    expect(block(data, "handover").text).toBe("O Revisor devolve 3 correções ao Construtor");
    expect(data.blocks.at(-1)).toMatchObject({ title: "Concluído", text: "Foi precisa uma ronda de correções." });
    expect(labels(data)).toEqual(expect.arrayContaining(["Construtor: começar", "Modelo: Construtor escreve", "Revisor: começar do zero", "Revisor: verificar com a lista", "Construtor: corrigir", "Revisor: verificar outra vez", "Concluído"]));
    expect(data.trace.find((s: any) => s.label === "Revisor: verificar com a lista").detail).toBe("3 de 5 pontos falharam. O trabalho volta para trás.");
    expectNoEnglish(data);
    expectNoEnglish(await run(world(), "review", "t-empty", pt));
  });

  it("writes one correction and one failing item in the singular, in both languages", async () => {
    // The reviewer model fails the last item twice. Everything else passes.
    const says = (body: any) => (String(body.system).includes("reviewer agent") ? { items: [0, 1, 2, 3, 4].map((i) => ({ pass: i !== 4, note: i === 4 ? "x" : "" })) } : { output: "A fotografia tem mais de 10 MB. Escolha uma mais pequena." });
    const other = await run(world({ env: LIVE, modelSays: says }), "review", "t-upload", pt);
    expect(block(other, "handover").text).toBe("O Revisor devolve 1 correção ao Construtor");
    expect(other.trace.find((s: any) => s.label === "Revisor: verificar outra vez").detail).toBe("1 ponto ainda falha. O trabalho não está concluído e voltaria para trás outra vez.");
    const en = await run(world({ env: LIVE, modelSays: says }), "review", "t-upload");
    expect(block(en, "handover").text).toBe("Reviewer sends 1 correction back to Builder");
    expect(en.trace.find((s: any) => s.label === "Reviewer: check again").detail).toBe("1 item still fails. The work is not done and would go back again.");
  });

  it("tells the reviewer that the task's own words are allowed", async () => {
    const w = world({ env: LIVE, modelSays: (body: any) => (String(body.system).includes("reviewer agent") ? { items: [0, 1, 2, 3, 4].map(() => ({ pass: true, note: "" })) } : { output: "This photo is over 10 MB. Choose a smaller one." }) });
    await run(w, "review", "t-upload");
    const system = String(w.modelCalls()[1].body.system);
    expect(system).toContain("A word, number or unit that appears in the task is allowed in the work, and is never jargon or a technical code.");
    expect(system).toContain("Judge only against the items of this list");
    expect(JSON.stringify(w.modelCalls()[1].body.messages)).toContain("over 10 MB");
  });

  it("counts the Portuguese words in code when the model writes in Portuguese", async () => {
    const seen: any[] = [];
    const w = world({
      env: LIVE,
      modelSays: (body) => {
        seen.push(body);
        if (!String(body.system).includes("reviewer agent")) return { output: seen.length === 1 ? "Pedimos desculpa, por favor tente outra vez." : "A fotografia é grande demais. Escolha uma mais pequena." };
        // The reviewer model lets everything through. The code does not.
        return { items: [0, 1, 2, 3, 4].map(() => ({ pass: true, note: "" })) };
      },
    });
    const data = await run(w, "review", "t-upload", pt);
    expect(seen).toHaveLength(4);
    expect(String(seen[0].system)).toContain("European Portuguese");
    expect(String(seen[1].system)).toContain("2. Sem pontos de exclamação");
    const [first, second] = data.blocks.filter((b: any) => b.type === "checklist");
    expect(first.items[1]).toMatchObject({ pass: false, note: 'Retirar "por favor" e "desculpa".' });
    expect(JSON.stringify(seen[2].messages)).toContain("Retirar");
    expect(second.items.every((i: any) => i.pass)).toBe(true);
    expect(data.blocks.at(-1).title).toBe("Concluído");
  });

  it("reads a Portuguese checklist item only for a Portuguese visitor", () => {
    const limit = "No máximo 5 palavras";
    expect(countable(limit, "uma duas três quatro cinco seis", "pt")).toEqual({ pass: false, note: "6 palavras. O limite é 5." });
    expect(countable(limit, "uma duas três", "pt")).toEqual({ pass: true, note: "" });
    expect(countable(limit, "uma duas três quatro cinco seis")).toBeNull();
    const banned = "Sem pontos de exclamação, e sem 'por favor', 'desculpe' ou 'desculpa'";
    expect(countable(banned, "Escolha uma fotografia mais pequena.", "pt")).toEqual({ pass: true, note: "" });
    expect(countable(banned, "Desculpe! Tente outra vez.", "pt")).toEqual({ pass: false, note: 'Retirar o ponto de exclamação e "desculpe".' });
    // A longer word that only starts the same way is not the banned word.
    expect(countable(banned, "Desculpemos o atraso.", "pt")?.pass).toBe(true);
    expect(countable("Não culpa a pessoa", "qualquer coisa", "pt")).toBeNull();
    // The English item still works the same for a Portuguese visitor whose file has no Portuguese list.
    expect(countable("At most 25 words", "one two", "pt")).toEqual({ pass: true, note: "" });
  });
});

describe("the same run in both languages", () => {
  const all = [["desk", "q-delivery"], ["desk", "t-invoice"], ["desk", "q-private"], ["support", "q-code"], ["support", "q-piece"], ["support", "q-refund"], ["intake", "e-complete"], ["intake", "e-missing"], ["review", "t-upload"], ["review", "t-empty"]];

  it("gives the same numbers, the same blocks and the same step results", async () => {
    for (const [demo, scenario] of all) {
      const en = await run(world(), demo, scenario);
      const other = await run(world(), demo, scenario, pt);
      expect(numbers(other), `${demo} ${scenario}`).toBe(numbers(en));
      expect(shape(other), `${demo} ${scenario}`).toEqual(shape(en));
    }
  });

  it("leaves the English run in English", async () => {
    const text = JSON.stringify(await Promise.all(all.map(([demo, scenario]) => run(world(), demo, scenario))));
    for (const portuguese of ["Modelo:", "Verificar", "inventad", "Referência", "sem indicação", "Concluído", "Revisor", "Rascunho"]) expect(text).not.toContain(portuguese);
    expect(text).toContain('"not given"');
  });

  it("describes each demo in Portuguese before it runs", async () => {
    const w = world();
    await w.login();
    const titles: string[] = [];
    for (const demo of ["desk", "support", "intake", "review"]) {
      const info = (await (await w.send(`/api/demo/${demo}`, { headers: pt })).json()) as any;
      titles.push(info.title);
      expectNoEnglish(info);
    }
    expect(titles).toEqual(["O assistente da empresa, a passar trabalho", "Um agente de suporte treinado com uma base de conhecimento", "Um agente de cliente, com o ponto de aprovação", "Construtor e revisor"]);
  });
});
