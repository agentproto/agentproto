# ADAPTER.md — implementing AIP-53 (app/v1) in a host runtime

This document is the implementer's guide for any runtime, framework, or
language that wants to **author, load, validate, install, and serve**
AIP-53 apps — [`APP.md`](/docs/aip-53) bundles. It is normative for the
parts marked **MUST** and informative for the parts marked **SHOULD**.

The audience is a runtime author — someone exposing `defineApp` to app
authors or an install/run surface to users. App authors should read the
AIP's [Emitted layout](/docs/aip-53#emitted-layout) section, not this
file.

The canonical TypeScript implementation lives at
[`packages/app`](https://github.com/agentproto/ts/tree/main/packages/app)
(bundle authoring, `emit`/`load`) and
[`packages/runtime`](https://github.com/agentproto/ts/tree/main/packages/runtime)
(install/run lifecycle, UI bridge, data plane). This guide is the
language-agnostic projection of what those packages actually do.

## Contract overview

A conforming host implements five responsibilities:

1. **Author** — accept an `AppDefinition` through a `defineApp`-shaped
   constructor, enforce the conformance rules (below), and return a
   frozen handle.
2. **Emit / load** — write the bundle layout to disk and read it back,
   re-validating on every load.
3. **Install / run** — validate an emitted dir, persist an installed
   record, spawn sessions per agent, and report/stop them.
4. **Serve the UI** — static files + the `window.McpApp` bridge +
   server-side allowlist enforcement.
5. **Operate the data plane** — app-scoped durable storage with the
   traversal guard, resolution rules, and atomic writes.

Responsibilities 4 and 5 are each specified normatively in the AIP
([The UI surface contract](/docs/aip-53#the-ui-surface-contract), [The
app data plane](/docs/aip-53#the-app-data-plane-app_data_)); this guide
focuses on 1–3 and points at the rest.

## Bundle validation — the conformance rules a host MUST enforce

Validate at `defineApp` time AND again on every load. The reference
implementation enforces these in `defineApp`
(`packages/app/src/define-app.ts`) and re-runs the same construction
path in `loadAppHandle`:

1. **Agents-or-UI.** `agents` MUST be non-empty unless `ui` is present.
   A UI-only app (empty/omitted `agents` + a `ui` block) is conforming
   and first-class; this codifies `define-app.ts:60-64` and the five
   builtin panels in `packages/apps/src/index.ts` that ship as
   `agents: []`. An app with neither agents nor `ui` MUST be refused.
2. **Unique ids.** Duplicate agent ids or duplicate workflow ids in one
   bundle MUST be refused.
3. **Attachment invariant, both directions.** Every agent
   `workflows[]` ref resolves to a bundled workflow; every bundled
   workflow is referenced by at least one agent. A UI-only app bundles
   zero workflows (a workflow nobody references is an orphan).
4. **`id` non-empty when present.** Omitted `id` = anonymous bundle —
   emittable and runnable in-process, but not installable by id.
5. **`ui.html` non-empty when `ui` is present.**
6. **`dev.launch` non-empty when `dev` is present.**
7. **`artifact.path` / `skill.path` non-empty when present.** (The
   reference implementation currently checks non-emptiness only;
   absolute-path enforcement is a known follow-up — do not ship a host
   that silently accepts a relative path into `emit`.)
8. **Version default.** `id` set + `version` omitted → `"0.1.0"`.
   Anonymous bundles carry no default version.
9. **No I/O at `defineApp` time.** I/O is confined to `emit(dir)` and
   `loadAppHandle(dir)`.

Error style: name the offending field and what was received (the
reference `AppDefinitionError` prefixes every message with
`defineApp (app):`). A bare "invalid app" is not sufficient.

## Emission and loading

`emit(dir)` writes exactly the [Emitted
layout](/docs/aip-53#emitted-layout): `AGENT.md` per agent (id with any
`@owner/` prefix stripped), `WORKFLOW.md` per workflow (written once,
shared), `ui/index.html` when `ui` is set, `artifact/` and `skill/`
copies when set, and `APP.md` always. Fields the definition omitted MUST
NOT appear in the frontmatter — no `undefined`/`null` placeholders.

`loadAppHandle(dir)` MUST:

- reject frontmatter whose `schema` is not exactly `app/v1`;
- reject `agents`/`workflows` entries that are not `{ id, path }`;
- resolve every ref against `dir` and parse each `AGENT.md` /
  `WORKFLOW.md` through the AIP-42 / AIP-15 readers;
- re-run the loaded handles through the same construction path as
  `defineApp`, so the conformance rules re-validate on every load;
- name the offending path in every failure.

## Install and run lifecycle

The reference daemon exposes `app_install`, `app_run`, `app_status`,
`app_stop`, `app_apply` / `app_unapply`, `app_list` / `app_list_applied`
/ `app_uninstall`, `app_catalog`, `app_artifact_get`, `app_skill_get`,
and the data/external/state tools — 22 `app_*` tools in total (see the
AIP's [Reference tooling](/docs/aip-53#reference-tooling-informative)
table). None of these names is normative; the following behaviour is:

- **Install validates before persisting.** The reference install path
  re-loads the bundle, checks the skill surface (`SKILL.md` present,
  non-empty `name`/`description` frontmatter), cross-checks every
  `WORKFLOW.md` `tool` step id against the host's dispatchable tools,
  validates `externalReadRoots` (must exist as real directories), and
  resolves the data dir. It does NOT validate agent-declared `tools[]`
  — surface `unvalidatedAgentTools` on the install result so callers
  know.
- **Run is per-agent sessions.** `app_run` spawns one session per
  selected agent (all by default); an app with zero agents has nothing
  to run — its UI panel is the surface. Sessions are addressable through
  `app_status` / `app_stop`.
- **Apply gates run.** The reference refuses to run an app that isn't
  applied to the requested scope.
- **Setup gates run too, when `setup[]` is declared.** Install records
  the app first, then runs the [setup
  pipeline](/docs/aip-53#setup-steps-setup); until every non-`optional`,
  applicable step is satisfied the app is not ready and `app_run` fails
  with `setup_required` (pending ids attached).

## Setup steps

Reuse your AIP-29 setup engine; the app form adds four step kinds and a
ledger fingerprint. Checklist for a host:

1. **Ledger per `(app.id, workspace.id, user.id)`** with per-step
   `status`, `at`, `appVersion`, `fingerprint`, `skippedViaSkipIf`,
   `persistedTo`, plus a non-secret `answers` map. File mode 0600. Never
   write a secret value, token or pairing identity into it.
2. **Fingerprint** = stable hash of the step's definition (key order
   independent). An app update re-runs only new or changed steps.
3. **Order of skipping:** `when` false, then `skip_if`, then a `done`
   ledger entry with an unchanged fingerprint, then the kind's live probe
   (secret slot populated, auth-profile threshold met, pairing binding
   present, choice answered). `check` is never ledgered done.
4. **`cmd` consent.** Print the verbatim text of every `cmd`,
   `skip_if.cmd`, `persist.cmd` and `check.cmd` and require explicit
   consent; `--yes` alone is not consent. Leave the step pending and
   report `setup_consent_required` otherwise.
5. **Non-interactive:** apply defaults, leave human-only steps (secret,
   oauth, external, pairing, undefaulted choice) `pending`, report
   `setupState: "required"`, never block on stdin.
6. **Fail closed:** an unknown `kind` or `pairing` channel on a
   non-optional step is `setup_unsupported_step`, not a silent skip.
7. **Setup UI is host-owned.** Do not expose a way for the app's `ui`
   to answer a step or read a secret; expose only `answers` and the
   pending list.

## Serving the UI

Three things, all normative in the AIP and all shipped in the reference
implementation:

1. **Static-first.** `.agentproto/ui/index.html` is the entry point;
   relative asset paths only; no server-side routing.
2. **The bridge.** Inject `window.McpApp` (`connect()` →
   `{ callTool, updateModelContext, openLink, onTeardown }`) before the
   page's scripts run. Return the raw MCP `tools/call` envelope from
   `callTool` — unwrapping is the client library's job.
3. **Allowlist enforcement, server-side, every call.** A UI-originated
   call to a tool id absent from the app's `ui.tools[]` MUST be refused
   before dispatch, naming the tool and the full allowlist. This is the
   security boundary — a client-side check is not a boundary.

## Owner opening from a messaging client

Optional. A host that offers it implements
[Owner opening from a messaging client](/docs/aip-53#owner-opening-from-a-messaging-client)
and MUST:

1. Keep an owner list and a global switch, both off by default, apart from
   the list of people allowed to answer approvals. No agent tool writes
   either.
2. Serve the entry page itself at `/apps/<appId>/open/<client>[/<page>]`:
   read the proof, erase it from the address, store nothing, load no
   client script, refuse a same-origin frame.
3. Check the proof: authentic (Telegram: HMAC, or Ed25519 `signature`,
   preferred), at most 300 seconds old, issued for a configured bot,
   account in the owner list. Remember its hash and refuse it for any app
   but the first.
4. Hand over a single-use code (60 seconds, bound to the app) in the
   fragment; the bridge script erases it, swaps it for a session key
   (12 hours, one app) and keeps it in memory only.
5. On every call re-check: owner listed, switch on, app not closed,
   `access.remote` not `false`, app not isolated.
6. Open a tool only if it is in this app's `ui.tools`, is a read once the
   runner is resolved (host read list; or `exposes` `access: read`; or
   TOOL.md risk 0, trivial, no approval) and is outside the closed set.
   Where `access: read` and the TOOL.md disagree (approval, non-trivial
   cost, `mutates`, `risk_level` above 0), the stricter wins.
   Unknown or undescribed is closed. Force the route's app id on
   `app_data_*` and `app_state_*`; check the inner tool of an envelope.
7. Apply `ui.remote` (`open`, `close`, `page`), show `ui.remote.open` in
   the install and update plan, and refuse with `host_only` what can only
   be done on the host.
8. Rate-limit the entry and exchange routes; audit one line per opening
   and per refusal, never a proof, code or key.

## The data plane

Implement [The app data
plane](/docs/aip-53#the-app-data-plane-app_data_) verbatim. As of the
2026-12-01 data-plan amendment the placement side is host-owned:

1. **The data plan.** Resolve an installed app's data dir by
   precedence: an explicit install argument, then the per-app
   configuration entry (`apps.dataDirs.<appId>`), then the recorded
   path, then the global root (`apps.dataRoot`, else
   `AGENTPROTO_APP_DATA_ROOT`, else `<daemon dir>/app-data`, the app's
   dir `<root>/<encoded id>`). Levels 1 to 3 name the app's dir
   itself; its root is the nearest ancestor carrying the root marker,
   the dir included, and no marker-bearing ancestor means
   `APP_DATA_UNAVAILABLE`, nothing created. The state dir follows the
   same mechanism under `apps.stateRoot`. `APP.md`'s `data.dir` no
   longer places anything: it names the legacy location inside the
   code dir, the source a relocation copies from.
2. **Forbidden locations.** Refuse a resolved dir — and the roots —
   under the app's code dir, inside a git working tree, or under a
   temporary folder, after resolving symlinks. The control runs at
   config load and at install/relocation time, not per start. A
   recorded dir that predates the control keeps working, reported as
   an issue.
3. **Markers and the availability guard.** `.agentproto-data-root.json`
   at the root is written only by the operator's
   `app data init-root` command — never by the daemon.
   `.agentproto-app-data.json` per app dir, plus the initialized flag
   and root id on the installed-app record. Before any read or write,
   data or state: root marker absent or different → refuse with
   `APP_DATA_UNAVAILABLE`, create nothing; initialized app's dir or
   marker missing → refuse with `APP_DATA_MISSING`, recreate nothing;
   app marker unreadable or naming another app or root → refuse with
   `APP_DATA_CONFLICT`, overwrite nothing. First initialization
   adopts an existing dir only when its marker names this app AND
   this root; uninstall never deletes the data or state dir, so a
   reinstall finds and re-adopts its data. Both marker filenames are
   reserved: no `app_data_read`/`app_data_write` may resolve onto
   them.
4. **Addressing.** The persisted `dataDir` is the primary root; the
   legacy `data/` collapse and the legacy code-root fallback apply only
   to records whose data still sits under the code dir — the fallback
   is cut once data lives outside (fresh install or completed
   relocation), for reads, writes and listing alike.
5. **The traversal guard.** No absolute paths, no drive-letter
   prefixes, resolved-target containment, plus a realpath check so
   symlinks cannot escape. The guard runs on every call, read and
   write alike.
6. **The atomic write.** Tmp + `rename`, never a partial file; parent
   directories created lazily, but only past the availability guard.
   `app_state_append` never reaches agent sessions or a UI allowlist by
   default.
7. **Relocation.** `app data relocate` copies, never moves: refuse busy
   apps, lock per app, manifest the source (paths, sizes, SHA-256),
   copy (symlinks as links, an escaping link is blocking; SQLite with
   its `-wal`/`-shm`), verify both manifests and re-check the source,
   switch the record atomically keeping `previousDataDir`, rename the
   source `<source>.migrated-<date>` and leave it — reported until
   purged when it still sits under the code dir. Without `--to` the
   target is the configuration-named location; `--to` names the app's
   new dir itself, whose root (nearest marker-bearing ancestor) must
   already be initialized. One invocation moves data and state
   together. `--rollback` only without writes since the switch, else
   `--discard-new`. `app data purge <path>` deletes a retired dir
   only, explicit confirmation required; `app data reinit <appId>` is
   the explicit write-off after `APP_DATA_MISSING`.
8. **The `data` block and the dictionary.** `dictionary`
   (default `.agentproto/DATA.md`) is read from the code dir; its
   `entries` header carries one line per top-level entry with `path`
   and `durability` (`durable` | `cache` | `secret`). Matching is by
   top-level segment, trailing slash optional. `config.example` is
   tracked in the code dir, `config.file` resolves in the data dir;
   at first initialization the host copies the example to
   `config.file` when missing and copies `seed` without overwriting
   what exists — provisioning is never refused by `enforce`.
   `enforce: warn` (default) logs an undeclared write, `strict`
   refuses it; a `secret` entry refuses agent reads with
   `APP_DATA_SECRET` (listing still shows it, the app's own UI may
   read it); a `cache` entry is dropped whole or not at all. Every
   field is optional: an `APP.md` without them validates unchanged.

## Packaging

Ship `pack`/`unpack` per [The `.agentapp` package
format](/docs/aip-53#the-agentapp-package-format-agentappv1): aggregate
SHA-256 over sorted concatenated bytes, `node_modules`/`.git` excluded
unconditionally, digest mismatch refuses the unpack.

## Validation checklist

- [ ] `APP.md` frontmatter validates against [`./APP.schema.json`](./APP.schema.json)
- [ ] All ten conformance rules enforced at define-time and load-time
- [ ] UI-only apps (empty `agents`, `ui` present) construct, emit, and install
- [ ] An app with neither agents nor `ui` is refused with a named error
- [ ] Every attachment violation names the dangling ref or orphan
- [ ] `window.McpApp` injected before page scripts; raw envelope returned
- [ ] Allowlist enforced server-side on every UI call
- [ ] `ui.remote` (when present) closed: `open` within `ui.tools`, `page` plain segments only
- [ ] Owner opening (when offered): off by default; proof checked in full and bound to its first app; code in the fragment erased by the bridge; key in memory only; every call re-checked; closed set never opened; `host_only` distinct from expired and withdrawn; audit holds no proof, code or key
- [ ] Traversal guard rejects `../`, absolute, drive-letter, and symlink-escape paths
- [ ] Data dir resolves by the data plan (install argument → `apps.dataDirs.<id>` → record → `apps.dataRoot`); code-dir, git-worktree and tmp locations refused; the root marker is never written by the daemon; `APP_DATA_UNAVAILABLE` / `APP_DATA_MISSING` / `APP_DATA_CONFLICT` refused before any read or write and the two marker filenames reserved from the plane; a relocation copies, verifies both manifests, and never deletes the source; uninstall keeps the data and state dirs
- [ ] Writes are atomic (tmp + rename)
- [ ] `setup[]` (when present): ids unique, `when` references earlier steps, one `persist` slot, `choice.default` among its options, no `persist.answer` on secrets
- [ ] `setup` ledger holds no secret value; `cmd` steps need explicit consent; headless runs stop at `setup_required`
