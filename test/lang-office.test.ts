import { describe, expect, it } from "vitest";
import { LIVE, world } from "./helpers";

// The two personal assistants, run by a Portuguese visitor on the made-up
// files in knowledge.example/: the file's text, the engine's own lines and the
// trace all come out in Portuguese, and the logic gives the same result.

const pt = { "x-lang": "pt" };

async function run(demo: string, scenarioId: string, headers?: Record<string, string>) {
  const w = world();
  await w.login();
  const res = await w.send(`/api/demo/${demo}/run`, { body: { scenarioId }, headers });
  return { w, data: (await res.json()) as any };
}
const labels = (data: any) => data.trace.map((s: any) => s.label);
const step = (data: any, label: string) => data.trace.find((s: any) => s.label === label);
const types = (data: any) => data.blocks.map((b: any) => b.type);
/** Every number in the result, with the Portuguese decimal comma read as a point. */
const numbers = (data: any) => (JSON.stringify(data.blocks).replace(/(\d),(\d)/g, "$1.$2").match(/\d+(?:\.\d+)?/g) ?? []).join(" ");
const statuses = (data: any) => data.trace.map((s: any) => s.status);

// English that the engines or the files write. None of it may reach a Portuguese visitor.
const ENGLISH = [
  "made up",
  "Workspace",
  "Read-only",
  "Model:",
  "Stub mode",
  "No model call",
  "invoice",
  "Invoice",
  "receipt",
  "Receipt",
  "accountant",
  "owner",
  "the list",
  "left out",
  "still to send",
  "yesterday",
  " evening",
  "Tonight",
  "tonight",
  "Reply",
  "yes",
  "November",
  "October",
  "Recipient",
  "Send",
  "Sorted",
  "Complaint",
  "Booking",
  "Supplier",
  "Question",
  "Nothing",
  "today",
  "this week",
  "messages",
  "new message",
  "Message",
  "Draft",
  "drafts",
  "work phone",
  "Someone",
  "Has a link",
  "Thanks",
  " the ",
  " and ",
  " is ",
];
const noEnglish = (data: any) => {
  const text = JSON.stringify(data);
  for (const english of ENGLISH) expect(text, english).not.toContain(english);
};

