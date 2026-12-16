import { describe, expect, it } from "vitest";
import { world } from "./helpers";

// The data agent for a Portuguese visitor: it reads a Portuguese question,
// runs the same query, and writes the answer and the trace in Portuguese.

const pt = { "x-lang": "pt" };
const ask = async (w: ReturnType<typeof world>, question: string, headers?: Record<string, string>) => (await (await w.send("/api/demo/data/ask", { body: { question }, headers })).json()) as any;

describe("the data agent in Portuguese", () => {
  it("shows its page text and examples in Portuguese", async () => {
    const w = world();
    await w.login();
    const info = (await (await w.send("/api/demo/data", { headers: pt })).json()) as any;
    expect(info.title).toBe("Atlas, o agente de dados");
    expect(info.examples[0]).toBe("Quais foram as vendas por mercado?");
    expect(info.markets).toContain("Espanha");
    expect(((await (await w.send("/api/demo/data")).json()) as any).markets).toContain("Spain");
  });

  it("answers a Portuguese question with the same query and numbers as the English one", async () => {
    const w = world();
    await w.login();
    const one = await ask(w, "Quantas encomendas em Espanha nos últimos 3 meses?", pt);
    const same = await ask(w, "How many orders in Spain over the last 3 months?");
    expect(one.ok).toBe(true);
    expect(one.sql).toBe(same.sql);
    expect(one.sql).toContain("market = 'Spain'");
    expect(one.rows).toEqual(same.rows);
    expect(one.columns).toEqual(["Encomendas"]);
    expect(one.answer).toMatch(/^Encomendas em Espanha nos últimos 3 meses: [\d ]+\.$/);
    expect(same.answer).toMatch(/^Orders in Spain over the last 3 months came to /);
  });

  it("names markets and headings in Portuguese, by market and month on month", async () => {
    const w = world();
    await w.login();
    const byMarket = await ask(w, "Quais foram as vendas por mercado?", pt);
    expect(byMarket.columns).toEqual(["Mercado", "Receita"]);
    expect(byMarket.rows.map((r: any[]) => r[0])).toEqual(expect.arrayContaining(["Espanha", "França", "Portugal"]));
    expect(byMarket.answer).toContain("o valor mais alto foi em");
    expect(byMarket.sql).toContain("GROUP BY market");

    const monthly = await ask(w, "Mostre a receita mês a mês", pt);
    expect(monthly.columns).toEqual(["Mês", "Receita", "Variação"]);
    expect(monthly.answer).toMatch(/^Receita: passou de .* uma (subida|descida) de \d+,\d%\. O último mês variou /);
  });

  it("writes the trace and the can't-answer line in Portuguese", async () => {
    const w = world();
    await w.login();
    const ok = await ask(w, "Quais foram as vendas por mercado?", pt);
    const labels = ok.trace.map((s: any) => s.label);
    expect(labels).toEqual(expect.arrayContaining(["Agente de dados: ler a pergunta", "Verificar a consulta", "Correr a consulta", "Escrever a resposta"]));
    for (const english of ["Data agent", "Check the query", "Run the query", "Write the answer", "Stub mode", "made-up rows"]) expect(JSON.stringify(ok.trace)).not.toContain(english);

    const no = await ask(w, "Qual é o sentido da vida?", pt);
    expect(no.ok).toBe(false);
    expect(no.answer).toContain("Respondo a perguntas sobre receita");
    expect(JSON.stringify(no.trace)).toContain("Não é uma pergunta a que esta tabela responda");
  });
});
