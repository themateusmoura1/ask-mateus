import { StrictMode, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Assistant } from "@/components/Assistant";
import { LangToggle, ThemeToggle, useTheme } from "@/components/common";
import { Gate } from "@/components/Gate";
import { forgetVisitor, knowVisitor, startAnalytics } from "@/lib/analytics";
import { enterLink, getConfig, getSession, personalLink, type Config, type SessionInfo } from "@/lib/api";
import { getLang, setLang, type Lang } from "@/lib/i18n";
import "./index.css";

function App() {
  const theme = useTheme();
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const [message, setMessage] = useState("");
  const [lang, setLangState] = useState<Lang>(getLang());

  const loadConfig = useCallback(async () => {
    const result = await getConfig();
    if (result && "error" in result) {
      setConfig(null);
      setMessage(result.error);
    } else {
      setConfig(result);
      if (result?.visitor) knowVisitor(result.visitor);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      // Opened through a personal link: enter with it, then tidy the address bar.
      const link = personalLink();
      let failed = "";
      if (link) {
        const entered = await enterLink(link);
        if (!entered.ok) failed = entered.error;
      }
      if (location.pathname !== "/") history.replaceState(null, "", `/${location.hash}`);
      const info = await getSession();
      // Started only now, after the personal link has left the address bar.
      startAnalytics(info.analytics, info.visitor);
      if (info.authed) await loadConfig();
      else if (failed) setMessage(failed);
      setSession(info);
    })();
  }, [loadConfig]);

  // The greeting and the starter questions come from the server, so they are
  // asked for again in the new language before the page redraws.
  const changeLang = useCallback(
    async (next: Lang) => {
      setLang(next);
      if (config) await loadConfig();
      setLangState(next);
    },
    [config, loadConfig],
  );

  useEffect(() => {
    document.title = config?.title ?? session?.title ?? "Ask";
  }, [config, session]);

  if (!session) return null;

  if (!config) {
    return (
      <>
        <div className="fixed top-3.5 right-4 z-10 flex items-center gap-2 sm:top-5 sm:right-6">
          <LangToggle lang={lang} onChange={changeLang} />
          <ThemeToggle dark={theme.dark} onToggle={theme.toggle} />
        </div>
        <Gate key={lang} session={session} message={message} onEntered={loadConfig} />
      </>
    );
  }

  return (
    <Assistant
      key={lang}
      lang={lang}
      onLang={changeLang}
      config={config}
      dark={theme.dark}
      onToggleTheme={theme.toggle}
      onSignedOut={() => {
        forgetVisitor();
        setConfig(null);
        setMessage("Your access has ended. Enter a code to continue.");
      }}
    />
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
