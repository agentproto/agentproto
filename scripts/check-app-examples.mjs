#!/usr/bin/env node
/**
 * Validate every APP.md frontmatter block of an AIP-53 EXAMPLES.md
 * against the draft APP.schema.json.
 *
 * EXAMPLES.md claims "every example round-trips against
 * ./APP.schema.json"; nothing enforced the claim. The frontmatter blocks
 * are prose to every other check in this repo, and a field renamed in the
 * schema (or in an example) drifted silently — check-spec-json only
 * parses the schema, it never compiles it or validates anything with it.
 *
 * This check extracts each ```md-fenced block of EXAMPLES.md, reads it as
 * an APP.md (frontmatter between the opening --- and the next bare ---),
 * parses the frontmatter as YAML and validates it against APP.schema.json
 * (JSON Schema 2020-12). Blocks fenced otherwise (```yaml excerpts,
 * ```json markers, tables) are not APP.md manifests and are skipped; so is
 * a ```md block that carries no frontmatter — not every markdown snippet
 * in an examples file is a manifest.
 *
 * Needs `ajv` and `yaml` resolvable from this repo:
 *   npm install --no-save --no-package-lock ajv@8 yaml@2
 *
 *   node scripts/check-app-examples.mjs [root]
 *
 * House style follows scripts/check-refs.mjs: plain Node ESM, no deps the
 * repo does not carry, counted summary, exit 1 on failure with `file:line`
 * for each.
 */
import { readFileSync } from "node:fs"
import { join, relative } from "node:path"
import Ajv2020 from "ajv/dist/2020.js"
import { parse as parseYaml } from "yaml"

const ROOT = process.argv[2] ?? "."

// One examples/schema pair per AIP that ships both. Only AIP-53 does
// today; a second entry is a two-line addition.
const TARGETS = [
  {
    aip: 53,
    examples: "specs/resources/aip-53/draft/EXAMPLES.md",
    schema: "specs/resources/aip-53/draft/APP.schema.json",
  },
]

/**
 * The ```md-fenced blocks of a markdown file, each as the text between the
 * fence lines plus the 1-based file line of its first content line. Only a
 * fence whose info string is exactly `md` opens a block; an excerpt fenced
 * `yaml` or `json` is not a manifest and is skipped.
 */
function mdFencedBlocks(text) {
  const lines = text.split("\n")
  const blocks = []
  let open = false
  let buf = []
  let start = 0
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (!open && line === "```md") {
      open = true
      buf = []
      start = i + 2 // 1-based line of the first content line
      continue
    }
    if (open && line === "```") {
      open = false
      blocks.push({ text: buf.join("\n"), line: start })
      continue
    }
    if (open) buf.push(line)
  }
  return blocks
}

/**
 * The APP.md frontmatter of a block: the lines between the opening `---`
 * and the next bare `---`. Null when the block is not a manifest.
 */
function frontmatterOf(block) {
  const lines = block.text.split("\n")
  if (lines[0] !== "---") return null
  const close = lines.indexOf("---", 1)
  if (close === -1) return null
  return { yaml: lines.slice(1, close).join("\n"), fmLine: block.line }
}

let failures = 0
let totalBlocks = 0

for (const target of TARGETS) {
  const examplesPath = join(ROOT, target.examples)
  const schemaPath = join(ROOT, target.schema)
  const relExamples = relative(ROOT, examplesPath)

  const schema = JSON.parse(readFileSync(schemaPath, "utf8"))
  const ajv = new Ajv2020({ strict: false, allErrors: true })
  const validate = ajv.compile(schema)

  let validated = 0
  for (const block of mdFencedBlocks(readFileSync(examplesPath, "utf8"))) {
    const fm = frontmatterOf(block)
    if (!fm) continue
    validated++
    let manifest
    try {
      manifest = parseYaml(fm.yaml)
    } catch (err) {
      failures++
      console.error(`  ${relExamples}:${fm.fmLine} — YAML parse error: ${err.message.split("\n")[0]}`)
      continue
    }
    const label = typeof manifest?.id === "string" ? manifest.id : "<no id>"
    if (!validate(manifest)) {
      failures++
      for (const err of validate.errors ?? []) {
        const at = err.instancePath === "" ? "the manifest root" : err.instancePath
        // ajv names an offending additional property in params, not in
        // the message; surface it, or the diagnostic would not say which.
        const which = err.params?.additionalProperty ? ` (${err.params.additionalProperty})` : ""
        console.error(`  ${relExamples}:${fm.fmLine} — ${label}: ${at} ${err.message}${which}`)
      }
    }
  }
  totalBlocks += validated
  console.log(`check-app-examples: aip-${target.aip}: ${validated} APP.md block(s) of ${relExamples} validated against ${relative(ROOT, schemaPath)}.`)
}

if (failures > 0) {
  console.error(`\n${failures} failure(s); EXAMPLES.md does not round-trip against APP.schema.json.`)
  process.exit(1)
}
console.log(`check-app-examples: all ${totalBlocks} APP.md example block(s) validate.`)