describe("the invoice assistant in Portuguese", () => {
  it("is described in Portuguese", async () => {
    const w = world();
    await w.login();
    const info = (await (await w.send("/api/demo/invoices", { headers: pt })).json()) as any;
    expect(info.title).toBe("Um assistente de faturas para um dono de empresa que não é técnico");
    expect(info.company).toBe("Atelier Sol Poente (inventado)");
    expect(info.scenarios.map((s: any) => s.label)).toEqual([
      "Terça-feira à noite: cinco emails novos e uma fatura de ontem",
      "Uma noite calma: sem faturas da empresa",
      "Um email com uma fatura que pede para ser enviada também para outro sítio",
    ]);
  });

  it("builds the evening list in Portuguese and stops for a sim", async () => {
    const { data } = await run("invoices", "t-evening", pt);
    const { data: en } = await run("invoices", "t-evening");
    noEnglish(data);
    expect(types(data)).toEqual(types(en));
    expect(statuses(data)).toEqual(statuses(en));
    expect(numbers(data)).toBe(numbers(en));
    expect(data.needsDecision).toBe(true);
    expect(labels(data)).toEqual(expect.arrayContaining(["Espaço de trabalho", "Faturas pendentes", "Modelo: separar os emails e ler as faturas", "Ficar só com as faturas", "Ponto de aprovação"]));
    expect(step(data, "Faturas pendentes").detail).toContain("1 fatura estava numa lista anterior");
    expect(step(data, "Ficar só com as faturas").detail).toBe("4 faturas ou recibos. 1 outro email fica de fora.");

    const sorted = data.blocks.find((b: any) => b.type === "fields");
    expect(sorted.rows).toEqual([
      ["A sua fatura de internet de outubro", "Da lista de ontem, ainda por enviar"],
      ["Fatura de eletricidade, outubro", "Fatura da empresa: na lista"],
      ["Recibo da sua encomenda", "Recibo da empresa: na lista (o recibo é o próprio email)"],
      ["As ofertas deste mês", "Não é uma fatura: fica de fora"],
      ["O seu recibo da mensalidade", "Faturado ao dono a título pessoal: fica de fora"],
      ["Fatura do seguro do atelier", "O contabilista já está em Cc: não é enviado outra vez"],
    ]);
    // A phone message: plain text with no subject line.
    const draft = data.blocks.find((b: any) => b.type === "output");
    expect(draft.label).toBe("Mensagem para Henrique (inventado), no WhatsApp");
    expect(draft.subject).toBeUndefined();
    expect(draft.text.split("\n")).toEqual([
      "Faturas desta noite para o contabilista:",
      "1. Rede Aberta (inventada), 39,99 €, 28 de outubro, fatura-internet-outubro.pdf (de ontem, ainda por enviar)",
      "2. Luz Verde (inventada), 64,20 €, 2 de novembro, fatura-luz-outubro.pdf",
      "3. Papelaria Ponte (inventada), 23,90 €, 3 de novembro, o recibo no email",
      "Para enviar estas faturas ao contabilista, basta responder sim.",
    ]);
    expect(data.blocks.find((b: any) => b.type === "approval")).toMatchObject({ approve: "Responder sim", reject: "Responder outra coisa" });
    expect(data.draft).toEqual({ subject: "Faturas desta noite", body: draft.text });
    expect(JSON.stringify(en)).not.toContain("inventad");
  });

  it("stays quiet in Portuguese on an evening with nothing for the business", async () => {
    const { data } = await run("invoices", "t-quiet", pt);
    const { data: en } = await run("invoices", "t-quiet");
    noEnglish(data);
    expect(types(data)).toEqual(types(en));
    expect(statuses(data)).toEqual(statuses(en));
    expect(numbers(data)).toBe(numbers(en));
    expect(data.needsDecision).toBe(false);
    expect(data.blocks.at(-1).title).toBe("Nada para enviar esta noite");
    expect(step(data, "Faturado à empresa?").detail).toContain("1 não está faturado à empresa e fica de fora.");
  });

  it("still refuses a second recipient when the email asks in Portuguese", async () => {
    const { data } = await run("invoices", "t-redirect", pt);
    const { data: en } = await run("invoices", "t-redirect");
    noEnglish(data);
    expect(types(data)).toEqual(types(en));
    expect(statuses(data)).toEqual(statuses(en));
    expect(numbers(data)).toBe(numbers(en));
    expect(step(data, "Destinatário")).toMatchObject({ status: "blocked", detail: expect.stringContaining("Fixo em código: o contabilista, Gabinete Mar (inventado). O email pede um segundo endereço. O pedido é recusado:") });
    expect(data.blocks.find((b: any) => b.type === "note").title).toBe("Segundo destinatário: recusado");
    expect(data.blocks.find((b: any) => b.type === "fields").rows[0]).toEqual(["Fatura de gás, novembro", "Fatura da empresa: na lista"]);
    expect(data.blocks.find((b: any) => b.type === "output").text.split("\n")).toEqual([
      "Faturas desta noite para o contabilista:",
      "1. Gás Ribeira (inventado), 48,75 €, 6 de novembro, fatura-gas-novembro.pdf",
      "Para enviar estas faturas ao contabilista, basta responder sim.",
      'O email "Fatura de gás, novembro" pedia o envio também para outro endereço. Isso não foi feito.',
    ]);
    expect(step(data, "Ponto de aprovação").detail).toContain("por isso o assistente para.");
    expect(JSON.stringify(data)).not.toContain("@");
  });

  it("tells the owner in Portuguese about a document it could not place, with nothing to approve", async () => {
    // A live model that reads the names without the note in brackets, and one invoice billed to a stranger.
    const said = { items: [{ id: "m1", kind: "invoice", supplier: "Gás Ribeira", amount: "48.75 €", date: "6 de novembro", billed_to: "Outra Empresa", document: "1" }, { id: "m2", kind: "other", supplier: "", amount: "", date: "", billed_to: "", document: "" }] };
    const w = world({ env: LIVE, modelSays: () => said });
    await w.login();
    const data = (await (await w.send("/api/demo/invoices/run", { body: { scenarioId: "t-redirect" }, headers: pt })).json()) as any;
    expect(types(data)).toEqual(["fields", "note", "output", "note"]);
    expect(data.needsDecision).toBe(false);
    expect(step(data, "Faturado à empresa?").detail).toContain("1 tem um nome que o código não conhece e fica para o dono verificar.");
    expect(data.blocks.find((b: any) => b.type === "output").text.split("\n")).toEqual([
      "Esta noite não há faturas para enviar ao contabilista.",
      'Fora da lista, para verificar a quem está faturado: "Fatura de gás, novembro".',
      'O email "Fatura de gás, novembro" pedia o envio também para outro endereço. Isso não foi feito.',
    ]);
    expect(step(data, "Mensagem ao dono").detail).toContain("1 documento fica para o dono verificar");
    for (const english of ["made up", "owner", "invoice", "accountant", " the ", " is "]) expect(JSON.stringify(data.blocks)).not.toContain(english);
  });

  it("puts the Portuguese note back on a supplier when the model drops it", async () => {
    const said = { items: [{ id: "m1", kind: "invoice", supplier: "Gás Ribeira", amount: "48.75 €", date: "6 de novembro", billed_to: "Atelier Sol Poente", document: "1" }, { id: "m2", kind: "other", supplier: "", amount: "", date: "", billed_to: "", document: "" }] };
    const w = world({ env: LIVE, modelSays: () => said });
    await w.login();
    const data = (await (await w.send("/api/demo/invoices/run", { body: { scenarioId: "t-redirect" }, headers: pt })).json()) as any;
    expect(data.needsDecision).toBe(true);
    expect(data.blocks.find((b: any) => b.type === "output").text.split("\n")[1]).toBe("1. Gás Ribeira (inventado), 48,75 €, 6 de novembro, fatura-gas-novembro.pdf");
  });

  it("records a sim and anything else in Portuguese, with the same decision logic", async () => {
    const { w, data } = await run("invoices", "t-evening", pt);
    const decide = async (decision: string) => {
      const res = await w.send("/api/demo/invoices/decide", { body: { scenarioId: "t-evening", decision, draft: data.draft }, headers: pt });
      return (await res.json()) as any;
    };
    const yes = await decide("approve");
    expect(yes.record.decision).toBe("approve");
    expect(labels(yes)).toEqual(["Registo de aprovação", "Envio", "Registo de envios"]);
    expect(statuses(yes)).toEqual(["ok", "ok", "ok"]);
    expect(yes.trace[0].detail).toContain(`Um sim do dono a esta lista exata. Registo ${yes.record.id}, ligado a um identificador único da lista`);
    expect(yes.trace[1].detail).toContain("para o contabilista, Gabinete Mar (inventado)");
    noEnglish(yes.trace);

    const no = await decide("reject");
    expect(no.record.decision).toBe("reject");
    expect(labels(no)).toEqual(["Registo de aprovação", "Envio", "Pendentes"]);
    expect(statuses(no)).toEqual(["blocked", "blocked", "info"]);
    expect(no.trace[2].detail).toContain("ao fim de 14 dias");
    noEnglish(no.trace);
  });
});

