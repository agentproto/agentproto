#!/usr/bin/env node
/**
 * Self-test for scripts/check-app-examples.mjs — run:
 *   node scripts/self-test-app-examples.mjs
 *
 * A green check alone proves nothing (the corpus is clean on main), so this
 * injects known-broken manifests into throwaway copies under the OS temp
 * dir and shows the checker catches each one — naming the true file:line —
 * then shows the real corpus passes. The real corpus is never written to.
 *
 *   leg 1  real corpus                              -> exit 0
 *   leg 2  temp copy, an unknown root key added to
 *          one example (closed manifest)            -> exit 1, exactly
 *          that block, "additional properties"
 *   leg 3  temp copy, `enforce: nope` in the data
 *          block (enum)                             -> exit 1, exactly
 *          that block, "allowed values"
 *   leg 4  temp copy, a ```md block with no
 *          frontmatter appended                     -> exit 0 (not a
 *          manifest: over-flagging would break prose)
 *
 * Needs `ajv` and `yaml` resolvable from this repo, like the checker.
 */
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = join(here, "..")
const checker = join(here, "check-app-examples.mjs")
const EXAMPLES = join("specs", "resources", "aip-53", "draft", "EXAMPLES.md")
const SCHEMA = join("specs", "resources", "aip-53", "draft", "APP.schema.json")

let failures = 0
const check = (ok, what) => {
  if (ok) console.log(`  ok   ${what}`)
  else {
    failures++
    console.error(`  FAIL ${what}`)
  }
}

const run = (root) => spawnSync("node", [checker, root], { encoding: "utf8" })
const lineOf = (text, needle) => {
  const idx = text.split("\n").findIndex((l) => l.includes(needle))
  if (idx === -1) throw new Error(`self-test bug: needle not found: ${needle}`)
  return idx + 1
}
// The 1-based line of the frontmatter of the ```md block holding the
// needle: the fence line, plus one for the first content line (`---`).
const fmLineOf = (text, needle) => {
  const lines = text.split("\n")
  const idx = lines.findIndex((l) => l.includes(needle))
  if (idx === -1) throw new Error(`self-test bug: needle not found: ${needle}`)
  let fence = idx
  while (fence >= 0 && lines[fence] !== "```md") fence--
  if (fence === -1) throw new Error(`self-test bug: no md fence line above: ${needle}`)
  return fence + 2
}
const poison = (text, needle, replacement) => {
  const out = text.replace(needle, replacement)
  if (out === text) throw new Error(`self-test bug: pattern did not match: ${needle}`)
  return out
}

// --- leg 1: the real corpus passes ---
console.log("leg 1 — real corpus, expect exit 0")
{
  const r = run(repoRoot)
  console.log(r.stdout.trimEnd())
  check(r.status === 0, `exit 0 on the real corpus (got ${r.status})`)
}

// Legs 2-4 copy the pair into tmp/repo so nothing real is written to.
const makeTempRepo = (examplesText) => {
  const root = mkdtempSync(join(tmpdir(), "check-app-examples-"))
  mkdirSync(join(root, "specs", "resources", "aip-53", "draft"), { recursive: true })
  cpSync(join(repoRoot, SCHEMA), join(root, SCHEMA))
  writeFileSync(join(root, EXAMPLES), examplesText)
  return root
}

// --- leg 2: an unknown root key in one example's frontmatter ---
console.log("leg 2 — unknown root key, expect exit 1 naming that block")
{
  const original = readFileSync(join(repoRoot, EXAMPLES), "utf8")
  const needle = "category: travel"
  const poisoned = poison(original, needle, `${needle}\nlegacy-bogus-key: true`)
  const root = makeTempRepo(poisoned)
  try {
    const r = run(root)
    const want = `${EXAMPLES}:${fmLineOf(poisoned, needle)}`
    check(r.status === 1, `exit 1 (got ${r.status})`)
    check((r.stdout + r.stderr).includes(want), `names the block frontmatter line (${want})`)
    check((r.stdout + r.stderr).includes("additional properties"), `reports the closed-manifest rule`)
    check(r.stderr.includes("legacy-bogus-key") || r.stderr.includes("additional"), `names the offending key`)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

// --- leg 3: an enum violation in the data block ---
console.log("leg 3 — `enforce: nope` in the data block, expect exit 1 naming that block")
{
  const original = readFileSync(join(repoRoot, EXAMPLES), "utf8")
  const needle = "enforce: warn"
  const poisoned = poison(original, needle, "enforce: nope")
  const root = makeTempRepo(poisoned)
  try {
    const r = run(root)
    const want = `${EXAMPLES}:${fmLineOf(poisoned, "enforce: nope")}`
    check(r.status === 1, `exit 1 (got ${r.status})`)
    check((r.stdout + r.stderr).includes(want), `names the block frontmatter line (${want})`)
    check((r.stdout + r.stderr).includes("allowed values"), `reports the enum rule`)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

// --- leg 4: a ```md block with no frontmatter is skipped, not flagged ---
console.log("leg 4 — a ```md block that is not a manifest, expect exit 0")
{
  const original = readFileSync(join(repoRoot, EXAMPLES), "utf8")
  const appended =
    original.trimEnd() +
    "\n\n## 99. Prose appendix (not a manifest)\n\n```md\nJust a markdown snippet, no frontmatter.\n```\n"
  const root = makeTempRepo(appended)
  try {
    const r = run(root)
    console.log(r.stdout.trimEnd().split("\n").at(-1))
    check(r.status === 0, `exit 0 (got ${r.status}) — a non-manifest block must not fail the check`)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

if (failures > 0) {
  console.error(`\n${failures} self-test failure(s).`)
  process.exit(1)
}
console.log("\nself-test-app-examples: every leg behaved.")
