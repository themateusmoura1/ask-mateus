import type { PostHog } from "posthog-js/dist/module.no-external";
import { personalLink } from "./api";

// PostHog in the page. It is loaded only when the server hands out a project
// key, and it follows the same rules as the Worker's own events: the visitor
// is known by the id of their access code, and no typed or spoken text is sent.

let client: PostHog | null = null;
let starting: Promise<void> | null = null;
let visitor = "";

/** A personal link is a way in, so it must never reach PostHog inside an address. */
function withoutLink(value: unknown): unknown {
  if (typeof value !== "string" || !value.startsWith(location.origin)) return value;
  try {
    const url = new URL(value);
    if (personalLink(url.pathname)) url.pathname = "/";
    return url.href;
  } catch {
    return value;
  }
}

export function startAnalytics(key: string | undefined, known?: string): void {
  if (!key || starting) return;
  if (known) visitor = known;
  const first = visitor;
  starting = (async () => {
    // The build with nothing to fetch later: no recorder, surveys or toolbar scripts.
    const { default: posthog } = await import("posthog-js/dist/module.no-external");
    posthog.init(key, {
      // Events go to this site's own Worker, which passes them on. See src/analytics.ts.
      api_host: `${location.origin}/api/ph`,
      ui_host: "https://eu.posthog.com",
      // Nothing is kept in the browser: no cookie and no local storage, so no banner.
      persistence: "memory",
      // With nothing stored, a returning visitor starts under their code's id instead of a new anonymous one.
      bootstrap: first ? { distinctID: first, isIdentifiedID: true } : undefined,
      person_profiles: "identified_only",
      // The Worker reads plain text, and the events are small.
      disable_compression: true,
      capture_pageview: "history_change",
      capture_pageleave: "if_capture_pageview",
      // Clicks on buttons and links only. Their text is the site's own.
      autocapture: { dom_event_allowlist: ["click"], element_allowlist: ["a", "button"] },
      rageclick: false,
      capture_dead_clicks: false,
      capture_heatmaps: false,
      capture_performance: false,
      capture_exceptions: false,
      disable_session_recording: true,
      disable_surveys: true,
      disable_product_tours: true,
      disable_conversations: true,
      disable_web_experiments: true,
      disable_external_dependency_loading: true,
      // No feature flags are used, so the library has nothing to ask the server for.
      advanced_disable_flags: true,
      before_send: (event) => {
        if (!event) return event;
        for (const bag of [event.properties, event.$set, event.$set_once]) {
          for (const name in bag) bag[name] = withoutLink(bag[name]);
        }
        return event;
      },
    });
    client = posthog;
    if (visitor && visitor !== first) posthog.identify(visitor);
  })().catch(() => {
    // Analytics must never break the page.
  });
}

/** Ties this page's events to the access code's id, the same id the Worker uses. */
export function knowVisitor(id: string): void {
  if (id === visitor) return;
  visitor = id;
  client?.identify(id);
}

export function forgetVisitor(): void {
  visitor = "";
  client?.reset();
}
