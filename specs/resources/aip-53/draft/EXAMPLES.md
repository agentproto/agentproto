# EXAMPLES.md — AIP-53 app/v1 in practice

Worked examples for the surfaces this AIP fixes. Every example round-trips
against [`./APP.schema.json`](./APP.schema.json) and the reference
implementation (`packages/app`, `packages/runtime`).

## 1. A UI-only app (empty `agents`, `ui` present)

The conformance rule legalised in the spec: `agents` MUST be non-empty
UNLESS `ui` is present. This is how the five daemon builtin panels ship
(`packages/apps/src/index.ts:14-20` — `agents: []`, UI-only).

```md
---
schema: app/v1
id: '@acme/pipeline-dashboard'
name: Pipeline Dashboard
version: 0.1.0
agents: []
ui:
  path: .agentproto/ui/index.html
  title: Pipeline Dashboard
  tools:
    - app_list
    - app_status
    - app_data_read
    - app_data_write
---

Live view of pipeline runs, backed entirely by the app data plane.
```

- `defineApp({ agents: [], ui: { html: "<html>…" } })` constructs — no error.
- `defineApp({ agents: [] })` (no `ui`) throws; so does `defineApp({})`.
- A UI-only app bundles zero workflows: a bundled workflow with no
  referencing agent would be an orphan (attachment invariant, rule 3).
- `ui.tools[]` is the UI's entire reach; the host enforces it on every
  call, server-side.

## 2. Declaring the `data` block

`data` describes what the app's durable data looks like. It never
places data — the host's data plan decides where it lives (see example
5). `dir` names the app's legacy location inside its code dir, the
source a relocation copies from.

```md
---
schema: app/v1
id: '@acme/trip-planner'
version: 0.1.0
agents:
  - id: '@acme/trip-scout'
    path: .agentproto/agents/trip-scout/AGENT.md
data:
  dir: "data"                      # legacy location in the code dir — not where data lives
  dictionary: .agentproto/DATA.md  # the default; shown for clarity
  config:
    example: config.example.json   # tracked in the code dir
    file: config.json              # resolved in the data dir
  seed: seed                       # copied into the data dir at first initialization
  enforce: warn                    # the default
  types:                           # records published outside the app, each with a bundled schema
    - name: trip
      version: 1
      schema: schemas/trip.json
  binds:                           # storage the host places; a bind's scope is advisory and defaults to host
    - name: trips
      kind: sqlite
      schema: true                 # the app runs these migrations itself
      migrations: migrations
    - name: photos
      kind: files
category: travel
---
```

Every field is OPTIONAL: `data: { dir: "data" }` alone — or no `data`
block at all, as in every other example on this page — validates
unchanged against the schema.

`types` and `binds` are the two lists AIP-53's *Declared types and named
binds* section defines: the record schemas the app publishes for other
consumers, and the storage the host places for it. A bind's `scope` is
advisory and defaults to `host`; the host decides where the storage
lives, never the bundle.

`category` is freeform — hosts surface it in catalogs/trees but MUST NOT
validate it against a fixed enum.

## 3. Data-plane addressing under the default layout

With `dataDir = <appDir>/data` (the pre-amendment default layout —
recorded installs still carry it; no fresh install lands there any
more), both spellings name the same file — the legacy `data/` prefix
collapses:

| App-relative path | Resolves to |
|---|---|
| `trips/x.json` | `<appDir>/data/trips/x.json` |
| `data/trips/x.json` | `<appDir>/data/trips/x.json` (same file) |
| `../secret` | **rejected** — traversal |
| `/etc/passwd` | **rejected** — absolute |
| `C:temp/x` | **rejected** — drive-letter prefix |
| `docs/link.json` → symlink to `/etc/passwd` | **rejected** — realpath escapes the root |

A path that does not exist under `dataDir` but exists under the app's
source dir (a pre-`dataDir` install) still resolves there — writes
update it in place — and `app_data_list` merges both views, data-dir
entries winning on name clashes. But only while the recorded `dataDir`
still sits under the code dir: once the app's data lives outside its
code (a fresh install under the data plan, or a completed relocation),
the fallback is cut and no read or write resolves under the code dir
any more.

