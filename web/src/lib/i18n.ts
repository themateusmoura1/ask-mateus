// The page's own words in two languages. English is the key, so a string with
// no translation simply stays in English. What the server writes (answers,
// greetings, refusals) is translated on the server, which reads the x-lang header.

export type Lang = "en" | "pt";

function saved(): Lang {
  try {
    return localStorage.getItem("lang") === "pt" ? "pt" : "en";
  } catch {
    return "en";
  }
}

let lang: Lang = saved();
document.documentElement.lang = lang === "pt" ? "pt-PT" : "en";

export const getLang = (): Lang => lang;

/** Remembers the choice on this device. The caller re-renders the page. */
export function setLang(next: Lang) {
  lang = next;
  document.documentElement.lang = next === "pt" ? "pt-PT" : "en";
  try {
    localStorage.setItem("lang", next);
  } catch {
    /* the choice just won't be remembered */
  }
}

/**
 * Portuguese as written in Portugal. A first name takes the article there
 * ("o Rui", "do Rui", "ao Rui", "pelo Rui"), so the lines with
 * {name} or {owner} carry it. The page does not know the owner's pronoun, so it is the masculine one.
 */
const PT: Record<string, string> = {
  // the gate
  "This is my assistant. It answers questions about my work from my own notes, and you can try live demos of agents I've built.":
    "Este é o meu assistente. Responde a perguntas sobre o meu trabalho a partir das minhas notas, e pode experimentar demos ao vivo de agentes que construí.",
  "It's private. If you have a code, enter it here. If not, ask for one and I'll send you a link once I've had a look.":
    "É privado. Se tem um código, introduza-o aqui. Se não tem, peça um e envio-lhe um link depois de ver o pedido.",
  "Access code": "Código de acesso",
  Enter: "Entrar",
  "Conversations here are logged and {owner} can read them: your questions, the answers and which code you used. Logs are deleted after {days} days. Your IP address is not stored.":
    "As conversas aqui ficam registadas e o {owner} pode lê-las: as suas perguntas, as respostas e o código que usou. Os registos são apagados ao fim de {days} dias. O seu endereço IP não é guardado.",
  " Page views, clicks and usage counts go to PostHog in the EU, with no cookie and none of what you type.":
    " As visitas, os cliques e as contagens de utilização vão para o PostHog na UE, sem cookies e sem nada do que escreve.",
  "Request sent": "Pedido enviado",
  "Thanks. I read every request myself and I'll reply to {email}.": "Obrigado. Leio todos os pedidos e respondo para {email}.",
  "No code? Ask for one": "Não tem código? Peça um",
  "Your name": "O seu nome",
  Company: "Empresa",
  "Work email": "Email de trabalho",
  "Anything you'd like me to know": "Algo que queira que eu saiba",
  "(optional)": "(opcional)",
  Sending: "A enviar",
  "Request access": "Pedir acesso",
  "I keep your name, company and email only to answer this request, and delete them after 30 days.":
    "Guardo o seu nome, empresa e email apenas para responder a este pedido e apago-os ao fim de 30 dias.",
  "Your access has ended. Enter a code to continue.": "O seu acesso terminou. Introduza um código para continuar.",
  "Want to know how this was built? The code is on GitHub:": "Quer saber como isto foi feito? O código está no GitHub:",
  "Switch to light mode": "Mudar para modo claro",
  "Switch to dark mode": "Mudar para modo escuro",
  "Switch to Portuguese": "Mudar para português",
  "Switch to English": "Mudar para inglês",

  // the assistant
  "Tap to start": "Toque para começar",
  "Tap to speak, or type below": "Toque para falar ou escreva abaixo",
  "Ask me anything": "Pergunte-me o que quiser",
  "Speaking. Tap to stop": "A falar. Toque para parar",
  Thinking: "A pensar",
  Listening: "A ouvir",
  "Microphone is blocked. Type your question below": "O microfone está bloqueado. Escreva a pergunta abaixo",
  "I didn't hear anything. Try again, or type below": "Não ouvi nada. Tente outra vez, ou escreva abaixo",
  "No microphone found. Type your question below": "Não encontrei um microfone. Escreva a pergunta abaixo",
  "Voice input doesn't work in this browser. Type your question below": "A voz não funciona neste browser. Escreva a pergunta abaixo",
  "Listening. Tap the microphone to stop": "A ouvir. Toque no microfone para parar",
  "Stop listening": "Parar de ouvir",
  "Dictate your question": "Ditar a pergunta",
  "Your request is with {name}. Waiting for a decision.": "O seu pedido chegou ao {name}. A aguardar decisão.",
  "{name} approved your request and will reply by email.": "O {name} aprovou o seu pedido e responde por email.",
  "{name} has replied to you by email.": "O {name} já lhe respondeu por email.",
  "{name} can't take this one right now.": "O {name} não consegue tratar deste pedido agora.",
  "It answers only from a small knowledge base of projects and achievements that {name} wrote. It has no other facts.":
    "Responde apenas a partir de uma pequena base de conhecimento de projetos e resultados que o {name} escreveu. Não tem outros factos.",
  "Every answer links its source. A check in code, separate from the model, drops any answer that has none.":
    "Cada resposta indica a fonte. Uma verificação em código, separada do modelo, elimina qualquer resposta sem fonte.",
  "If the notes don't cover your question it says so, and offers a way to ask {name} directly.":
    "Se as notas não cobrem a sua pergunta, diz isso mesmo e dá-lhe uma forma de perguntar diretamente ao {name}.",
  "It can't send, book or promise anything. A request to talk waits until {name} approves it.":
    "Não envia, não marca e não promete nada. Um pedido de conversa fica à espera até o {name} o aprovar.",
  "Conversations are logged and {name} can read them. Logs are deleted after {days} days.":
    "As conversas ficam registadas e o {name} pode lê-las. Os registos são apagados ao fim de {days} dias.",
  "Ask about {name}": "Pergunte sobre o {name}",
  "Live demos": "Demos ao vivo",
  "Come check out the agents I've built": "Venha ver os agentes que construí",
  "Come check out the agents I've built here": "Venha ver aqui os agentes que construí",
  Notifications: "Notificações",
  "Sound off": "Som desligado",
  "Sound on": "Som ligado",
  "Captions on": "Legendas ligadas",
  "Captions off": "Legendas desligadas",
  "The assistant. Tap to speak or to stop the voice.": "O assistente. Toque para falar ou para parar a voz.",
  "The assistant. Tap to start.": "O assistente. Toque para começar.",
  "The assistant. Tap to ask by voice.": "O assistente. Toque para perguntar por voz.",
  "You asked: {question}": "Perguntou: {question}",
  "Source:": "Fonte:",
  "Open the live demo": "Abrir a demo ao vivo",
  "Talk to the real {name}": "Falar diretamente com o {name}",
  "Questions to start with": "Perguntas para começar",
  "Stub mode: no model key is set, so answers are quoted from the notes by keyword match.":
    "Modo de teste: não há chave de modelo, por isso as respostas são citadas das notas por palavras-chave.",
  "How this assistant works": "Como funciona este assistente",
  "What this runs on": "Em que é que isto corre",
  Show: "Mostrar",
  Hide: "Esconder",
  "outside Cloudflare": "fora da Cloudflare",
  "Ask by voice": "Perguntar por voz",
  "Your question": "A sua pergunta",
  "Ask about the work": "Pergunte sobre o trabalho",
  Send: "Enviar",

  // the contact form
  "The assistant can't speak for {name} or book anything. Your request is read by {name}, who replies by email.":
    "O assistente não fala em nome do {name} nem marca nada. O seu pedido é lido pelo {name}, que responde por email.",
  "Your email": "O seu email",
  "Why you'd like to talk": "Porque quer falar",
  Cancel: "Cancelar",
  "Send request": "Enviar pedido",

  // under the hood
  "Under the hood": "Nos bastidores",
  "Every step the server takes shows up here as it happens.": "Cada passo do servidor aparece aqui à medida que acontece.",
  " (blocked)": " (bloqueado)",
  Live: "Em direto",
  "After each answer": "Depois de cada resposta",
  "{n} steps": "{n} passos",
  ", {n} blocked": ", {n} bloqueados",
  "nothing yet": "ainda nada",
  "Every step the server took for the last thing you did. Tap a step for its detail.":
    "Todos os passos que o servidor deu na sua última ação. Toque num passo para ver o detalhe.",
  "Ask something. Every check the server runs before it answers shows up here as it happens.":
    "Faça uma pergunta. Cada verificação que o servidor faz antes de responder aparece aqui à medida que acontece.",
  // step names the server sends for an answer
  "Message limits": "Limites de mensagens",
  "Understand the question": "Perceber a pergunta",
  "Input filter": "Filtro de entrada",
  Logged: "Registado",
  "Live data": "Dados em direto",
  Search: "Pesquisa",
  Model: "Modelo",
  "Daily budget": "Orçamento diário",
  "Answer check": "Verificação da resposta",
  Humanizer: "Humanizador",
  Demo: "Demo",
  Voice: "Voz",
  "Asking the voice model to read the answer aloud.": "A pedir ao modelo de voz que leia a resposta em voz alta.",
  "{reason}. The words stay on screen.": "{reason}. As palavras ficam no ecrã.",
  "{voice} read {chars} characters aloud. The call took {seconds} s.": "{voice} leu {chars} caracteres em voz alta. A chamada demorou {seconds} s.",
  "The voice budget for today is used up": "O orçamento de voz de hoje esgotou-se",
  "The voice call failed": "A chamada de voz falhou",

  // live demos
  "The demos themselves run in English.": "As demos em si correm em inglês.",
  Starting: "A iniciar",
  "Starting.": "A iniciar.",
  "Waiting for the server.": "À espera do servidor.",
  "Answers questions about an operations dashboard in plain words.": "Responde em linguagem simples a perguntas sobre um painel de operações.",
  "Finds a company, researches it and scores it.": "Encontra uma empresa, pesquisa-a e dá-lhe uma pontuação.",
  "Scores a lead and drafts the email.": "Pontua um contacto e escreve o rascunho do email.",
  Working: "A trabalhar",
  "{agent} score": "{agent}: pontuação",
  "{points} of {max}": "{points} de {max}",
  "of {max}": "de {max}",
  "Score {value} of {max}": "Pontuação {value} de {max}",
  "Research agent": "Agente de pesquisa",
  "Outreach agent": "Agente de contacto",
  "Evidence behind each point": "O que está por trás de cada ponto",
  "not counted": "não contado",
  "Stopped: {title}": "Parou: {title}",
  "a check failed": "uma verificação falhou",
  "No draft is written for a company that fails a check.": "Não se escreve rascunho para uma empresa que falha uma verificação.",
  "{from} hands over to {to}": "Passagem de {from} para {to}",
  "Draft email": "Rascunho de email",
  To: "Para",
  Subject: "Assunto",
  "The agent stops here and waits for a person to approve these exact words.": "O agente para aqui e espera que uma pessoa aprove exatamente estas palavras.",
  "A low score needs no approval. It would go out once every check passes.": "Uma pontuação baixa não precisa de aprovação. Seria enviado assim que todas as verificações passassem.",
  "The query that ran": "A consulta que correu",
  "From {from}": "De {from}",
  "Source: {title}.": "Fonte: {title}.",
  Passed: "Passou",
  Failed: "Falhou",
  Approved: "Aprovado",
  "Not approved": "Não aprovado",
  "Cleared to send. This is a demo, so nothing was sent.": "Pronto para enviar. Isto é uma demo, por isso nada foi enviado.",
  "Nothing is sent. The draft is dropped.": "Nada é enviado. O rascunho é descartado.",
  "Record {id}.": "Registo {id}.",
  "The agent has stopped. You are the person it waits for.": "O agente parou. É de si que ele está à espera.",
  Approve: "Aprovar",
  Reject: "Rejeitar",
  "Try again.": "Tente outra vez.",
  "A question the site picked. The data is made up.": "Uma pergunta escolhida pelo site. Os dados são inventados.",
  "Picked by the site. Everything in it is made up.": "Escolhido pelo site. Tudo o que aqui está é inventado.",
  "On a made-up company the site picked.": "Numa empresa inventada, escolhida pelo site.",
  "Next message": "Mensagem seguinte",
  "Next question": "Pergunta seguinte",
  "Next email": "Email seguinte",
  "Next task": "Tarefa seguinte",
  "Next evening": "Noite seguinte",
  "Next batch": "Lote seguinte",
  "Next team": "Equipa seguinte",
  "Next lead": "Contacto seguinte",
  "All agents": "Todos os agentes",
  "Run again": "Correr outra vez",
  "What it did": "O que fez",
  "Every step the server takes for this run, as it happens.": "Cada passo do servidor nesta execução, à medida que acontece.",
  "That didn't work": "Não resultou",
  "Its job ends here. It never drafts or sends. Open {agent} to watch what happens next.":
    "O trabalho dele acaba aqui. Nunca escreve nem envia. Para ver o que acontece a seguir, abra {agent}.",
  "the outreach agent": "o agente de contacto",
  "Watch it work": "Ver a trabalhar",
  "Show {name}": "Mostrar {name}",
  Agents: "Agentes",
  "Swipe to see the others. Tap one to watch it work.": "Deslize para ver os outros. Toque num para o ver a trabalhar.",
  "The agents didn't load. Reload the page.": "Os agentes não carregaram. Recarregue a página.",
  "Agents {name} built": "Agentes que o {name} construiu",
  "Pick one and watch it work.": "Escolha um e veja-o a trabalhar.",
  "The companies and numbers are made up, and nothing is sent.": "As empresas e os números são inventados, e nada é enviado.",
  "All the data is made up.": "Todos os dados são inventados.",

  // messages when a call fails, from the page or from the server
  "That code didn't work. Check it and try again.": "Esse código não funcionou. Verifique-o e tente outra vez.",
  "That link didn't work. Enter your access code instead.": "Esse link não funcionou. Introduza antes o seu código de acesso.",
  "I couldn't reach the server. Try again.": "Não consegui chegar ao servidor. Tente outra vez.",
  "I couldn't reach the server. Check your connection and try again.": "Não consegui chegar ao servidor. Verifique a ligação e tente outra vez.",
  "That didn't go through. Try again.": "O pedido não passou. Tente outra vez.",
  "That didn't come through. Try again.": "O pedido não chegou. Tente outra vez.",
  "That didn't come through. Send the form again.": "O pedido não chegou. Envie o formulário outra vez.",
  "That didn't work. Try again.": "Não resultou. Tente outra vez.",
  "The site isn't ready yet.": "O site ainda não está pronto.",
  "The site isn't fully set up yet.": "O site ainda não está totalmente configurado.",
  "Too many wrong codes today. Try again tomorrow.": "Demasiados códigos errados hoje. Tente amanhã.",
  "Add your name.": "Escreva o seu nome.",
  "Add the company you're with.": "Escreva a empresa onde trabalha.",
  "That email doesn't look right. Check it and try again.": "Esse email não parece certo. Verifique-o e tente outra vez.",
  "Add a sentence on why you'd like to talk.": "Escreva uma frase sobre o motivo da conversa.",
  "Type a question first.": "Escreva primeiro uma pergunta.",
  "Your requests arrived. There's no need to send more.": "Os seus pedidos chegaram. Não precisa de enviar mais.",
  "You've sent a few requests today and they all arrived. There's no need to send more.": "Já enviou alguns pedidos hoje e chegaram todos. Não precisa de enviar mais.",
  "That's the limit on demo runs for today. It resets tomorrow.": "Chegou ao limite de demos por hoje. Recomeça amanhã.",
  "You need an access code to use this.": "Precisa de um código de acesso para usar isto.",
};

/** The text in the page's language. `{name}` style gaps are filled from `values`. */
export function tr(text: string, values?: Record<string, string | number>): string {
  const found = lang === "pt" ? (PT[text] ?? text) : text;
  return values ? found.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole)) : found;
}