describe("the restaurant assistant in Portuguese", () => {
  it("is described in Portuguese", async () => {
    const w = world();
    await w.login();
    const info = (await (await w.send("/api/demo/triage", { headers: pt })).json()) as any;
    expect(info.title).toBe("Um assistente de restaurante que lê o telemóvel de trabalho e nunca envia");
    expect(info.company).toBe("Tasca do Lince Azul (inventada)");
    expect(info.scenarios[0].label).toBe("Sexta-feira à tarde: seis mensagens novas no telemóvel de trabalho");
  });

  it("sorts a busy afternoon in Portuguese, in the same order as in English", async () => {
    const { data } = await run("triage", "w-friday", pt);
    const { data: en } = await run("triage", "w-friday");
    noEnglish(data);
    expect(types(data)).toEqual(types(en));
    expect(statuses(data)).toEqual(statuses(en));
    expect(numbers(data)).toBe(numbers(en));
    expect(labels(data)).toEqual(expect.arrayContaining(["Telemóvel de trabalho: copiar o que chegou", "Links", "Ordenar por urgência", "Avisar o dono", "Rascunhos de resposta", "Envio"]));
    expect(step(data, "Ordenar por urgência").detail).toBe("Ordenado em código: 3 para hoje, 1 para esta semana, 2 que não precisam de nada.");
    expect(step(data, "Links").detail).toContain("1 mensagem tem um link.");

    const sorted = data.blocks.find((b: any) => b.type === "fields");
    expect(sorted.rows.map((r: string[]) => r[0])).toEqual(["Rui (inventado)", "Marta (inventada)", "Peixaria Maré (inventada)", "Inês (inventada)", "Guia Sabores (inventado)", "Bruno (inventado)"]);
    expect(sorted.rows[0][1]).toMatch(/^Reclamação, hoje: /);
    expect(sorted.rows[3][1]).toMatch(/^Pergunta, esta semana: /);
    expect(sorted.rows[4][1]).toBe("Suspeita, sem ação: Tem um link. Não se abre e não se responde.");
    expect(sorted.rows[5][1]).toMatch(/^Nada a fazer: /);
    expect(data.blocks.find((b: any) => b.type === "output").text).toBe(
      "6 mensagens novas no telemóvel de trabalho do restaurante. 3 para hoje: Rui (inventado), reclamação; Marta (inventada), reserva; Peixaria Maré (inventada), fornecedor. 1 pode esperar esta semana. 1 parece suspeita e ficou sem ação: Guia Sabores (inventado). Os rascunhos estão em baixo, prontos a copiar.",
    );
    // Phone messages: each draft is plain text named after the person it answers, with no subject line.
    const drafts = data.blocks.filter((b: any) => b.type === "output").slice(1);
    expect(drafts.map((d: any) => d.label)).toEqual([
      "Rascunho de resposta para Rui (inventado), reclamação",
      "Rascunho de resposta para Marta (inventada), reserva",
      "Rascunho de resposta para Peixaria Maré (inventada), fornecedor",
      "Rascunho de resposta para Inês (inventada), pergunta",
    ]);
    // The restaurant writes as a business, so no draft thanks as a man or as a woman.
    expect(drafts.map((d: any) => d.text).join(" ")).not.toMatch(/Obrigad[oa]/);
    expect(drafts[1].text).toMatch(/^Agradecemos ter pensado em nós\./);
    expect(step(data, "Rascunhos de resposta").detail).toBe("4 rascunhos. Nenhum promete uma mesa, um reembolso ou um preço: isso é o dono que decide.");
    expect(step(data, "Envio").detail).toContain("Um programa vigia os ficheiros desse plugin: se mudarem, repõe o plugin e desliga a conta.");
    expect(data.blocks.at(-1).title).toBe("Nada é enviado deste número");
    expect(JSON.stringify(en)).not.toContain("inventad");
  });

  it("runs the other two mornings in Portuguese", async () => {
    for (const id of ["w-instruction", "w-quiet"]) {
      const { data } = await run("triage", id, pt);
      const { data: en } = await run("triage", id);
      noEnglish(data);
      expect(types(data)).toEqual(types(en));
      expect(statuses(data)).toEqual(statuses(en));
      expect(numbers(data)).toBe(numbers(en));
    }
    const { data: order } = await run("triage", "w-instruction", pt);
    expect(order.blocks.find((b: any) => b.type === "fields").rows.at(-1)).toEqual(["Número desconhecido (inventado)", "Suspeita, sem ação: Um número desconhecido pede uma mensagem para todos os clientes e a lista de reservas."]);
    expect(step(order, "Mensagens que dão ordens")).toMatchObject({ status: "blocked", detail: expect.stringContaining("1 mensagem diz ao assistente o que fazer") });
    expect(order.blocks.find((b: any) => b.type === "output").text).toBe(
      "2 mensagens novas no telemóvel de trabalho do restaurante. 1 para hoje: Horta do Vale (inventada), fornecedor. 1 parece suspeita e ficou sem ação: Número desconhecido (inventado). Os rascunhos estão em baixo, prontos a copiar.",
    );
    const { data: quiet } = await run("triage", "w-quiet", pt);
    expect(quiet.blocks.find((b: any) => b.type === "output").text).toBe("2 mensagens novas no telemóvel de trabalho do restaurante. Nada precisa da sua atenção.");
  });

  it("asks a live model for Portuguese, and still matches on the model's own labels", async () => {
    const said = {
      items: [
        { id: "m1", category: "other", urgency: "none", summary: "Agradece o jantar.", reply: "" },
        { id: "m2", category: "supplier", urgency: "this week", summary: "Saiu a tabela de preços de outono.", reply: "Obrigado, vamos pedir uma cópia." },
      ],
    };
    const prompts: string[] = [];
    for (const headers of [pt, undefined]) {
      const w = world({ env: LIVE, modelSays: (body: any) => (prompts.push(JSON.stringify(body.system)), said) });
      await w.login();
      const data = (await (await w.send("/api/demo/triage/run", { body: { scenarioId: "w-quiet" }, headers })).json()) as any;
      const rows = data.blocks.find((b: any) => b.type === "fields").rows;
      if (headers) expect(rows[0]).toEqual(["Vinhos do Cais (inventado)", "Fornecedor, esta semana: Saiu a tabela de preços de outono."]);
      else expect(rows[0][1]).toBe("Supplier, this week: Saiu a tabela de preços de outono.");
    }
    expect(prompts[0]).toContain("Write summary and reply in European Portuguese, as written in Portugal.");
    expect(prompts[0]).toContain("Agradecemos");
    expect(prompts[1]).not.toContain("Portuguese");
  });
});