## 4. An atomic write, observed

`app_data_write { appId, path: "dossiers/42/job.json", content: {...} }`
creates parents, writes `<target>.tmp.<pid>`, then renames it over
`job.json`. A concurrent `app_data_read` sees either the previous
contents or the complete new ones — never a partial file. `.json` paths
are pretty-printed on write and parsed on read (raw text fallback when
the bytes do not parse).

## 5. The data plan: resolution, markers, relocation

Where an installed app's data lives is the host's decision, resolved by
precedence, strongest first:

| Level | Source | Example |
|---|---|---|
| 1 | explicit argument at install | `app_install { dataDir: "/mnt/durable/trip-planner" }` |
| 2 | per-app configuration | `apps.dataDirs."@acme/trip-planner": /mnt/durable/trip-planner` |
| 3 | recorded path | the `dataDir` already on the installed-app record |
| 4 | global root | `apps.dataRoot`, else `AGENTPROTO_APP_DATA_ROOT`, else `<daemon dir>/app-data` — the app's dir is `<root>/<encoded id>` |

The state dir resolves the same way (`apps.stateRoot`, default
`<daemon dir>/app-state`). A resolved dir is refused under the app's
code dir, inside a git working tree, or under a temporary folder; the
roots get the same check. What a conforming host does:

- `agentproto app data init-root /mnt/durable` writes
  `.agentproto-data-root.json` — a random id and a date — and nothing
  else ever writes it. The daemon never creates a root marker by
  itself. A data dir named explicitly (levels 1 to 3) is the app's
  directory itself; its root is the nearest `init-root`-marked
  ancestor, the dir included — no marked ancestor, no initialization.
- At the app's first initialization the host writes
  `.agentproto-app-data.json` into the app's dir (the app id, the root
  id, a date), and records on the installed-app record — which lives
  on the host's own disk — that the app was initialized under that
  root id.
- The volume unplugged: `app_run` is refused with
  `APP_DATA_UNAVAILABLE`, and nothing is created on the root — no
  directory, no marker, no parent folders. The volume back: the app
  runs again, no reinstall, no repair.
- The volume mounted but wiped: an initialized app is refused with
  `APP_DATA_MISSING` — its data is gone, which is reported, not
  silently rebuilt into an empty folder. Writing the loss off is
  explicit: `agentproto app data reinit <appId>` re-marks the dir from
  scratch and replays the provisioning.
- Uninstalled and reinstalled: uninstall removes the code dir and the
  record, never the data dir; the reinstall recomputes the same
  `<root>/<encoded id>`, finds the old data and its marker, and
  adopts it — same app, same root. A dir whose marker names another
  app or root is refused with `APP_DATA_CONFLICT`, nothing
  overwritten.
- `agentproto app data relocate @acme/trip-planner --to
  /mnt/durable2` copies (never moves), compares both manifests,
  re-checks the source, switches the record atomically keeping
  `previousDataDir`, then renames the source
  `<source>.migrated-<date>` and leaves it intact — reported until
  purged when it still sits under the code dir, and deleted only by
  `agentproto app data purge <path>`, with explicit confirmation.
  `--rollback` returns
  to the previous dir unless the new one has received a write since the
  switch; then it takes `--rollback --discard-new`.

And the dictionary the app ships in its code dir (`data.dictionary`,
default `.agentproto/DATA.md`):

```yaml
---
entries:
  - { path: dossiers/, durability: durable }
  - { path: cache/,     durability: cache }
  - { path: keys/,      durability: secret }
---

Free prose below: who writes which entry, the shape of the values,
whatever the app's authors need to know. Uncontrolled.
```

## 5b. Declaring app events

