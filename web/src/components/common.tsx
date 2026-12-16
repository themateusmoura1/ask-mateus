import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { tr, type Lang } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** The site title with the name picked out in blue. */
export function Title({ text, className }: { text: string; className?: string }) {
  const [first, ...rest] = text.split(" ");
  return (
    <h1 className={className}>
      {first} <span className="text-primary dark:text-link">{rest.join(" ")}</span>
    </h1>
  );
}

/**
 * Light is the default. The toggle switches to dark and remembers the choice
 * on this device. /theme.js applies a saved choice before the page paints.
 */
export function useTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0e1118" : "#f6f7fe");
    try {
      localStorage.setItem("theme", dark ? "dark" : "light");
    } catch {
      /* the choice just won't be remembered */
    }
  }, [dark]);
  return { dark, toggle: () => setDark((d) => !d) };
}

export function ThemeToggle({ dark, onToggle, className }: { dark: boolean; onToggle: () => void; className?: string }) {
  return (
    <Button
      variant="outline"
      size="icon-lg"
      className={className}
      onClick={onToggle}
      aria-pressed={dark}
      aria-label={tr(dark ? "Switch to light mode" : "Switch to dark mode")}
    >
      {dark ? <Sun /> : <Moon />}
    </Button>
  );
}

/** English or Portuguese. The choice is remembered on this device. */
export function LangToggle({ lang, onChange, className }: { lang: Lang; onChange: (next: Lang) => void; className?: string }) {
  const next: Lang = lang === "en" ? "pt" : "en";
  return (
    <Button variant="outline" className={cn("h-10 gap-1 px-2.5 text-[13px] font-semibold sm:h-9", className)} onClick={() => onChange(next)} aria-label={tr(next === "pt" ? "Switch to Portuguese" : "Switch to English")}>
      <span className={lang === "en" ? "text-foreground" : "font-normal text-dim"}>EN</span>
      <span className="font-normal text-dim" aria-hidden="true">
        /
      </span>
      <span className={lang === "pt" ? "text-foreground" : "font-normal text-dim"}>PT</span>
    </Button>
  );
}

/** "Want to know how this was built?" with a link to the public source code. */
export function RepoLink({ url, className }: { url?: string; className?: string }) {
  if (!url) return null;
  const path = url.replace(/^https:\/\/github\.com\//, "");
  return (
    <p className={className}>
      {tr("Want to know how this was built? The code is on GitHub:")}{" "}
      <a href={url} target="_blank" rel="noopener" className="inline-block font-medium text-foreground underline decoration-1 underline-offset-4 hover:text-link">
        {path}
      </a>
    </p>
  );
}
