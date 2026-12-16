import { describe, expect, it } from "vitest";
import { LIVE, world } from "./helpers";

// The scored pipeline for a Portuguese visitor: the file's text, the engine's
// own lines, the trace, the draft and the approval all come out in Portuguese.
// The scores, the paths and the rules are the same in both languages.

const pt = { "x-lang": "pt" };
type World = ReturnType<typeof world>;
const post = async (w: World, action: string, body: unknown, headers: Record<string, string> = pt) => {
  const res = await w.send(`/api/demo/returns/${action}`, { body, headers });
  return { status: res.status, data: (await res.json()) as any };
};

/** English that a visitor would see if a line were left untranslated. */
const ENGLISH = [
  "made up",
  "Order ",
  "The order",
  "No earlier reply",
  "Verify the company",
  "Find a public",
  "Passed",
  "Every point",
  "What the score decides",
  "Research",
  "Hand off",
  "Checker saves",
  "Wait for approval",
  "A person",
  "No approval needed",
  "Model routing",
  "Stub mode",
  "No model call",
  "goes to the",
  "Inside the return window",
  "Condition evidence",
  "Customer",
  "Requested",
  "refund",
  "store credit",
  "Hello",
  "Your return",
  "No such order",
  "Unknown, so",
  "Handed over",
  "Held:",
  "Not scored",
  "Scored ",
  "then approval",
  "written by",
  "Scoring is code",
  "Cleared to send",
  "Sent during",
  "One reply",
  "Send check",
  "approved the exact",
];
const noEnglish = (value: unknown) => {
  const text = JSON.stringify(value);
  for (const english of ENGLISH) expect(text, english).not.toContain(english);
};
const numbers = (value: unknown) => (JSON.stringify(value).match(/\d+/g) ?? []).join(" ");

