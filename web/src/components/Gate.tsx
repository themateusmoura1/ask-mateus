import { useRef, useState, type FormEvent } from "react";
import { RepoLink, Title } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { enterCode, requestAccess, type SessionInfo } from "@/lib/api";
import { tr } from "@/lib/i18n";

/**
 * The gate. Nothing about the person is in the front end: the name and the
 * notes come from the server, and only after a valid code. Without a code a
 * visitor can ask for one. The request waits for the owner, and nothing is
 * granted until they approve it.
 */
export function Gate({ session, message, onEntered }: { session: SessionInfo; message?: string; onEntered: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState(message ? tr(message) : "");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const result = await enterCode(code);
    setBusy(false);
    if (result.ok) onEntered();
    else setError(result.error);
  }

  return (
    <main className="grid min-h-dvh place-items-center p-4 sm:p-6">
      <Card className="w-full max-w-[520px] rounded-2xl py-0 shadow-[0_1px_2px_rgb(23_32_57/0.04),0_8px_24px_rgb(23_32_57/0.06)] dark:shadow-none">
        <CardContent className="p-7 sm:p-10">
          <Title text={session.title} className="mb-3.5 text-[clamp(40px,9vw,60px)] leading-none whitespace-nowrap" />
          <p className="mb-3 text-[16.5px] leading-relaxed text-muted-foreground">
            {tr("This is my assistant. It answers questions about my work from my own notes, and you can try live demos of agents I've built.")}
          </p>
          <p className="mb-6 text-[16.5px] leading-relaxed text-muted-foreground">
            {tr("It's private. If you have a code, enter it here. If not, ask for one and I'll send you a link once I've had a look.")}
          </p>
          <form onSubmit={submit} className="flex gap-2.5" autoComplete="off">
            <label htmlFor="code" className="sr-only">
              {tr("Access code")}
            </label>
            <Input
              id="code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={tr("Access code")}
              maxLength={80}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              required
              aria-invalid={Boolean(error)}
              aria-describedby="code-error"
              className="h-[50px] flex-1 bg-background px-4 text-base font-medium tracking-wider uppercase placeholder:font-normal placeholder:tracking-normal placeholder:normal-case md:text-base"
            />
            <Button type="submit" disabled={busy} className="h-[50px] px-6 font-heading text-[15px] font-semibold">
              {tr("Enter")}
            </Button>
          </form>
          <p id="code-error" role="alert" className="mt-2.5 min-h-[1.5em] text-sm text-destructive">
            {error}
          </p>

          <RequestForm />

          <RepoLink url={session.repo} className="mt-6 border-t pt-5 text-[14.5px] leading-relaxed text-muted-foreground" />

          <p className="mt-6 border-t pt-4 text-[13.5px] leading-relaxed text-dim">
            {tr("Conversations here are logged and {owner} can read them: your questions, the answers and which code you used. Logs are deleted after {days} days. Your IP address is not stored.", { owner: session.owner, days: session.retentionDays })}
            {session.analytics && tr(" Page views, clicks and usage counts go to PostHog in the EU, with no cookie and none of what you type.")}
          </p>
        </CardContent>
      </Card>
    </main>
  );
}

function RequestForm() {
  const opened = useRef(Date.now());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const field = (name: string) => String(data.get(name) ?? "");
    setBusy(true);
    setError("");
    const result = await requestAccess({
      name: field("name"),
      company: field("company"),
      email: field("email"),
      note: field("note"),
      website: field("website"),
      elapsed: Date.now() - opened.current,
    });
    setBusy(false);
    if (result.ok) setSentTo(result.email);
    else setError(result.error);
  }

  if (sentTo) {
    return (
      <div role="status" className="mt-4 rounded-xl bg-secondary p-5">
        <p className="font-heading text-[17px] font-semibold">{tr("Request sent")}</p>
        <p className="mt-1.5 leading-relaxed break-words text-muted-foreground">{tr("Thanks. I read every request myself and I'll reply to {email}.", { email: sentTo })}</p>
      </div>
    );
  }

  const input = "h-11 bg-background px-3.5 text-base md:text-base";
  return (
    <section aria-labelledby="request-heading" className="mt-4 border-t pt-6">
      <h2 id="request-heading" className="mb-4 font-heading text-[17px] font-semibold">
        {tr("No code? Ask for one")}
      </h2>
      <form onSubmit={submit} className="relative grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="req-name">{tr("Your name")}</Label>
            <Input id="req-name" name="name" autoComplete="name" required minLength={2} maxLength={80} className={input} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="req-company">{tr("Company")}</Label>
            <Input id="req-company" name="company" autoComplete="organization" required minLength={2} maxLength={60} className={input} />
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="req-email">{tr("Work email")}</Label>
          <Input id="req-email" name="email" type="email" autoComplete="email" inputMode="email" required maxLength={160} className={input} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="req-note">
            {tr("Anything you'd like me to know")} <span className="font-normal text-dim">{tr("(optional)")}</span>
          </Label>
          <Textarea id="req-note" name="note" maxLength={500} rows={3} className="bg-background px-3.5 py-2.5 text-base md:text-base" />
        </div>
        {/* Hidden from people and screen readers. Bots that fill every field fill this one too. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label htmlFor="req-website">Website</label>
          <input id="req-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
        </div>
        <div>
          <Button type="submit" disabled={busy} className="h-11 w-full px-6 font-heading text-[15px] font-semibold sm:w-auto">
            {tr(busy ? "Sending" : "Request access")}
          </Button>
          <p role="alert" className="mt-2.5 min-h-[1.25em] text-sm text-destructive">
            {error}
          </p>
          <p className="text-[13.5px] leading-relaxed text-dim">{tr("I keep your name, company and email only to answer this request, and delete them after 30 days.")}</p>
        </div>
      </form>
    </section>
  );
}
