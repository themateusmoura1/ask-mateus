// Words that must never appear in a commit or in uploaded knowledge, for
// example internal project names. Neither the words nor their hashes are in
// the repo: a hash of a short name can be confirmed by anyone who guesses it.
// The hashes are read from .banned.local.json (git-ignored). Copy
// .banned.local.example.json to start one. Without it nothing is checked.
//
// To add a word, run:
//   node scripts/banned.mjs hash <word>
// and paste the result into that file.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const file = join(dirname(fileURLToPath(import.meta.url)), "..", ".banned.local.json");
const local = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};

/** Never allowed, in the repo or in the notes. */
export const BANNED_HASHES = new Set(local.banned ?? []);

/**
 * Names that are fine in the private notes but must not appear in the repo,
 * for example a company a private demo variant was written for.
 */
export const REPO_ONLY_HASHES = new Set(local.repoOnly ?? []);

export function hashWord(word) {
  return createHash("sha256").update(`banned|${word.trim().toLowerCase()}`).digest("hex");
}

/**
 * Counts the banned words in a piece of text. It checks every run of letters,
 * in any case, so a name is caught inside camelCase or a file path too.
 *
 * @returns {number} how many distinct banned words were found
 */
export function countBanned(text, hashes = BANNED_HASHES) {
  if (!hashes.size) return 0;
  const seen = new Set();
  let found = 0;
  for (const run of String(text).toLowerCase().match(/\p{L}{4,}/gu) ?? []) {
    if (seen.has(run)) continue;
    seen.add(run);
    if (hashes.has(hashWord(run))) found++;
  }
  return found;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && process.argv[2] === "hash") {
  console.log(hashWord(process.argv[3] ?? ""));
}