An app whose imported MCP server announces that a long-running task needs
attention, and that a run ended. See [App
events](../../../aip-53.mdx#app-events-events).

```md
---
schema: app/v1
id: '@acme/batch-runner'
name: Batch runner
version: 0.1.0
agents: []
ui:
  path: .agentproto/ui/index.html
events:
  - name: needs-attention
    description: A long-running task is blocked and wants a person or another agent to take over.
    urgency: interrupt
    payloadSchema:
      type: object
      required: [run, why]
      properties:
        run: { type: string }
        why: { type: string }
  - name: run-ended
    description: A run finished.
---

Batch runner.
```

What a conforming host does:

- Registers `app:@acme/batch-runner/needs-attention` and
  `app:@acme/batch-runner/run-ended` when it installs the app.
- Routes a `notifications/events/event` from the app's imported server only
  when its `name` is `needs-attention` or `run-ended`, its `data` satisfies
  that event's `payloadSchema`, and its `eventId` is new.
- Drops an event named `other`, an event whose `data` lacks `why`, and a
  replayed `eventId`.

Each of these edits makes the loader refuse the manifest: an empty `events`
array, a `name` of `Needs-Attention`, two entries named `run-ended`, and a key
other than `name`, `description`, `payloadSchema` and `urgency`.

## 6. Setup steps: an example app (Muse)

An app that needs a model login, a Telegram bot paired to the user, and a
choice of cloud computer. Order matters: the choice comes first so later
steps can branch on it with `when`; the two Telegram steps are `optional`
so the app is `ready` without them.

```md
---
schema: app/v1
id: '@muse/app'
name: Muse
version: 0.4.0
agents: []
ui:
  path: .agentproto/ui/index.html
  title: Muse
  tools: []
setup:
  - id: auth-profile
    kind: auth-profile
    title: A model subscription
    description: Muse bills its own work against one login profile.
    min: 1
  - id: telegram-bot-token
    kind: prompt
    type: secret
    optional: true
    prompt: Telegram bot token (create one with @BotFather)
    persist: { secret_slug: muse/telegram-bot-token }
  - id: telegram-pairing
    kind: pairing
    channel: telegram
    display: qr
    optional: true
    when: { step: telegram-bot-token, done: true }
    description: Scan the QR in Telegram, then press Start.
  - id: cloud-computer
    kind: choice
    prompt: Cloud computer
    options:
      - { value: none, label: None, description: Everything runs on this machine. }
      - { value: e2b, label: E2B, description: Use your own E2B account. }
      - { value: muse-cloud, label: MuseCloud, description: Managed cloud computer. }
    default: muse-cloud
    persist: { answer: cloud.provider }
  - id: e2b-api-key
    kind: prompt
    type: secret
    prompt: E2B API key
    when: { step: cloud-computer, equals: e2b }
    persist: { secret_slug: muse/e2b-api-key }
  - id: muse-cloud-login
    kind: oauth
    secret_slug: muse/cloud-token
    when: { step: cloud-computer, equals: muse-cloud }
  - id: bot-ready
    kind: check
    severity: warn
    when: { step: telegram-pairing, done: true }
    check:
      tool: { id: telegram_bot_token_status, expect: { configured: true } }
---

Muse's configuration surface.
```

What a conforming host does:

- `agentproto app install @muse/app` records the install, then
  reports `setupState: "required"` with `auth-profile` and `cloud-computer`
  pending (the two Telegram steps are `optional`; `e2b-api-key` /
  `muse-cloud-login` are not applicable until `cloud-computer` is
  answered). `app_run` is refused with `setup_required` until those two
  are complete.
- Interactively, the host walks the steps in order. With `--yes`, it
  answers `cloud-computer` with its `default` (`muse-cloud`), cannot
  answer the `auth-profile` or `oauth` steps without a human, and stops
  with `setup_required` and the pending list. It never hangs.
- No `cmd` step is present, so no `--allow-setup-cmd` consent is needed.
- Choosing `e2b` instead makes `muse-cloud-login` `not-applicable`
  and `e2b-api-key` pending. The answer is recorded as
  `answers.cloud.provider = "e2b"`; the key lands in the secret slot and
  never in the ledger.
- `agentproto app setup @muse/app --only cloud-computer --force`
  changes the choice later; steps depending on it are re-evaluated.
- Releasing 0.5.0 with one new step re-asks only that step (its
  fingerprint is new); every step the user already completed stays done.

## 7. Exposing tools and a widget to MCP clients

A browser-control app that publishes two read tools it bundles, one tool of
an imported MCP server that comes with a widget, and the one `ui://` view a
host may relay. See [Exposed tools and
resources](../../../aip-53.mdx#exposed-tools-and-resources).

```md
---
schema: app/v1
id: '@acme/webpilot'
name: Webpilot
version: 0.3.0
agents: []
ui:
  path: .agentproto/ui/index.html
  tools: [webpilot.status]
exposes:
  prefix: webpilot
  tools:
    - id: webpilot.status
      access: read
      description: Health of Webpilot and the browser instances it is driving.
    - id: webpilot.overview
      access: read
      description: Every browser instance with its open tabs and the account each one is signed in to.
    - id: imported:browser/browser_screenshot
      access: read
      mcpName: screenshot
      description: Capture the current page of a browser instance and show it in a widget.
      timeoutMs: 120000            # per-call timeout without progress; wins over the import's callTimeoutMs
      inputSchema:
        type: object
        properties:
          instance: { type: string }
          fullPage: { type: boolean }
  resources:
    - ui://browser/screenshot
---

Webpilot's published surface.
```

The app bundles `.agentproto/tools/webpilot.status/TOOL.md` and
`.agentproto/tools/webpilot.overview/TOOL.md`, and has an MCP server imported
under the alias `browser`.

What a conforming host does:

- Waits up to 120 seconds without a sign of life for a `webpilot_screenshot`
  call (its entry's `timeoutMs`), restarted by progress notifications; the
  other tools use the import's `callTimeoutMs` or the host default.
- Registers three tools on its MCP gateway: `webpilot_status`,
  `webpilot_overview` and `webpilot_screenshot`. The leading `webpilot.` of the
  two bundled ids is the prefix, so it is dropped before `webpilot_` is added;
  the imported id has no safe spelling and takes its name from `mcpName`.
- Shows all three to every caller, because all three are `access: read`
  (unless the operator turned exposure `off`). An entry with `access: write`
  would stay hidden until a caller opted in by its exact name.
- Answers a `webpilot_screenshot` call with the imported server's result as it
  came, image block and `_meta` included. A call that passes `path` has that
  key dropped first: `inputSchema` declares `instance` and `fullPage` only,
  so the import never receives a file path to write to.
- Lists `webpilot_screenshot` with the `_meta.ui` link the imported tool
  carries (`resourceUri` untouched), so a client that renders MCP Apps
  widgets can show the capture.
- Serves `resources/read` for `ui://browser/screenshot` by relaying it to the
  `browser` import. A read of any other `ui://` URI is refused as unknown,
  even when the import would answer it, and `resources/list` returns only
  `ui://browser/screenshot`.

Each of these edits makes the loader refuse the manifest:

- dropping `prefix` while `tools` is non-empty;
- dropping `mcpName` from the imported entry;
- setting `timeoutMs` on a bundled id, or outside 1000 to 3600000;
- renaming a tool `id` to `approval.decide`;
- declaring `webpilot.overview` as `read` when its `TOOL.md` carries a
  `mutator` tag;
- keeping `resources` but removing the `imported:` entry from `tools`;
- adding `ui://browser/screenshot` a second time to `resources`.

## 7b. Shipping a routine with the app

An app that brings a nightly routine for one of its own workflows. See [App
routines](../../../aip-53.mdx#app-routines-routines).

```md
---
schema: app/v1
id: '@acme/batch-runner'
name: Batch runner
version: 0.1.0
agents: []
ui:
  path: .agentproto/ui/index.html
routines:
  - id: nightly
    path: .agentproto/routines/nightly/ROUTINE.md
---

Batch runner.
```

`.agentproto/routines/nightly/ROUTINE.md` has `id: nightly`, a cron schedule
and `target: { workflow: { ref: nightly-report } }`, where `nightly-report` is
the id of a workflow the app bundles.

What a conforming host does:

- At install, registers `@acme/batch-runner/nightly` disabled, whatever the
  file's `enabled` says, and reports it.
- Resolves the bare `ref` `nightly-report` to the app's own workflow. A `ref`
  to an id the app does not bundle fails that registration with
  `routine_ref_unresolvable`.
- Leaves the workspace's `.routines/` untouched when it refreshes or removes
  the app's routines, and the reverse.
- Removes the routine when the app is uninstalled.

Each of these edits makes the loader refuse the manifest: an empty `routines`
array, a `path` of `../ROUTINE.md` or one that does not end in `ROUTINE.md`,
two entries with id `nightly`, and a key other than `id` and `path`.

## 7c. Hiding an app, and a screen calling another app

A reporting app whose screen reads one tool and writes through another tool of
a ledger app. It is kept out of the launcher. See [Hiding an app from the
launcher](../../../aip-53.mdx#hiding-an-app-from-the-launcher) and [A screen
calling another app](../../../aip-53.mdx#a-screen-calling-another-app).

```md
---
schema: app/v1
id: '@acme/monthly-report'
name: Monthly report
version: 0.1.0
agents: []
ui:
  path: .agentproto/ui/index.html
  hidden: true
  crossApp:
    - app: '@acme/ledger-box'
      tools: [ledger.list_entries, ledger.add_entry]
---
```

The ledger app exposes both tools and has opened the writing one to its own
page:

```yaml
id: '@acme/ledger-box'
exposes:
  prefix: ledger
  tools:
    - { id: ledger.list_entries, access: read }
    - { id: ledger.add_entry, access: write }
ui:
  path: .agentproto/ui/index.html
  tools: [ledger.add_entry]
```

A host accepts both calls. It refuses `ledger.add_entry` if the ledger app
removes it from its `ui.tools`, and refuses any call from a screen opened
through a link token. The report app's agent gains no tool from the
declaration.

## 7c-bis. Opening from a chat as the owner

A notes app whose owner may pin a note from a messaging client, with search
kept closed. Without `ui.remote` the owner would reach the reads of
`ui.tools` only. See [Owner opening from a messaging
client](../../../aip-53.mdx#owner-opening-from-a-messaging-client).

```yaml
ui:
  path: .agentproto/ui/index.html
  tools: [notes.list, notes.search, notes.pin]
  remote:
    open: [notes.pin]
    close: [notes.search]
    page: reports/today
requires:
  agentproto: '2.5.0'
```

The install plan shows `notes.pin` to the owner. A host older than this
text rejects the block and, with `requires.agentproto`, names the release.

## 7d. An app that needs a recent host

An app that uses something agentproto 2.4.0 added. See [Minimum
release](../../../aip-53.mdx#minimum-release-requiresagentproto).

```md
---
schema: app/v1
id: '@acme/photo-sorter'
name: Photo sorter
version: 0.2.0
agents: []
requires:
  agentproto: '2.4.0'
ui:
  path: .agentproto/ui/index.html
---
```

Agentproto 2.4.0, 2.4.3 and 3.0.0 install it. Agentproto 2.3.9 refuses and
says that 2.4.0 or later is needed; a version of the app already installed
there stays as it was. The loader refuses the values `'2.4'`, `'^2.4.0'` and
`'2.4.0-rc.1'`.

## 8. A consumer that requires Webpilot's tools

A job-hunting app whose agents drive the user's browser through Webpilot. It
does not bundle browser tools of its own: it requires `@acme/browser-host` and
names the four Webpilot tools its agents need. See
[Requirements](../../../aip-53.mdx#requirements-requires).

The provider exposes, among others (excerpt of its APP.md):

```yaml
id: '@acme/browser-host'
version: 0.3.2
exposes:
  prefix: webpilot
  tools:
    - id: webpilot.navigate                   # bundled TOOL.md
      access: write
      description: Open a URL in a browser instance the user owns.
    - id: webpilot.click
      access: write
      description: Click an element of the current page.
    - id: webpilot.fill
      access: write
      description: Type a value into a form field of the current page.
    - id: imported:browser/browser_screenshot
      access: read
      mcpName: screenshot
      description: Capture the current page of a browser instance.
```

Their MCP names are `webpilot_navigate`, `webpilot_click`, `webpilot_fill` and
`webpilot_screenshot`. The consumer:

```md
---
schema: app/v1
id: '@acme/job-kit'
name: Job kit
version: 1.0.0
agents:
  - id: '@acme/job-scout'
    path: .agentproto/agents/job-scout/AGENT.md
requires:
  browser: true
  apps:
    - id: '@acme/browser-host'
      version: '^0.3'
      tools: [webpilot_navigate, webpilot_click, webpilot_fill, webpilot_screenshot]
---

Finds job offers on the sites the user is signed in to and applies with
the user's approval.
```

`job-scout`'s AGENT.md does not list any Webpilot tool. What a conforming
host does:

- **Webpilot installed at 0.3.2.** The install succeeds. Every session the
  host starts from `job-scout` sees and can call `webpilot_navigate`,
  `webpilot_click` and `webpilot_fill` (`write`, granted as if the AGENT.md had
  opted in to them by name) and `webpilot_screenshot` (`read`, visible
  anyway). An agent of another app, the job kit's own UI, and an external
  MCP client still do not see the three `write` tools unless they opt in
  themselves. If the operator set exposure to `off`, nothing is granted.
- **Webpilot not installed.** The install succeeds. The install result and
  the app listing carry
  `unmetRequires: [{ id: '@acme/browser-host', reason: 'not-installed' }]`,
  and `job-scout` sessions get none of the four tools. Installing Webpilot
  afterwards grants them to sessions started from then on.
- **Webpilot installed at 0.4.0.** `^0.3` is not satisfied. The install
  succeeds, nothing is granted, and the entry is reported as
  `{ id: '@acme/browser-host', reason: 'version-mismatch', installed: '0.4.0' }`.
- **Webpilot uninstalled later.** The four tools disappear from `job-scout`
  sessions and the entry is reported as `not-installed` again. The job kit
  keeps loading.

Each of these edits makes the install fail while Webpilot is installed:

- adding `webpilot_type` to `tools`: Webpilot exposes no tool with that MCP
  name (`requires.apps[0].tools[4]: "webpilot_type" is not exposed by
  "@acme/browser-host"`);
- writing a tool id instead of its MCP name, such as `webpilot.navigate` or
  `imported:browser/browser_screenshot`: the loader refuses it as not an
  MCP name, whether or not Webpilot is installed.

Writing `requires: ['@acme/browser-host']` instead declares the dependency
only: the install reports a missing Webpilot the same way, and grants
nothing even when Webpilot is installed.

## 9. A host that opens a slot

An app that edits video, with one place for another app's video types to
plug into. The slot names what a filler must be able to answer, and no
app: which module fills it is the module's declaration and the host's
check. See [Module slots and
modules](../../../aip-53.mdx#module-slots-and-modules-moduleslots-moduleof).

```md
---
schema: app/v1
id: '@acme/studio'
name: Studio
version: 1.4.0
agents:
  - id: '@acme/studio-director'
    path: .agentproto/agents/studio-director/AGENT.md
moduleSlots:
  - id: video-type
    version: 1.0.0
    schema: .agentproto/slots/video-type.schema.json
    roles:
      projects: { kind: tool, access: read, required: true }
      project:  { kind: tool, access: read, required: true }
      produce:  { kind: workflow, required: true }
      revise:   { kind: workflow }
ui:
  path: .agentproto/ui/index.html
  title: Studio
  tools: [app_modules, app_data_read, app_data_write]
---
```

- The slot's `version` is the slot's own contract version, not the app's
  `version`: a module compares a range against `1.0.0`, so the host can
  ship 1.5.0 of itself without breaking a module that asks for `^1`.
- `schema` is the host's condition on the filler: a `.json` JSON Schema in
  the host's bundle, resolved at install. A host MUST NOT bind a
  descriptor it cannot validate against it.
- The three roles marked `required: true` are what a module must answer
  for the binding to hold. `revise` is optional: a module that has nothing
  to revise leaves it out and still binds.
- `access: read` is a ceiling, not a label. A module may fill `projects`
  and `project` with a `read` tool only; a `write` tool is refused with
  `role-access-wider`. No role anywhere may carry `access: approve`.
- With nothing installed, the app runs, serves its page and reports the
  slot as empty. `app_modules({ appId: '@acme/studio' })` answers
  `{ appId: '@acme/studio', slots: [{ id: 'video-type', version: '1.0.0', modules: [] }] }`.

## 10. A module that fills it

A second app, from another author, that fills the slot of example 9. It
declares the dependency the slot sharpens, its own callable surface, and
the entries it offers for each role:

```md
---
schema: app/v1
id: '@acme/promo-video'
name: Promo video types
version: 1.0.3
agents:
  - id: '@acme/promo-writer'
    path: .agentproto/agents/promo-writer/AGENT.md
workflows:
  - id: produce
    path: .agentproto/workflows/produce/WORKFLOW.md
requires:
  apps:
    - id: '@acme/studio'
      version: '^1'
exposes:
  prefix: promo
  workflows: [produce]
  tools:
    - id: promo.projects
      access: read
      description: List the projects the host slot exposes to this app.
    - id: promo.project
      access: read
      description: Read one project record of the host slot.
moduleOf:
  - app: '@acme/studio'
    slot: video-type
    version: '^1'
    descriptor: .agentproto/video-type.yaml
    roles:
      projects: promo.projects
      project:  promo.project
      produce:  produce
ui:
  path: .agentproto/ui/index.html
  hidden: true
  tools: [app_data_read, app_data_write]
---
```

`promo-writer`'s AGENT.md carries `workflows: [{ ref: produce }]`, so the
attachment invariant holds in both directions. What a conforming host does:

- **Studio installed at 1.4.0, promo video at 1.0.3.** The slot's version
  is `1.0.0`, `^1` is satisfied, the descriptor validates against
  `video-type.schema.json`, the three required roles are filled and every
  filled role is declared. The binding holds:
  `app_modules({ appId: '@acme/studio' })` reports

  ```json
  {
    "appId": "@acme/studio",
    "slots": [
      {
        "id": "video-type",
        "version": "1.0.0",
        "modules": [
          {
            "appId": "@acme/promo-video",
            "bound": true,
            "descriptor": { "id": "promo", "name": "Promo" }
          }
        ]
      }
    ]
  }
  ```

  The `descriptor` there is the file Studio validated, reported as parsed:
  two of its fields are shown, the rest is whatever
  `video-type.schema.json` declares — the place's shape, not this AIP's.

  Studio's own agents reach `promo.projects`, `promo.project` and the
  `produce` workflow through `app_module_call`, one role at a time, and
  Studio's page reaches them through `callModuleRole`. Both are checked
  again on every call.
- **`revise` left unfilled.** Allowed, because the slot does not mark it
  `required: true`. Filling it with an entry that is not in the module's
  own `exposes` is refused at load instead.
- **The descriptor missing from the bundle.** The loader refuses the
  manifest (`descriptor-missing`). The descriptor present but not
  validating against `video-type.schema.json`: Studio binds nothing, and
  the entry of `slots[0].modules` for `@acme/promo-video` reads
  `{ "appId": "@acme/promo-video", "bound": false, "reason":
  "descriptor-invalid", "detail": "…" }` — that entry, inside the same
  `app_modules` response shown above, not a second response shape.
- **`moduleOf` naming `@acme/reel-host`, which `requires.apps` does not
  declare.** The loader refuses it: `moduleOf` sharpens a dependency, it
  never replaces one.
- **A second binding to the same `(app, slot)` pair.** The loader refuses
  it. One module MAY fill the same slot in two different hosts.
- **`produce` filled with `promo.projects`.** Studio refuses the binding
  with `role-kind-mismatch`: a `workflow` role needs an
  `exposes.workflows` entry, not a tool.
- **A second module filling the same slot.** Allowed: no rule ties a slot
  to one filler, and `app_modules` lists both, each with its own `bound`.
  A call names the module it means, so neither is ambiguous.
- **Studio uninstalled.** Nothing on the module's side breaks: it keeps
  loading and its own data stays where it was. Its own page keeps working
  from its own `ui.tools`.
