#!/usr/bin/env node
/**
 * Compile every specs/*.mdx with the MDX compiler (@mdx-js/mdx), the same
 * call agentproto.sh makes on the synced files, and fail on any page that
 * does not compile.
 *
 * check-mdx-safe.mjs only greps for two known constructs; this catches
 * everything else MDX rejects (unclosed `<tag>`, a bare `<` or `{` in
 * prose, ...) at the source instead of in the site's build.
 *
 * Needs `@mdx-js/mdx` resolvable from this repo:
 *   npm install --no-save @mdx-js/mdx@3
 *
 *   node scripts/check-mdx-compile.mjs [root]
 */
import { readFileSync, readdirSync } from "node:fs"
import { join, relative } from "node:path"
import { compile } from "@mdx-js/mdx"

const ROOT = process.argv[2] ?? "."
const SPECS = join(ROOT, "specs")

// Frontmatter is YAML, not MDX. Blank it (keeping line count) so reported
// line numbers match the file on disk.
function stripFrontmatter(src) {
  if (!src.startsWith("---\n")) return src
  const end = src.indexOf("\n---\n", 4)
  if (end === -1) return src
  const consumed = src.slice(0, end + 5).split("\n").length - 1
  return "\n".repeat(consumed) + src.slice(end + 5)
}

let failures = 0
let count = 0
for (const name of readdirSync(SPECS).sort()) {
  if (!name.endsWith(".mdx")) continue // resources/ is never MDX-compiled
  const file = join(SPECS, name)
  count++
  try {
    await compile(stripFrontmatter(readFileSync(file, "utf8")), { format: "mdx" })
  } catch (err) {
    failures++
    const line = err.place?.line ?? err.line ?? 1
    const rel = relative(ROOT, file)
    console.error(`::error file=${rel},line=${line}::MDX compile error: ${err.reason ?? err.message}`)
    console.error(`  ${rel}:${line}  ${String(err.message).split("\n")[0]}`)
  }
}

if (failures > 0) {
  console.error(`\n${failures} of ${count} spec page(s) do not compile as MDX; agentproto.sh would fail to build.`)
  process.exit(1)
}
console.log(`check-mdx-compile: all ${count} specs/*.mdx compile.`)