describe("the scored pipeline in Portuguese", () => {
  it("describes the demo in Portuguese before anything runs", async () => {
    const w = world();
    await w.login();
    const info = (await (await w.send("/api/demo/returns", { headers: pt })).json()) as any;
    expect(info.title).toBe("O agente de devoluções");
    expect(info.cases[0]).toMatchObject({ id: "clear", name: "Encomenda 1042 (inventada)" });
    expect(info.criteria.map((c: any) => c.label)).toEqual(["Dentro do prazo de devolução", "Provas do estado do artigo", "Histórico do cliente"]);
    expect(info.paths[0]).toMatchObject({ min: 70, approval: true, model: "strong", label: "70 a 100: é oferecido o reembolso, e uma pessoa aprova a resposta exata." });
    expect(info.approval).toEqual({ expiresHours: 24, covers: "o destinatário, o assunto e o texto exatos" });
    // Agent names stay as they are.
    expect(info.agents.map((a: any) => a.name)).toEqual(["Checker", "Writer"]);
    noEnglish(info);
  });

  it("runs a case that reaches a draft: steps, score, path, draft and trace", async () => {
    const w = world();
    await w.login();
    const { data: run } = await post(w, "run", { caseId: "clear" });
    expect(run.case).toEqual({ id: "clear", name: "Encomenda 1042 (inventada)", summary: "Um livro danificado, devolvido em menos de uma semana." });
    expect(run.trace.map((s: any) => s.label)).toEqual([
      "Checker: Verificar a empresa",
      "Checker: Encontrar um email público da empresa",
      "Checker: Pontuar",
      "Checker: O que a pontuação decide",
      "Checker: Pesquisar",
      "Checker: Passar o trabalho",
      "Writer: A encomenda foi encontrada",
      "Writer: Sem resposta anterior a este pedido",
      "Writer: Escrever o rascunho",
      "Writer: Esperar pela aprovação",
      "Escolha do modelo",
      "Modelo",
    ]);
    const detail = (label: string) => run.trace.find((s: any) => s.label === label).detail;
    expect(detail("Checker: Pontuar")).toBe("90 de 100. Cada ponto assenta num facto com fonte citada.");
    expect(detail("Checker: Passar o trabalho")).toBe("Checker guarda na encomenda o que apurou e avisa Writer.");
    expect(detail("Writer: A encomenda foi encontrada")).toBe("Passou");
    expect(detail("Writer: Esperar pela aprovação")).toBe("Uma pessoa aprova o destinatário, o assunto e o texto exatos. A aprovação serve uma vez e expira ao fim de 24 horas.");
    expect(detail("Escolha do modelo")).toMatch(/^Uma pontuação de 90 vai para o modelo forte, /);
    expect(detail("Modelo")).toMatch(/^Modo de teste: nenhum modelo foi chamado\./);
    expect(run.route.note).toBe(detail("Modelo"));
    expect(run.score.lines[0]).toMatchObject({ id: "window", label: "Dentro do prazo de devolução", points: 40 });
    expect(run.score.lines[0].evidence[0]).toMatchObject({ fact: "Pedido feito 6 dias depois da entrega. O prazo é de 30 dias.", source: "Registo da encomenda", counted: true });
    expect(run.draft).toMatchObject({ to: "reader@example.com", subject: "A sua devolução da encomenda 1042" });
    expect(run.draft.body).toMatch(/^Bom dia,\n\nLamentamos que o livro tenha chegado danificado\./);
    noEnglish(run);
  });

  it("stops a case at a failed check, in Portuguese", async () => {
    const w = world();
    await w.login();
    const { data: run } = await post(w, "run", { caseId: "unknown" });
    expect(run.outcome).toBe("blocked");
    const stop = run.steps.find((s: any) => s.status === "blocked");
    expect(stop).toMatchObject({ kind: "gate", title: "A encomenda foi encontrada", detail: "Essa encomenda não existe. O agente comunica isso em vez de adivinhar, e nada é escrito." });
    expect(run.score.lines.every((l: any) => l.note === "Desconhecido, por isso vale 0.")).toBe(true);
    noEnglish(run);
  });

  it("gives the same numbers, outcome and logic values in both languages", async () => {
    const w = world();
    await w.login();
    for (const caseId of ["clear", "unknown"]) {
      const en = (await post(w, "run", { caseId }, {})).data;
      const ptRun = (await post(w, "run", { caseId })).data;
      expect(numbers(ptRun)).toBe(numbers(en));
      expect(ptRun.outcome).toBe(en.outcome);
      expect(ptRun.needsApproval).toBe(en.needsApproval);
      expect(ptRun.steps.map((s: any) => [s.kind, s.status, s.agent])).toEqual(en.steps.map((s: any) => [s.kind, s.status, s.agent]));
      expect(ptRun.trace.map((s: any) => s.status)).toEqual(en.trace.map((s: any) => s.status));
      expect(JSON.stringify(en)).not.toMatch(/Encomenda|Passou|Modelo/);
    }
    const en = (await post(w, "research", {}, {})).data;
    const both = (await post(w, "research", {})).data;
    expect(numbers(both)).toBe(numbers(en));
    const list = (await post(w, "list", {})).data;
    const listEn = (await post(w, "list", {}, {})).data;
    expect(list.rows.map((r: any) => [r.id, r.score, r.outcome, r.model, r.approval])).toEqual(listEn.rows.map((r: any) => [r.id, r.score, r.outcome, r.model, r.approval]));
  });

  it("runs the research agent's run and the hand-over in Portuguese", async () => {
    const w = world();
    await w.login();
    const { data } = await post(w, "research", {});
    expect(data.research.outcome).toBe("scored");
    expect(data.research.case.name).toBe("Encomenda 2210 (inventada)");
    expect(data.research.steps.map((s: any) => s.title)).toEqual(["Verificar a empresa", "Encontrar um email público da empresa", "Pesquisar", "Pontuar", "Passar o trabalho"]);
    expect(data.research.steps[2].detail).toBe("Lê fontes públicas e guarda só o que pode ser citado.");
    expect(data.research.score.lines.map((l: any) => l.label)).toEqual(["Dentro do prazo de devolução", "Provas do estado do artigo", "Pedidos repetidos"]);
    expect(data.outreach.draft.subject).toBe("A sua devolução da encomenda 2210");
    noEnglish(data);
  });

  it("lists the companies with the route each takes, in Portuguese", async () => {
    const w = world();
    await w.login();
    const { data } = await post(w, "list", {});
    expect(data.rows.map((r: any) => r.route)).toEqual(["Pesquisa aprofundada, depois aprovação", "Retida: encomenda não encontrada"]);
    expect(data.trace.map((s: any) => s.detail)).toEqual([
      "Pontuação 90. Pesquisa aprofundada, depois aprovação, escrito pelo modelo forte.",
      "Retida: encomenda não encontrada. Sem pontuação.",
      "A pontuação é feita por código, por isso a lista não chamou nenhum modelo.",
    ]);
    expect(data.routing.note).toBe("A pontuação também escolhe o modelo. Abaixo de 70, a resposta é escrita por um modelo pequeno e rápido. A partir de 70, por um mais forte.");
    noEnglish(data);
  });

  it("approves the Portuguese draft and clears it once, with every message in Portuguese", async () => {
    const w = world();
    await w.login();
    const { data: run } = await post(w, "run", { caseId: "clear" });
    const draft = run.draft;

    const unapproved = await post(w, "send", { caseId: "clear", draft });
    expect(unapproved.data).toMatchObject({ ok: false, reason: "Este email precisa primeiro da aprovação de uma pessoa." });

    const { data: approval } = await post(w, "approve", { caseId: "clear", draft });
    expect(approval.trace[0].label).toBe("Aprovação");
    expect(approval.trace[0].detail).toBe(`Uma pessoa aprovou o destinatário, o assunto e o texto exatos. Aprovação ${approval.approvalId}, válida uma vez, durante 24 horas.`);

    // The approval is for the Portuguese words. One changed word and it no longer holds.
    const edited = await post(w, "send", { caseId: "clear", draft: { ...draft, body: `${draft.body} Mais uma frase.` }, approvalId: approval.approvalId });
    expect(edited.data).toMatchObject({ ok: false, reason: "O email mudou depois de ser aprovado. Precisa de uma nova aprovação." });

    const sent = await post(w, "send", { caseId: "clear", draft, approvalId: approval.approvalId });
    expect(sent.data).toMatchObject({ ok: true, reason: "Pronto para enviar. Isto é uma demo, por isso nada foi enviado.", rules: ["Enviado durante o horário da loja.", "Uma resposta por pedido."] });
    expect(sent.data.trace[0]).toMatchObject({ label: "Verificação de envio", status: "ok" });
    noEnglish(sent.data);

    const again = await post(w, "send", { caseId: "clear", draft, approvalId: approval.approvalId });
    expect(again.data).toMatchObject({ ok: false, reason: "Essa aprovação já foi usada. Cada aprovação serve uma vez." });
    expect((await post(w, "send", { caseId: "clear", draft, approvalId: "00000000" })).data.reason).toBe("Essa aprovação não existe ou já expirou.");
    expect((await post(w, "send", { caseId: "unknown", draft })).data.reason).toBe("Esta empresa foi bloqueada antes do rascunho. Não há nada para enviar.");
    expect((await post(w, "approve", { caseId: "unknown", draft })).data.error).toBe("Este caso não tem nada para aprovar.");
    expect((await post(w, "run", { caseId: "nope" })).data.error).toBe("Escolha um dos casos da lista.");
  });

  it("asks the model for European Portuguese, and only for a Portuguese visitor", async () => {
    const written = { subject: "A sua devolução", body: "Bom dia, lamentamos que o livro tenha chegado danificado. Vamos reembolsá-lo na totalidade." };
    const w = world({ env: LIVE, modelSays: () => written });
    await w.login();
    const { data: run } = await post(w, "run", { caseId: "clear" });
    const system = JSON.stringify(w.modelCalls().at(-1)!.body.system);
    expect(system).toContain("European Portuguese as written in Portugal");
    expect(system).toContain("Lanterna Books: prazo de devolução de 30 dias");
    expect(JSON.stringify(w.modelCalls().at(-1)!.body.messages)).toContain("Pedido feito 6 dias depois da entrega.");
    expect(run.draft).toEqual({ to: "reader@example.com", ...written });
    expect(run.trace.at(-1).detail).toMatch(/: 2000 tokens de entrada, 200 de saída, \$\d,\d{4}\.$/);
    expect(run.route.note).toBe(run.trace.at(-1).detail);

    // The model's Portuguese draft is the one that gets approved and cleared.
    const { data: approval } = await post(w, "approve", { caseId: "clear", draft: run.draft });
    expect((await post(w, "send", { caseId: "clear", draft: run.draft, approvalId: approval.approvalId })).data.ok).toBe(true);
    expect((await post(w, "send", { caseId: "clear", draft: { ...run.draft, subject: "Outro assunto" }, approvalId: approval.approvalId })).data.ok).toBe(false);

    await post(w, "run", { caseId: "clear" }, {});
    expect(JSON.stringify(w.modelCalls().at(-1)!.body.system)).not.toContain("Portuguese");
  });

  it("says in Portuguese when the model's draft is thrown away", async () => {
    const w = world({ env: LIVE, modelSays: () => ({ subject: "A sua devolução", body: "Bom dia, veja o estado do pedido em https://example.com/pedido e responda a este email." }) });
    await w.login();
    const { data: run } = await post(w, "run", { caseId: "clear" });
    expect(run.trace.at(-1).detail).toMatch(/tokens de entrada, 200 de saída, \$\d,\d{4}\. O rascunho tinha um endereço ou um link, por isso é mostrada a versão preparada\.$/);
    expect(run.draft.subject).toBe("A sua devolução da encomenda 1042");
    noEnglish(run);
  });

  it("shows a re-targeted variant in Portuguese too", async () => {
    const w = world({ code: { label: "Acme", variant: "acme" } as any });
    await w.login();
    const info = (await (await w.send("/api/demo/returns", { headers: pt })).json()) as any;
    expect(info.retargeted).toBe("Adaptado para si. As mesmas regras, pontuadas face à política de devoluções da Acme.");
    expect(info.offering).toBe("Acme Outdoor: prazo de devolução de 90 dias para equipamento por usar.");
    const { data: run } = await post(w, "run", { caseId: "tent" });
    expect(run.case.name).toBe("Encomenda A-77 (inventada)");
    expect(run.draft.body).toContain("A tenda está dentro do prazo de 90 dias.");
    const en = (await post(w, "run", { caseId: "tent" }, {})).data;
    expect(numbers(run)).toBe(numbers(en));
    noEnglish(run);
  });
});
