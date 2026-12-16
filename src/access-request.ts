import { REQUESTED_NOTE } from "./prompt";
import { createCode, createLink } from "./gate";
import type { Deps, Env, Site } from "./types";

/**
 * Requests for access from people who don't have a code yet.
 *
 * Nothing is granted here. A request is stored for the owner to read, and
 * only the owner's approval on the admin page makes a code and a personal
 * link. The Worker never emails the person who asked: the owner sends the
 * link from their own mail.
 *
 * Each request is deleted 30 days after it was made, decided or not.
 */
export type AccessState = "pending" | "approved" | "declined";

export interface AccessRequest {
  id: string;
  createdAt: string;
  status: AccessState;
  decidedAt?: string;
  name: string;
  company: string;
  email: string;
  note: string;
  /** The code an approval made, so the owner can find or revoke it. */
  codeId?: string;
}

export interface AccessInput {
  name?: unknown;
  company?: unknown;
  email?: unknown;
  note?: unknown;
  /** Milliseconds the form was open before it was sent. People take a few seconds. */
  elapsed?: unknown;
  /** Hidden field. People leave it empty, form-filling bots do not. */
  website?: unknown;
}

export const ACCESS_KEEP_DAYS = 30;
export const ACCESS_LINK_DAYS = 90;
/** Requests waiting at once. Past this, new ones are dropped until the owner catches up. */
export const ACCESS_MAX_PENDING = 30;
const MIN_ELAPSED_MS = 3_000;
const DAY = 86_400_000;

const key = (id: string) => `areq:${id}`;

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/** True when the form looks filled by a bot: the hidden field is set or it was sent too fast. */
export function looksAutomated(input: AccessInput): boolean {
  if (typeof input.website === "string" && input.website.trim() !== "") return true;
  const elapsed = Number(input.elapsed);
  return !Number.isFinite(elapsed) || elapsed < MIN_ELAPSED_MS;
}

export function validateAccess(input: AccessInput): { ok: true; name: string; company: string; email: string; note: string } | { ok: false; error: string } {
  const name = text(input.name, 80);
  const company = text(input.company, 60);
  const email = text(input.email, 160).toLowerCase();
  const note = text(input.note, 500);
  if (name.length < 2) return { ok: false, error: "Add your name." };
  if (company.length < 2) return { ok: false, error: "Add the company you're with." };
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(email)) return { ok: false, error: "That email doesn't look right. Check it and try again." };
  return { ok: true, name, company, email, note };
}

/** Seconds until a request made at `createdAt` should be gone. KV needs at least 60. */
function secondsLeft(createdAt: string, deps: Deps): number {
  const end = Date.parse(createdAt) + ACCESS_KEEP_DAYS * DAY;
  return Math.max(60, Math.ceil((end - deps.now().getTime()) / 1000));
}

export async function listAccessRequests(env: Env): Promise<AccessRequest[]> {
  const { keys } = await env.STORE.list({ prefix: "areq:" });
  const all: AccessRequest[] = [];
  for (const k of keys) {
    const raw = await env.STORE.get(k.name);
    if (raw) all.push(JSON.parse(raw) as AccessRequest);
  }
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Stores a request, or returns null when too many are already waiting. */
export async function createAccessRequest(
  env: Env,
  deps: Deps,
  fields: { name: string; company: string; email: string; note: string },
): Promise<AccessRequest | null> {
  const waiting = (await listAccessRequests(env)).filter((r) => r.status === "pending").length;
  if (waiting >= ACCESS_MAX_PENDING) return null;
  const request: AccessRequest = { id: crypto.randomUUID(), createdAt: deps.now().toISOString(), status: "pending", ...fields };
  await env.STORE.put(key(request.id), JSON.stringify(request), { expirationTtl: secondsLeft(request.createdAt, deps) });
  return request;
}

/**
 * Approves or declines a pending request. Approval makes a code labelled with
 * the company, valid for 90 days, and a personal link for it. The link is
 * returned once, to the owner, and stored nowhere.
 */
export async function decideAccess(
  env: Env,
  deps: Deps,
  id: string,
  decision: "approved" | "declined",
  site: string,
): Promise<{ request: AccessRequest; link?: string } | { error: string; status: number }> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return { error: "Not found", status: 404 };
  const raw = await env.STORE.get(key(id));
  if (!raw) return { error: "Not found", status: 404 };
  const request = JSON.parse(raw) as AccessRequest;
  if (request.status !== "pending") return { error: `Already ${request.status}.`, status: 409 };

  let link: string | undefined;
  if (decision === "approved") {
    const expiresAt = new Date(deps.now().getTime() + ACCESS_LINK_DAYS * DAY).toISOString();
    // The code keeps the company and the person's name, not their email.
    const made = await createCode(env, deps, { label: request.company, note: `${REQUESTED_NOTE} ${request.name}, ${request.company}.`, expiresAt });
    const withLink = await createLink(env, deps, made.record.id);
    if (!withLink) return { error: "The code was made but its link wasn't. Make one on the Access codes tab.", status: 500 };
    request.codeId = made.record.id;
    link = `${site.replace(/\/+$/, "")}/${withLink.slug}`;
  }
  request.status = decision;
  request.decidedAt = deps.now().toISOString();
  await env.STORE.put(key(id), JSON.stringify(request), { expirationTtl: secondsLeft(request.createdAt, deps) });
  return { request, link };
}

/** The email the owner sends with the link, from their own mail app. */
export function approvalEmail(request: Pick<AccessRequest, "name">, link: string, site: Pick<Site, "firstName">): { subject: string; body: string } {
  const first = request.name.split(/\s+/)[0];
  return {
    subject: "Your link to my assistant",
    body:
      `Hi ${first},\n\nThanks for asking. Here's your link:\n\n${link}\n\n` +
      `It works for ${ACCESS_LINK_DAYS} days. Ask it anything about my work, and try the demos while you're there.\n\n${site.firstName}`,
  };
}

/** Plain text for the owner's notification. Nothing the visitor typed is read as formatting. */
export function accessNotice(request: AccessRequest, site: Pick<Site, "title">, adminUrl: string): { subject: string; text: string } {
  return {
    subject: `${site.title}: access request from ${request.name}, ${request.company}`,
    text:
      `New access request on ${site.title}\n\n` +
      `Name: ${request.name}\nCompany: ${request.company}\nEmail: ${request.email}\n` +
      (request.note ? `Note: ${request.note}\n` : "") +
      `\nNothing has been granted or sent. Approve or decline: ${adminUrl}`,
  };
}
