import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

export interface Repo {
  name: string;
  text: string;
  url: string;
}

const TITLE = "Repos I use";
// Each note sits a little crooked, like paper pinned to a board. Hovering straightens it.
const TILT = ["-rotate-[1.2deg]", "rotate-[0.9deg]", "-rotate-[0.6deg]", "rotate-[1.3deg]"];

function RepoNote({ repo, index, compact }: { repo: Repo; index: number; compact?: boolean }) {
  return (
    <a
      href={repo.url}
      target="_blank"
      rel="noopener"
      className={cn(
        "group flex flex-col rounded-xl border bg-card text-left shadow-[0_1px_2px_rgb(23_32_57/0.04),0_6px_18px_rgb(23_32_57/0.05)] transition-[transform,box-shadow,border-color] duration-200 hover:rotate-0 hover:border-primary/50 hover:shadow-[0_2px_4px_rgb(23_32_57/0.06),0_12px_28px_rgb(23_32_57/0.10)] focus-visible:rotate-0 focus-visible:ring-3 focus-visible:ring-primary/30 focus-visible:outline-none motion-reduce:rotate-0 motion-reduce:transition-none dark:shadow-none",
        compact ? "p-3.5" : "p-4",
        TILT[index % TILT.length],
      )}
    >
      <span className="flex items-start justify-between gap-2">
        <span className={cn("font-heading leading-snug font-semibold", compact ? "text-[14.5px]" : "text-[15.5px]")}>{repo.name}</span>
        <ArrowUpRight aria-hidden className="mt-0.5 size-4 flex-none text-dim transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-link" />
      </span>
      <span className={cn("mt-1.5 flex-1 leading-relaxed text-muted-foreground", compact ? "text-[13px]" : "text-[14px]")}>{repo.text}</span>
      <span className="mt-2.5 font-mono text-[11.5px] break-all text-dim group-hover:text-link">{repo.url.replace(/^https:\/\//, "")}</span>
    </a>
  );
}

/** On wide screens: a column of notes pinned to the left of the assistant, opposite "Under the hood". */
export function ReposRail({ repos }: { repos?: Repo[] }) {
  if (!repos?.length) return null;
  return (
    <aside aria-label={TITLE} className="fixed top-24 left-6 hidden max-h-[calc(100dvh-240px)] w-[290px] overflow-y-auto px-1.5 pt-1 pb-3 [scrollbar-width:none] min-[1400px]:block [&::-webkit-scrollbar]:hidden">
      <h2 className="mb-3 -rotate-2 pl-1 font-['Caveat',cursive] text-[26px] leading-none font-semibold text-link">{TITLE}</h2>
      <ul className="grid gap-3">
        {repos.map((repo, i) => (
          <li key={repo.url}>
            <RepoNote repo={repo} index={i} compact />
          </li>
        ))}
      </ul>
    </aside>
  );
}

/** On narrower screens: the same notes as a section below the assistant. */
export function ReposSection({ repos, className }: { repos?: Repo[]; className?: string }) {
  if (!repos?.length) return null;
  return (
    <section id="repos" aria-labelledby="repos-title" className={cn("mx-auto max-w-[720px] border-t px-4 pt-14 pb-14 sm:px-6 min-[1400px]:hidden", className)}>
      <h2 id="repos-title" className="mb-7 text-[clamp(28px,4vw,40px)] leading-[1.05]">
        {TITLE}
      </h2>
      <ul className="grid gap-4 sm:grid-cols-2">
        {repos.map((repo, i) => (
          <li key={repo.url} className="flex">
            <RepoNote repo={repo} index={i} />
          </li>
        ))}
      </ul>
    </section>
  );
}
