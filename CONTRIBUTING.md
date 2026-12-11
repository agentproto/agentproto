# Contributing to the Agent Protocol Specs

Thanks for considering an AIP. The full submission guide lives at
**[agentproto.sh/docs/propose-aip](https://agentproto.sh/docs/propose-aip)**.
This file is the GitHub-side quick reference.

## Quick path

```bash
# 1. Fork this repo
git clone https://github.com/agentproto/agentproto
cd agentproto
git checkout -b propose-<your-slug>

# 2. Copy the template
cp specs/aip-template.mdx specs/aip-XXXX.mdx

# 3. Fill in frontmatter + the 7 required sections
$EDITOR specs/aip-XXXX.mdx

# 4. Open a PR. Editors assign a real number on PR open.
git push origin propose-<your-slug>
gh pr create
```

## Required frontmatter

Every AIP MUST start with YAML frontmatter:

```yaml
---
aip: XXXX                                   # Editors assign — leave as XXXX
title: <short, descriptive title>
author: <Your Name <your@email>>
status: Draft                                # Always start here (Draft | Review | Stable | Final)
type: Meta | Schema | Core                  # Pick exactly one
created: YYYY-MM-DD
requires: [<aip>, <aip>]                    # Optional — list AIPs this depends on
replaces: <aip>                              # Optional — only if this supersedes a prior Final AIP
discussions-to: <github discussion URL>     # Optional but encouraged
ref-impl: <repo URL>                         # Required for Schema/Core
version: <semver>                           # Required once Stable; 1.0.0 at promotion
---
```

## Required body sections

1. **Abstract** — 2-3 sentences
2. **Motivation** — what problem this solves
3. **Specification** — the normative content (Zod / TypeScript / JSON Schema / BNF / prose)
4. **Rationale** — why these design choices, what alternatives were considered
5. **Reference Implementation** — link to working code (required for Schema/Core)
6. **Backwards Compatibility** — required only if `replaces` is set
7. **Security Considerations** — required for Core, recommended for Schema

## Lifecycle

```
Draft  →  Review  →  Stable  →  Final
   ↘   ↘______________↗           ↓
    Withdrawn                Superseded

(Draft → Stable is allowed when the implementation already exists and is used.)
```

- **Draft** — open for substantial change
- **Review** — minimum 14 days, clock resets on substantive changes
- **Stable** — real reference implementation, published and used by a host; required sections complete; versioned (`version`, `1.0.0` at promotion): a compatible revision bumps the version and is logged in the file's Revision history, a breaking change needs a new AIP that replaces it. A Draft may become Stable directly
- **Final** — only errata accepted; replacing requires a new AIP
- **Superseded** — replaced by a later AIP
- **Withdrawn** — author or editors abandoned

## Reaching Stable

An AIP becomes `Stable` when it has a **real reference implementation that
is published and used by a host** (the reference runtime or another) and all
required sections are complete. A Draft may go straight to Stable when its
implementation already exists and is in use; Review is not required. For a
Meta AIP, whose reference implementation is optional, Stable asks instead that
the process or tooling it describes is in use. A
Stable AIP carries a `version` (`1.0.0` at promotion). A backward-compatible
revision bumps the version and adds a row to the file's *Revision history*.
A change that breaks conformant implementations needs a new AIP that
`replaces` the old one.

## The 2-implementer rule

To move from `Review` or `Stable` to `Final` (the 14 days of open review may be spent in either status), an AIP MUST have at least **two
independent implementations** — one of which MAY be the author's
reference impl, but at least one other MUST come from a different
organization or maintainer.

This is the registry's adoption filter. Without it, the namespace
becomes a graveyard of internal proposals dressed as standards.

## Editorial response timelines

| Action | Editor SLA |
|---|---|
| New PR opened | Number assigned within 7 days |
| `status:review` requested | Verified or rejected within 7 days |
| `Final` requested (post-Review) | Decision within 14 days |
| Errata PR on `Final` AIP | Reviewed within 7 days |

## Adjacency to other specs

AIPs explicitly defer to **MCP** (transport / tools), **A2A**
(agent-to-agent transport), **AGNTCY** (identity, discovery),
**AITP** (transactions / payments), and **Anthropic Skills**
(SKILL.md format) for the layers they own. AIPs live in the gaps these
specs leave — primarily the AI-company operating layer.

When proposing an AIP that overlaps with an existing spec from another
initiative, you MUST cite the overlap in the Rationale section and
explain why a new spec is needed rather than an extension. **Default
position: extend, don't fork.**

See [`related-standards.md`](related-standards.md) for the full
catalogue.

## Style guide

- **Be concrete.** Replace "the system" with the actual subject
- **Use small examples.** A 5-line YAML beats two paragraphs of prose
- **Cite prior AIPs by number.** Write `AIP-7`, not "the governance one"
- **Use RFC-2119 keywords.** MUST / SHOULD / MAY are normative
- **Reference adjacent specs.** Cite overlaps explicitly

## Discussion before drafting

For substantive design questions, open a thread in
[Discussions](https://github.com/agentproto/agentproto/discussions) before
opening a PR. Early feedback is cheap; spec rewrites are expensive.

## Code of conduct

This project follows the [Contributor Covenant 2.1](CODE_OF_CONDUCT.md).
Violations: open a private issue or email the editors.
