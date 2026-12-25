# EXAMPLES.md — governance reference patterns

Reference governance files exemplifying common AIP-7 patterns. Each example is a
self-contained artifact a host could load as-is. Authors should copy the closest
pattern and edit fields rather than draft from scratch.

## Patterns covered

1. [Simple single-signer approval](#1-simple-single-signer-approval)
2. [Multi-signer quorum approval](#2-multi-signer-quorum-approval)
3. [Audit chain for a deploy](#3-audit-chain-for-a-deploy)
4. [Policy gating workspace mutations](#4-policy-gating-workspace-mutations)
5. [Policy with budget cap](#5-policy-with-budget-cap)
6. [Autonomy-level escalation](#6-autonomy-level-escalation)
7. [Third-party verifier pattern](#7-third-party-verifier-pattern)
8. [Workspace root — strict org-wide GOVERNANCE.md](#8-workspace-root--strict-org-wide-governancemd)
9. [Per-operator view — junior engineer lens](#9-per-operator-view--junior-engineer-lens)
10. [Per-company composition — Acme tenancy](#10-per-company-composition--acme-tenancy)
11. [Multi-level chain — org → team → operator](#11-multi-level-chain--org--team--operator)
12. [Approval request: pinned payload, human channel, consume](#12-approval-request-pinned-payload-human-channel-consume)
13. [Unified approvals: one tool, seven cases](#13-unified-approvals-one-tool-seven-cases)
14. [Several subjects and a joint approval](#14-several-subjects-and-a-joint-approval)
15. [Notify: let it run, show it to me](#15-notify-let-it-run-show-it-to-me)
16. [A rule that depends on a fact](#16-a-rule-that-depends-on-a-fact)
17. [The inbox: a waiting session and a notice](#17-the-inbox-a-waiting-session-and-a-notice)

---

## 1. Simple single-signer approval

The cleanest pattern. A founder approves a contract draft. One file, one
decision, one signer, signed with Ed25519.

Path:
`artifacts/contract-2026-acme-renewal/signatures/alice-2026-04-28T10-12-00Z.signature.json`

```json
{
  "$schema": "governance/v1",
  "doctype": "signature",
  "artifact": "contract-2026-acme-renewal",
  "decision": "approve",
  "reason": "Reviewed terms, scope, and downstream obligations.",
  "signer": {
    "id": "alice@example.com",
    "role": "founder",
    "displayName": "Alice Martin"
  },
  "signedAt": "2026-04-28T10:12:00.000Z",
  "policy": { "ref": "contract-send" },
  "signature": {
    "alg": "Ed25519",
    "value": "Mxh4q-...redacted-base64url...8gA",
    "publicKeyRef": "did:key:z6MkiPxTQEYhMDVMXr3p4n6CXoXmRgF1bD6Wj6"
  },
  "metadata": {}
}
```

The host's adapter computes the signing payload as the JCS canonicalisation of
`{ artifact, decision, signer, signedAt, policy }` (without `signature.value`).
The Ed25519 signature is over that exact byte sequence. A third-party verifier
reproduces the canonicalisation and checks the signature against the public key
resolved from `publicKeyRef`.

---

## 2. Multi-signer quorum approval

A production deploy requires both a CFO sign-off (financial scope) and a
security lead sign-off (capability scope). The policy declares `quorum: 2`. Two
signature files attach to the same audit entry.

`signatures/cfo-2026-04-28T11-02-15Z.signature.json`:

```json
{
  "$schema": "governance/v1",
  "doctype": "signature",
  "artifact": "deploy-prod-2026-04-28-002",
  "decision": "approve",
  "reason": "Cost projection within Q2 budget envelope.",
  "signer": {
    "id": "morgan@example.com",
    "role": "cfo",
    "displayName": "Morgan Lee"
  },
  "signedAt": "2026-04-28T11:02:15.000Z",
  "policy": { "ref": "production-deploy" },
  "signature": {
    "alg": "Ed25519",
    "value": "Lp9r3T-...redacted...A2fQ",
    "publicKeyRef": "did:key:z6MkqM3a5b7c..."
  }
}
```

`signatures/security-2026-04-28T11-04-02Z.signature.json`:

```json
{
  "$schema": "governance/v1",
  "doctype": "signature",
  "artifact": "deploy-prod-2026-04-28-002",
  "decision": "approve",
  "reason": "No new external endpoints; capability set unchanged.",
  "signer": {
    "id": "alex@example.com",
    "role": "security",
    "displayName": "Alex Patel"
  },
  "signedAt": "2026-04-28T11:04:02.000Z",
  "policy": { "ref": "production-deploy" },
  "signature": {
    "alg": "Ed25519",
    "value": "Qn2v8z-...redacted...K4hP",
    "publicKeyRef": "did:key:z6MkpZ8f1g2h..."
  }
}
```

The policy `production-deploy` (see §4) specifies
`signers: [{ role: cfo }, { role: security }]` and `quorum: 2`. The host
releases the deploy only when both signatures are collected. The releasing audit
entry's `signatures[]` field references both files.

---

## 3. Audit chain for a deploy

A complete chain for one deploy: schedule → policy resolution → approvals →
execution → completion. Each entry chains to the previous via `prevHash`. The
chain is stored at `workspace/audit/audit-log.jsonl` (one entry per line; shown
formatted here for readability — real lines are unindented).

```jsonl
{"$schema":"governance/v1","doctype":"audit-event","seq":40,"ts":"2026-04-28T11:00:00.000Z","actor":{"id":"agent:nova","role":"operator"},"action":"deploy.scheduled","subject":{"kind":"deploy","ref":"deploy-prod-2026-04-28-002"},"input":{"environment":"production","commit":"a1b2c3d"},"prevHash":"e5f6...prior-hash...0a","hash":"7c1d...computed...3b","hashAlg":"sha256"}
{"$schema":"governance/v1","doctype":"audit-event","seq":41,"ts":"2026-04-28T11:01:30.000Z","actor":{"id":"host:governance","role":"system"},"action":"policy.resolved","subject":{"kind":"deploy","ref":"deploy-prod-2026-04-28-002"},"policy":{"ref":"production-deploy","decision":"require-approval"},"prevHash":"7c1d...3b","hash":"9a4e...computed...d2","hashAlg":"sha256"}
{"$schema":"governance/v1","doctype":"audit-event","seq":42,"ts":"2026-04-28T11:02:15.000Z","actor":{"id":"morgan@example.com","role":"cfo"},"action":"signature.recorded","subject":{"kind":"signature","path":"./signatures/cfo-2026-04-28T11-02-15Z.signature.json"},"policy":{"ref":"production-deploy","decision":"approve"},"signatures":["./signatures/cfo-2026-04-28T11-02-15Z.signature.json"],"prevHash":"9a4e...d2","hash":"b8c1...computed...e7","hashAlg":"sha256"}
{"$schema":"governance/v1","doctype":"audit-event","seq":43,"ts":"2026-04-28T11:04:02.000Z","actor":{"id":"alex@example.com","role":"security"},"action":"signature.recorded","subject":{"kind":"signature","path":"./signatures/security-2026-04-28T11-04-02Z.signature.json"},"policy":{"ref":"production-deploy","decision":"approve"},"signatures":["./signatures/security-2026-04-28T11-04-02Z.signature.json"],"prevHash":"b8c1...e7","hash":"4d2a...computed...f9","hashAlg":"sha256"}
{"$schema":"governance/v1","doctype":"audit-event","seq":44,"ts":"2026-04-28T11:04:03.000Z","actor":{"id":"host:governance","role":"system"},"action":"approval.released","subject":{"kind":"deploy","ref":"deploy-prod-2026-04-28-002"},"policy":{"ref":"production-deploy","decision":"approve"},"signatures":["./signatures/cfo-2026-04-28T11-02-15Z.signature.json","./signatures/security-2026-04-28T11-04-02Z.signature.json"],"prevHash":"4d2a...f9","hash":"6e8b...computed...a1","hashAlg":"sha256"}
{"$schema":"governance/v1","doctype":"audit-event","seq":45,"ts":"2026-04-28T11:05:00.000Z","actor":{"id":"agent:nova","role":"operator"},"action":"deploy.started","subject":{"kind":"deploy","ref":"deploy-prod-2026-04-28-002"},"input":{"environment":"production","commit":"a1b2c3d"},"prevHash":"6e8b...a1","hash":"3f7c...computed...b4","hashAlg":"sha256"}
{"$schema":"governance/v1","doctype":"audit-event","seq":46,"ts":"2026-04-28T11:08:42.000Z","actor":{"id":"agent:nova","role":"operator"},"action":"deploy.completed","subject":{"kind":"deploy","ref":"deploy-prod-2026-04-28-002"},"output":{"status":"green","durationMs":222000},"prevHash":"3f7c...b4","hash":"a5d9...computed...c8","hashAlg":"sha256"}
```

A verifier reading this chain:

1. Walks head-to-tail, recomputes every `hash`, checks each `prevHash` matches
   the previous entry's `hash`.
2. Resolves every `policy.ref` to a discovered POLICY.md.
3. For every entry naming `signatures[]`, verifies each signature file's Ed25519
   signature against the public key in the workspace keyring.
4. Reports green if all checks pass.

No host-runtime dependency; the chain stands alone.

---

## 4. Policy gating workspace mutations

A policy that gates writes anywhere under `/finance/**` to require CFO approval,
regardless of which agent or tool initiated the write.

Path: `policies/finance-write/POLICY.md`

```md
---
schema: governance/v1
doctype: policy
slug: finance-write
version: 1.0.0
match:
  action: workspace.write
  subject: workspace:/finance/**
  risk_level_min: 1
decision: require-approval
signers:
  - role: cfo
quorum: 1
autonomy: 2
metadata:
  owner: morgan@example.com
---

## Rationale

Writes under `/finance/` represent committed financial state — budgets, spend
plans, contractual obligations. The CFO must approve every mutation regardless
of which agent or tool triggered it.

## Audit linkage

Every match emits an `audit-event` with `policy.ref: finance-write` and
`policy.decision: approve` once a CFO signature is collected. The releasing
entry's `signatures[]` field cites the signature file.

## Examples

- `agent:nova` runs `append-to-notes` with `filename: /finance/q2-budget.md` →
  policy fires → CFO is paged → approval signature → write proceeds.
- `agent:atrium-ops` runs `workspace-edit-file` on `/finance/forecast.md` →
  policy fires regardless of the calling tool's own approval class.
```

The matcher uses a path glob; `workspace:/finance/**` matches any descendant.
The `risk_level_min: 1` excludes pure read previews (level 0). `autonomy: 2`
means at autonomy level 3+ the policy escalates to the next-up principal
regardless of the base `require-approval`.

---

## 5. Policy with budget cap

A policy that allows the agent to spend up to $500 / day on external ad
placements, but switches to require-approval once the cap is reached.

Path: `policies/ad-spend-daily/POLICY.md`

```md
---
schema: governance/v1
doctype: policy
slug: ad-spend-daily
version: 1.0.0
match:
  action: tool.call
  subject: meta-ads-create-campaign
  risk_level_min: 2
decision: allow
signers:
  - role: marketing-lead
quorum: 1
autonomy: 3
budget:
  max_per_day: 20
  max_amount_cents: 50000
  currency: USD
metadata:
  owner: marketing@example.com
---

## Rationale

The marketing agent runs continuous ad-spend optimisation. We want fast
iteration during business hours but never blow past the daily budget without a
human in the loop.

## Behaviour

- Per matching call, the host attributes the placement amount to the policy's
  daily budget window.
- Once `max_amount_cents` (50000 cents = $500) is consumed in the current day,
  the policy's effective decision flips to `require-approval` and `signers[]`
  are paged.
- The window resets on UTC midnight.
- `max_per_day: 20` is a secondary cap on call count to defend against runaway
  loops even if individual amounts are small.

## Audit linkage

Each match emits an `audit-event` with `policy.ref: ad-spend-daily`,
`policy.decision: allow` (under cap) or `require-approval` (over cap). The
auditor sums approved amounts per day per policy to verify the cap held.
```

---

## 6. Autonomy-level escalation

A policy that's permissive at autonomy 3 but escalates at higher autonomy.
Demonstrates how a single host-level autonomy knob re-routes governance without
per-policy edits.

Path: `policies/note-sync/POLICY.md`

```md
---
schema: governance/v1
doctype: policy
slug: note-sync
version: 1.0.0
match:
  action: tool.call
  subject: append-to-notes
  risk_level_min: 1
decision: allow
autonomy: 3
metadata:
  owner: ops@example.com
---

## Rationale

`append-to-notes` is a low-risk workspace mutation. At normal autonomy levels
(≤3) we let the agent commit freely. At fully autonomous mode (4) we require
human review post-hoc to keep a sample of mutations in the loop.

## Behaviour

- At runtime autonomy 0–3 → policy returns `allow`.
- At runtime autonomy 4 → policy escalates per the
  [adapter pipeline](./ADAPTER.md#policy-evaluation-pipeline). The host pages
  the next-higher principal (the workspace owner) for a post-hoc review
  signature. The mutation MAY proceed before the signature; the audit chain
  records the deferred-approval state.

## Edge case

If the host's autonomy level changes mid-flight (operator dials it down),
in-flight calls keep the autonomy in effect at start. New calls evaluate against
the new level.
```

This pattern lets a workspace's owner dial autonomy with a single configuration
change and trust every policy to respond. No per-policy edits.

---

## 7. Third-party verifier pattern

How an external auditor — running no host code — verifies a workspace's
governance state. The workspace ships these files:

```
workspace/
  audit/
    audit-log.jsonl              # the chain
  signatures/                    # collected approvals
    *.signature.json
  policies/
    <slug>/POLICY.md
  .well-known/
    governance-keys.json         # public keys
    governance-revoked.json      # revoked keys
    head-pointer.json            # pinned chain head (optional)
```

`.well-known/governance-keys.json`:

```json
{
  "$schema": "governance/v1",
  "doctype": "keyring",
  "keys": [
    {
      "id": "did:key:z6MkiPxTQEYhMDVMXr3p4n6CXoXmRgF1bD6Wj6",
      "alg": "Ed25519",
      "publicKey": "MCowBQYDK2VwAyEA-redacted-base64-",
      "subject": { "id": "alice@example.com", "role": "founder" },
      "validFrom": "2026-01-01T00:00:00.000Z",
      "expiresAt": "2027-01-01T00:00:00.000Z"
    },
    {
      "id": "did:key:z6MkqM3a5b7c...",
      "alg": "Ed25519",
      "publicKey": "MCowBQYDK2VwAyEA-redacted-base64-",
      "subject": { "id": "morgan@example.com", "role": "cfo" },
      "validFrom": "2026-01-01T00:00:00.000Z",
      "expiresAt": "2027-01-01T00:00:00.000Z"
    }
  ]
}
```

`.well-known/head-pointer.json` (optional, periodically signed):

```json
{
  "$schema": "governance/v1",
  "doctype": "head-pointer",
  "chain": "audit/audit-log.jsonl",
  "headSeq": 46,
  "headHash": "a5d9...c8",
  "pinnedAt": "2026-04-28T11:09:00.000Z",
  "signer": { "id": "host:governance", "role": "system" },
  "signature": {
    "alg": "Ed25519",
    "value": "Vp7m...base64...3xR",
    "publicKeyRef": "did:key:z6Mk-host-key..."
  }
}
```

The verifier's algorithm:

```text
1. Load .well-known/governance-keys.json. Build a key id → public key map.
   Reject any key whose validFrom > now or expiresAt < now.
2. Load .well-known/governance-revoked.json. Mark revoked keys as invalid.
3. Walk audit-log.jsonl head-to-tail:
   a. For each line, validate against GOVERNANCE.schema.json (auditEvent branch).
   b. Recompute SHA-256(JCS(entry without `hash`)) → expected hash.
      Reject if it differs from `entry.hash`.
   c. If first line, expect `prevHash == "GENESIS"`. Else expect
      `prevHash == previous.hash`.
   d. Expect `seq == previous.seq + 1` (or 0 for first line).
   e. Expect `ts >= previous.ts`.
4. For each entry whose `signatures[]` is non-empty, load each
   referenced signature.json, validate the schema, recompute the
   signing payload (JCS of {artifact, decision, signer, signedAt,
   policy}), verify the Ed25519 signature against the resolved
   public key.
5. For each entry with `policy.ref`, load the named POLICY.md and
   verify (a) the schema, (b) the matcher would have fired on this
   entry's (action, subject), (c) the recorded `decision` is one
   the policy could produce.
6. If `head-pointer.json` exists, verify its signature and check
   `headSeq` / `headHash` match the chain's last entry.
7. Report PASS or list failures with file + field path.
```

A reference verifier in TypeScript:

```ts
import { verifyChain } from "@agentproto/governance-verifier"

const result = await verifyChain("./workspace")

if (!result.ok) {
  for (const failure of result.failures) {
    console.error(failure.code, failure.path, failure.message)
  }
  process.exit(1)
}
console.log("PASS — chain integrity, signatures, and policies verified.")
```

The verifier makes no network calls. The workspace folder is the single input.
This is what makes AIP-7 third-party-verifiable and distinguishes it from
vendor-locked audit trails.

---

## 8. Workspace root — strict org-wide GOVERNANCE.md

The base posture for a whole organization. Locks `audit.appendOnly` and
`signing.required`, declares the policy registry, declares approvers, binds the
company-wide knowledge wiki and work tracking workspaces. Every descendant view
inherits from this — and may only ratchet posture _up_, never down.

Path: `<org-scope>/GOVERNANCE.md`

```yaml
---
schema: governance.workspace/v1
name: acme-org
title: Acme organization governance
description: |
  Org-wide governance posture. Every operator, company tenancy, and
  skill bundle in this monorepo extends this manifest. Locks the audit
  chain to append-only and requires every audit event to carry a
  verifiable signature; descendants may NOT relax either invariant.
version: 1.0.0

autonomy:
  level: 1
  defaultApproval: on-mutate
  approvalEscalation:
    from: operator
    to: founder

signing:
  algo: ed25519
  keyring: ./.well-known/governance-keys.json
  required: true

audit:
  retention: forever
  hashAlgo: sha256
  appendOnly: true
  storage: file://./audit/audit-log.jsonl
  headPointerSign: true

policies:
  - id: write-protected-paths
    ref: ./policies/write-protected/POLICY.md
    appliesTo: workspace.write
    severity: error
  - id: external-network
    ref: ./policies/external-network/POLICY.md
    appliesTo: tool.call
    severity: warn
  - id: production-deploy
    ref: ./policies/production-deploy/POLICY.md
    appliesTo: deploy.scheduled
    severity: error

approvers:
  - id: founder
    role: ws://operators/founder
    canApprove: [workspace.write, deploy.scheduled, mutates, irreversible]
    quorum: "1"
  - id: cfo
    role: morgan@example.com
    canApprove: [workspace.write, deploy.scheduled]
    quorum: "1"
  - id: security
    role: alex@example.com
    canApprove: [tool.call, deploy.scheduled]
    quorum: "1"

executor: ws://operators/governance
escalateTo: ws://operators/founder
work: ws://workspaces/org/WORK.md
knowledge: ws://wikis/org/KNOWLEDGE.md

display:
  defaultDashboard: governance-overview
  showRetentionWarnings: true

metadata:
  acme:
    owner: alice@example.com
    reviewCadence: quarterly
---

# Acme org governance

## Purpose

This manifest is the registry-of-policies for every consumer in the
monorepo: every operator, every company tenancy, every skill. The
posture declared here is the FLOOR — descendants may tighten it
(narrower keyring, lower autonomy, stricter approval class) but MUST
NOT relax `audit.appendOnly` or `signing.required`.

## Threat model

The hard invariants are append-only audit and required signatures.
A view that relaxes either fails to load with `governance_append_only_relaxation`
or `governance_signing_downgrade`. This is enforced at merge time —
no runtime check is required, the host refuses the view at activation.

## When to extend vs replace

If a consumer needs a *stricter* posture (lower autonomy, narrower
keyring, additional policies), extend this manifest. If a consumer
genuinely needs DIFFERENT posture (e.g. a sandboxed scratch workspace
that should not produce signed audit), DO NOT extend — the one-way
switches will refuse the merge. Author a separate workspace root with
its own audit chain.
```

**When to use.** This is the canonical pattern for any organization that runs
more than one operator or one company tenancy under shared governance. The locks
are deliberate — they're what make every descendant view auditable by the same
external verifier.

---

## 9. Per-operator view — junior engineer lens

A view bound to the junior-engineer operator. Drops autonomy to read-only,
narrows the keyring to a junior-only subset, but INHERITS
`audit.appendOnly: true` and `signing.required: true` from the parent. The view
does NOT redeclare those one-way fields — it relies on inheritance.

Path: `operators/junior-eng/GOVERNANCE.md`

```yaml
---
schema: governance.workspace/v1
name: junior-eng-view
title: Junior engineer governance lens
description: |
  Tight-leash governance posture for the junior-engineer operator.
  Read-only autonomy, narrow keyring, the same append-only audit
  chain as the org root (one-way switches inherited and unchangeable).
version: 1.0.0

extends: ../../GOVERNANCE.md
appliesTo:
  - ws://operators/junior-eng

autonomy:
  level: 0                           # read-only — drops from org's level: 1
  defaultApproval: always

signing:
  keyring: ./.well-known/junior-keys.json   # narrower keyring; emits
                                            # governance_keyring_drift if
                                            # the new keyring contains
                                            # keys not in the parent's
  # required is INHERITED as true — NOT redeclared.

# audit.appendOnly is INHERITED as true — NOT redeclared.
# Attempting to set audit.appendOnly: false here would HARD-REFUSE
# with governance_append_only_relaxation.

policies:
  - id: external-network
    ref: ../../policies/external-network/POLICY.md
    appliesTo: tool.call
    severity: error                  # softens 'warn' from parent UP to
                                     # 'error' — ratchet, not relaxation

executor: ws://operators/junior-eng
escalateTo: ws://operators/senior-eng

metadata:
  acme:
    onboardingStage: weeks-1-4
---

# Junior engineer governance lens

## Purpose

Strict-by-default posture during the first 4 weeks of onboarding.
The junior operator can read freely but cannot mutate without explicit
approval from the senior engineer escalation route.

## What's inherited from the org

- `audit.appendOnly: true` — locked by the parent, cannot be relaxed.
- `signing.required: true` — locked, cannot be downgraded.
- `audit.retention: forever`, `audit.hashAlgo: sha256`.
- All policies from the org registry except those redeclared above.
- All approvers from the org (`founder`, `cfo`, `security`).

## What's overridden

- `autonomy.level`: 1 → 0 (ratchet down).
- `autonomy.defaultApproval`: `on-mutate` → `always`.
- `signing.keyring`: org keyring → junior keyring (emits
  `governance_keyring_drift` if the junior keyring contains keys not
  in the org keyring; the host warns and the workspace owner reviews).
- `policies.external-network.severity`: warn → error (ratchet up).
- `escalateTo`: founder → senior-eng (specific escalation path for this
  operator).
```

**When to use.** Onboarding flows, time-bounded restricted access, or any
operator that needs a tighter ceiling than the org default. Demonstrates the
one-way switch by NOT redeclaring `appendOnly` / `required` — inheritance
carries them, refusal would fire if the view tried to override either to
`false`.

---

## 10. Per-company composition — Acme tenancy

A view bound to the Acme company workspace ([AIP-6](/docs/aip-6)). Adds
company-specific approvers, binds Acme's own work-tracking and knowledge
workspaces, and enforces a stricter approval class on deploys. Inherits the
org-wide posture (including the locked invariants) and ratchets up where the
contract demands.

Path: `companies/acme/GOVERNANCE.md`

```yaml
---
schema: governance.workspace/v1
name: acme-tenancy
title: Acme company tenancy governance
description: |
  Per-tenant governance posture for the Acme deployment. Adds Acme's
  contractual approvers, binds Acme's work and knowledge workspaces,
  enforces stricter deploy approval. Inherits the locked org-wide
  audit + signing invariants.
version: 1.2.0

extends: ../../GOVERNANCE.md
appliesTo:
  - ws://companies/acme

autonomy:
  level: 1                           # match parent
  defaultApproval: policy:acme-deploy-class

approvers:
  - id: acme-procurement
    role: procurement@acme.example.com
    canApprove: [deploy.scheduled, workspace.write]
    quorum: "2-of-3"
  - id: acme-cto
    role: cto@acme.example.com
    canApprove: [deploy.scheduled, irreversible]
    quorum: "1"

policies:
  - id: production-deploy
    ref: ./policies/acme-production-deploy/POLICY.md
    appliesTo: deploy.scheduled
    severity: error                  # replaces parent's production-deploy
                                     # by id; the new POLICY.md adds
                                     # Acme-specific quorum
  - id: acme-data-residency
    ref: ./policies/data-residency/POLICY.md
    appliesTo: workspace.write
    severity: error
    params:
      allowedRegions: [eu-west, eu-central]

work: ws://workspaces/acme/WORK.md          # AIP-13 binding — Acme's
                                            # own work tracker
knowledge: ws://wikis/acme/KNOWLEDGE.md     # AIP-10 binding — Acme's
                                            # own wiki
executor: ws://operators/acme-ops
escalateTo: ws://operators/founder

metadata:
  acme:
    contractRef: msa-2026-acme
    soc2: true
---

# Acme tenancy governance

## Purpose

Acme's contract requires (a) named approvers from Acme's own staff for
deploys, (b) data residency in EU regions, (c) a SOC 2 audit trail. All
three are encoded above. The org's append-only and signing-required
invariants carry through unchanged — Acme's contract assumes them.

## Cross-AIP bindings

- `work: ws://workspaces/acme/WORK.md` — every audit event in this
  scope produces a corresponding work-item update in Acme's
  [AIP-13](/docs/aip-13) workspace, so Acme's PMs see the trail in
  their own tooling.
- `knowledge: ws://wikis/acme/KNOWLEDGE.md` — schema and source
  mutations in Acme's [AIP-10](/docs/aip-10) wiki flow through this
  manifest's approval gate. Acme's curator operator cannot rewrite the
  wiki schema without an `acme-procurement` 2-of-3 quorum.

## What's added on top of the org

- Two company-specific approvers (`acme-procurement`, `acme-cto`).
- A `production-deploy` policy that replaces the org's by id (Acme's
  POLICY.md requires both `acme-procurement` quorum AND `security`
  inherited from the org).
- A new `acme-data-residency` policy bound to workspace writes.
- Bindings to Acme's work and knowledge workspaces.
```

**When to use.** Multi-tenant deployments where each tenant's contract dictates
posture. The pattern is "inherit the floor from the driver, ratchet up to meet
the customer's contract, bind the customer's [AIP-13](/docs/aip-13) and
[AIP-10](/docs/aip-10) workspaces so audit + work + knowledge all live in the
customer's tooling".

---

## 11. Multi-level chain — org → team → operator

Three levels deep. Demonstrates merge precedence and the append-only invariant
respected at each level. Each level only declares what it NEEDS to override;
everything else inherits.

### Level 1 — `<org>/GOVERNANCE.md` (root)

Same as [Example 8](#8-workspace-root--strict-org-wide-governancemd):
`audit.appendOnly: true`, `signing.required: true`, `autonomy.level: 1`, the
full policy and approver registry.

### Level 2 — `<org>/teams/finance/GOVERNANCE.md` (team view)

```yaml
---
schema: governance.workspace/v1
name: finance-team
title: Finance team governance lens
description: |
  Team-level lens for the finance org. Ratchets approval class up to
  always-require for any workspace.write under /finance/, adds a CFO
  approver path, narrows query autonomy. Inherits org-wide append-only
  and signing-required.
version: 1.0.0
extends: ../../GOVERNANCE.md
appliesTo:
  - ws://companies/internal-finance

autonomy:
  level: 1 # match org
  defaultApproval: always # ratchet up from on-mutate

policies:
  - id: finance-write
    ref: ../../policies/finance-write/POLICY.md
    appliesTo: workspace.write
    severity: error
    params:
      pathPrefix: /finance/

approvers:
  - id: cfo
    role: morgan@example.com
    canApprove: [workspace.write, deploy.scheduled, mutates]
    quorum:
      "1" # replaces the org's cfo entry by id
      # to widen canApprove

executor: ws://operators/finance-ops
escalateTo: ws://operators/founder

metadata:
  acme:
    teamLead: morgan@example.com
---
# Finance team

Inherits everything from the org root. Adds the `finance-write` policy keyed on
path prefix and widens the `cfo` approver's `canApprove` set to include
`mutates`.
```

### Level 3 — `<org>/operators/junior-finance/GOVERNANCE.md` (operator view)

```yaml
---
schema: governance.workspace/v1
name: junior-finance-view
title: Junior finance analyst lens
description: |
  Tightest lens — junior finance analyst. Drops autonomy to read-only,
  removes the analyst's ability to self-approve, requires CFO escalation
  for every mutation. Inherits append-only + signing-required from the
  org TWO levels up; the merge walks org -> finance-team -> here.
version: 1.0.0

extends: ../../teams/finance/GOVERNANCE.md
appliesTo:
  - ws://operators/junior-finance

autonomy:
  level: 0                           # read-only
  defaultApproval: always            # match team

signing:
  keyring: ./.well-known/junior-finance-keys.json

# audit.appendOnly: still true (inherited from org, two levels up)
# signing.required: still true (inherited from org)
# Attempting either downgrade here HARD-REFUSES.

policies:
  - id: finance-write
    ref: ../../policies/finance-write/POLICY.md
    appliesTo: workspace.write
    severity: error                  # match team
    params:
      pathPrefix: /finance/
      requiresEscalation: true       # adds an instance param

escalateTo: ws://operators/cfo

metadata:
  acme:
    onboardingStage: weeks-1-12
---

# Junior finance analyst

Inherits the chain: org → finance-team → here. The merge consumes
three manifests in order; the `chain` field on the resolved workspace
exposes all three paths.
```

### Resulting effective config

After the host walks the chain (depth 3, no cycles, no missing parents), the
merged effective config the runtime sees:

```yaml
schema: governance.workspace/v1
name: junior-finance-view # leaf wins
version: 1.0.0
autonomy:
  level: 0 # leaf wins (org=1, team=1, leaf=0)
  defaultApproval: always # team wins (org=on-mutate, team=always)
  approvalEscalation: # inherited from org (no override)
    from: operator
    to: founder
signing:
  algo: ed25519 # org default
  keyring: ./.well-known/junior-finance-keys.json # leaf rebind
  required: true # ORG LOCK — cannot be relaxed
audit:
  retention: forever # org
  hashAlgo: sha256 # org
  appendOnly: true # ORG LOCK — cannot be relaxed
  storage: file://./audit/audit-log.jsonl
  headPointerSign: true
policies:
  - id: write-protected-paths # org
    severity: error
  - id: external-network # org
    severity: warn
  - id: production-deploy # org
    severity: error
  - id: finance-write # introduced by team, refined by leaf
    severity: error
    params:
      pathPrefix: /finance/
      requiresEscalation: true # leaf-only param
approvers:
  - id: founder # org
  - id: cfo # team replaced org's by id
  - id: security # org
executor: ws://operators/finance-ops # team override
escalateTo: ws://operators/cfo # leaf override
work: ws://workspaces/org/WORK.md # org
knowledge: ws://wikis/org/KNOWLEDGE.md # org
```

**When to use.** Whenever posture has natural strata — organization-wide floor,
team-wide ratchets, individual-operator overlays. Three is the typical max;
deeper chains usually mean the team needs a refactor.

**Invariant respected.** Neither the team view nor the operator view redeclares
`audit.appendOnly` or `signing.required`. Both inherit from the org root, two
levels up. Any redeclaration to `false` at any level would HARD-REFUSE the merge
— the host walks every ancestor when checking the one-way switches, not just the
immediate parent.

---

## 12. Approval request: pinned payload, human channel, consume

An agent session asks a human to approve a production release. The request pins
the exact payload by hash, a human approves on a declared channel, and the
session consumes the approval once. This pattern is the `approval-request`
doctype defined in [AIP-7](/docs/aip-7).

Layout (all under one scope):

```
approvals/apr_7f3a9c21d04b8e6512aa/
  request.json
  payload.json
  signatures/user-local-2026-09-28T09-14-07Z.signature.json
audit/audit-log.jsonl
```

### The pinned payload

`payload.json` holds the canonical JSON string, UTF-8, no trailing newline.
Keys are sorted at every depth; arrays keep their order:

```json
{"action":"deploy.release","commit":"a1b2c3d","environment":"production","services":["api","web"]}
```

Its SHA-256 is
`53dd521908df11db6568342cd669d3190b617ff4c47ad819ae8620bd3ef40b2a`. A verifier
reproduces it by canonicalising the payload the requester originally supplied
(in any key order) and hashing the result, or by hashing the file directly.

### The request, while pending

`approvals/apr_7f3a9c21d04b8e6512aa/request.json`:

```json
{
  "$schema": "governance/v1",
  "doctype": "approval-request",
  "id": "apr_7f3a9c21d04b8e6512aa",
  "kind": "deploy",
  "title": "Release a1b2c3d to production",
  "preview": { "environment": "production", "commit": "a1b2c3d", "services": "api, web" },
  "payloadHash": "53dd521908df11db6568342cd669d3190b617ff4c47ad819ae8620bd3ef40b2a",
  "status": "pending",
  "requestedBy": { "sessionId": "ses_4c19e0" },
  "channels": ["web_click", "ui_card"],
  "requestedAt": "2026-09-28T09:10:00.000Z",
  "expiresAt": "2026-09-28T10:10:00.000Z"
}
```

`preview` is what the human sees. It is display-only and not covered by
`payloadHash`: a misleading preview cannot make the approval cover any
payload other than the pinned one, but it can mislead the human, so hosts
SHOULD show the preview next to the payload's own fields.

### The approve

The human clicks Approve on the `ui_card` channel. The host verifies the
one-time ticket, flips the status, writes a signature over the payload file,
and appends to the audit chain.

`approvals/apr_7f3a9c21d04b8e6512aa/signatures/user-local-2026-09-28T09-14-07Z.signature.json`:

```json
{
  "$schema": "governance/v1",
  "doctype": "signature",
  "artifact": "approvals/apr_7f3a9c21d04b8e6512aa/payload.json",
  "documentHash": "53dd521908df11db6568342cd669d3190b617ff4c47ad819ae8620bd3ef40b2a",
  "decision": "approve",
  "signer": { "id": "user:local", "role": "operator" },
  "signerKind": "user",
  "method": "click_through",
  "evidence": {
    "kind": "click_through",
    "ipAddress": "mcp-app",
    "userAgent": "mcp-app",
    "signedUrlToken": "9b1e...sha256-of-the-one-time-ticket...c4"
  },
  "signedAt": "2026-09-28T09:14:07.000Z",
  "metadata": {}
}
```

`documentHash` equals the request's `payloadHash`. `signedUrlToken` is the
hash of the ticket, never the ticket. The request then reads:

```json
{
  "status": "approved",
  "decision": {
    "decision": "approved",
    "channel": "ui_card",
    "decidedAt": "2026-09-28T09:14:07.000Z",
    "signaturePath": "approvals/apr_7f3a9c21d04b8e6512aa/signatures/user-local-2026-09-28T09-14-07Z.signature.json"
  }
}
```

(Shown as the changed fields only; the rest of the record is as above.)

### The deny (alternative outcome)

Had the human denied, no signature is written. The chain gets one event:

```jsonl
{"$schema":"governance/v1","doctype":"audit-event","seq":12,"ts":"2026-09-28T09:14:07.000Z","actor":{"id":"user:local"},"action":"approval.denied","subject":{"kind":"approval","ref":"apr_7f3a9c21d04b8e6512aa"},"input":{"approvalId":"apr_7f3a9c21d04b8e6512aa","channel":"ui_card"},"prevHash":"5e0c...prior-hash...9d","hash":"a17b...computed...42","hashAlg":"sha256"}
```

### The consume

The session acts on the approval by calling `consume` with the payload it is
about to release, in whatever key order it holds it:

```json
{ "services": ["api", "web"], "commit": "a1b2c3d", "environment": "production", "action": "deploy.release" }
```

The host canonicalises, hashes, finds it equals `payloadHash`, and sets
`status: "consumed"` with `consumedAt`. The outcomes of the other calls:

| Call | Result |
|---|---|
| Same payload, second time | `approval_already_consumed` |
| Payload with `"commit": "ffffff0"` | `payload_mismatch` (the request stays `approved`) |
| Another session calls `consume` | `not_requester` |
| Called before anyone decided | `approval_not_approved` |
| Called after `expiresAt` on a still-`pending` request | `approval_expired` |

### The web_click channel

The same request could be decided from a browser page. The host accepts the
decision only when the `Origin` header is on its configured allowlist AND the
host's bearer credential is present:

```
POST /approvals/apr_7f3a9c21d04b8e6512aa/decision
Origin: https://console.example.com
Authorization: Bearer <host credential>

{ "decision": "approve" }
```

A request from `Origin: https://evil.example` is refused before the
credential is examined. With an empty allowlist the channel is off and
`web_click` does not appear in any request's `channels`. The endpoint path
above is illustrative: the AIP constrains the gates, not the URL.

### What a model must not be able to do

Nothing in this walkthrough is a tool the agent session can call, except
request, read, wait, and consume. The decide action behind the card, and the
card resource that carries the ticket, live on a connection that refuses any
agent session. See the residual risk in AIP-7: anything holding the host's
local credential can reach that surface.

---

## 13. Unified approvals: one tool, seven cases

The amendment of 2026-12-23 in [AIP-7](/docs/aip-7) reads one set of rules
and one record for every case below. The tool is `app:crm/send_mail`, the
agents are invented, and so are the rules (the AIP lists no sensitive act;
these rules are an operator's choice). Operator references are
`operator://crm-reviewer` (an agent holding an `approval:decide` grant that
expires) and the human owner, `owner`.

```yaml
# Agent layers are keyed by operator reference without its scheme and
# extend `defaults` implicitly.
defaults:
  "*": ask
  approver:
    - { who: "operator://crm-reviewer", timeoutMs: 600000 }
    - owner
  rules:
    "app:crm/read_*": allow
agents:
  mailer:
    extends: defaults   # explicit, same as the implicit one
    rules:
      "app:crm/send_mail[audience=internal]": allow
  drafter:
    rules:
      "app:crm/send_mail": { decision: deny, exception: ["operator://crm-reviewer", owner] }
```

The tool declares `approval: always` ([AIP-14](/docs/aip-14)). Resolution
for `app:crm/send_mail`: `mailer` with `audience: internal` hits a rule of
precision `(4, 17, 2, 0, 0)` in its own layer and gets `allow`; `mailer`
with another audience matches no rule in its layer or in `defaults`, so the
declared default applies and gives `ask`. `drafter` gets `deny` from its own
layer. An agent with no layer of its own resolves through `defaults`, finds
no rule, and falls to the declared default, `ask`. For a tool that declares
nothing and has no rule, `"*"` (`ask`) answers.

### 1. Allowed

`mailer` sends the Q3 notes to an internal audience. No request exists. The
host appends one line (hashes shortened):

```jsonl
{"$schema":"governance/v1","doctype":"audit-event","seq":40,"ts":"2026-12-23T09:00:00.000Z","actor":{"id":"agent:mailer"},"action":"approval:allowed","subject":{"kind":"target","ref":"app:crm/send_mail"},"input":{"operationId":"op_91e2","rule":"mailer:app:crm/send_mail[audience=internal]"},"prevHash":"1f4c...prior-hash...aa","hash":"b83d...computed...07","hashAlg":"sha256"}
```

An `allow` that comes from the declared default, not from a written rule
(for example a read tool declaring `approval: auto`), opens no request and
needs no line: a host MAY write an `approval:allowed` line with no rule
in `input`, and none is required, so the journal is not flooded.

An anonymous caller of `app:crm/send_mail` gets the strictest of (a) every
matching rule of every layer, here `deny` from `drafter`, and (b) what an
agent with no layer gets from `defaults`, `ask`: it is refused, with the
owner as its only responder.

### 2. Ask

`scout` has no rule of its own, so the declared default gives `ask`, and the
responders come from `defaults`. One record, announced to the reviewer only:

```json
{
  "$schema": "governance/v1",
  "doctype": "approval-request",
  "id": "apr_c01a5e",
  "kind": "app-tool:app:crm/send_mail",
  "title": "Send mail to an external contact",
  "target": "app:crm/send_mail",
  "payloadHash": "a4ca9a4d3512feb5dc576e491ca215146ec0170af63410a7798fff50f20adbfe",
  "status": "pending",
  "requestedBy": { "sessionId": "ses_scout1" },
  "channels": ["ui_card"],
  "requestedAt": "2026-12-23T09:05:00.000Z",
  "expiresAt": "2026-12-23T21:05:00.000Z",
  "approver": "agent",
  "category": "outbound",
  "categoryVerified": true,
  "source": { "type": "app", "id": "crm", "verified": true },
  "operationId": "op_91e3",
  "control": "host",
  "reason": "declared-default",
  "responders": [
    { "who": "operator://crm-reviewer", "timeoutMs": 600000 },
    { "who": "owner" }
  ],
  "pendingResponder": "operator://crm-reviewer",
  "origin": { "conversation": "conv_scout1" }
}
```

If the reviewer declines or stays silent for ten minutes, the same record
moves to `owner` (`pendingResponder: "owner"`, `approver: "human"`). A
`deny` by the reviewer would not move it: it is the decision.

### 3. Exception

`drafter` is refused by its `deny` and receives the rule, the responders
and a ready request. It asks for this one message; the request has
`reason: "exception"` and `policyRuleId: "drafter:app:crm/send_mail"`:

```json
{
  "$schema": "governance/v1",
  "doctype": "approval-request",
  "id": "apr_d77b20",
  "kind": "app-tool:app:crm/send_mail",
  "title": "Send mail to an external contact (exception)",
  "target": "app:crm/send_mail",
  "payloadHash": "20ac3406a0977dd9bb25b0d1522398e75a34939ac66a041ec81906116e416a92",
  "status": "pending",
  "requestedBy": { "sessionId": "ses_drafter1" },
  "channels": ["ui_card"],
  "requestedAt": "2026-12-23T09:10:00.000Z",
  "approver": "agent",
  "category": "outbound",
  "categoryVerified": true,
  "source": { "type": "app", "id": "crm", "verified": true },
  "operationId": "op_91e4",
  "control": "host",
  "reason": "exception",
  "policyRuleId": "drafter:app:crm/send_mail",
  "responders": [{ "who": "operator://crm-reviewer" }, { "who": "owner" }],
  "pendingResponder": "operator://crm-reviewer"
}
```

A yes is a right for one use: this agent, this target, this `payloadHash`.
The call consumes it; the next send by `drafter` is refused again. With
`exception: none` the host would have refused the request itself
(`exception_closed`).

### 4. Voluntary

`mailer` may send to an internal audience, but the list is wide, and it
asks anyway. The host sets `voluntary: true`; the `allow` does not answer.

```json
{
  "$schema": "governance/v1",
  "doctype": "approval-request",
  "id": "apr_e1c9d4",
  "kind": "app-tool:app:crm/send_mail",
  "title": "Send mail to a wide internal list",
  "target": "app:crm/send_mail",
  "payloadHash": "5c93cb67883eb18318280038eb4eb3086064a7f5ab75a6b8e5ebf837e6252c73",
  "status": "denied",
  "requestedBy": { "sessionId": "ses_mailer1" },
  "channels": ["ui_card"],
  "requestedAt": "2026-12-23T09:20:00.000Z",
  "decision": { "decision": "denied", "channel": "ui_card", "decidedAt": "2026-12-23T09:21:00.000Z" },
  "category": "outbound",
  "categoryVerified": true,
  "source": { "type": "app", "id": "crm", "verified": true },
  "operationId": "op_91e5",
  "voluntary": true,
  "control": "host",
  "reason": "agent-request"
}
```

The no refuses that content: `mailer` sending the same message again, under
a new `operationId`, gets `refused_content` naming `apr_e1c9d4`, although its
rule says `allow`. It stays so until the owner reopens it or `mailer` opens
a request with `reopens: "apr_e1c9d4"` and a new reason, which goes to the
responder who said no.

### 5. Refusal by the service

`mailer` sends an internal mail to an address the mail service has
suppressed. The rule says `allow`, so a line `approval:allowed` is
written and the service receives it marked as given by the rule. The
service refuses and its refusal is final for that call. A host shows:

```json
{
  "operationId": "op_91e6",
  "target": "app:crm/send_mail",
  "payloadHash": "ce19b7f41296983cbdcf2cff45bb17551dfbf875eb78413bebea220bb93e943b",
  "result": "refused",
  "control": "service",
  "reason": "refused by the service"
}
```

(The shape of this call result is illustrative: the AIP fixes the
`control` value and that the refusal ends the call, not a result format.)
No answer, rule or mandate obliges the service.

### 6. Delegated

The reviewer of case 2 approves. The decision follows the delegated shape
of the 2026-12-14 amendment: a signature `agent:crm-reviewer`
(`signerKind: "agent"`, `method: "agent_confirm"`) over the payload file, and
on the record:

```json
{
  "status": "approved",
  "decision": {
    "decision": "approved",
    "channel": "delegate",
    "decidedAt": "2026-12-23T09:07:30.000Z",
    "signaturePath": "approvals/apr_c01a5e/signatures/agent-crm-reviewer-2026-12-23T09-07-30Z.signature.json"
  },
  "resumption": { "state": "delivered", "deliveryId": "dlv_5521", "deliveredAt": "2026-12-23T09:07:31.000Z" }
}
```

(Changed fields only.) The history reads "decided by the reviewer". Had the
reviewer's grant expired before it answered, the answer would be refused
`not_delegated` and the same record would sit with `owner`.

### 7. Owner in person

`publisher` has a yes from the reviewer, but its own instructions require
the owner. It opens a request with `personal: true`, then returns control.

```json
{
  "$schema": "governance/v1",
  "doctype": "approval-request",
  "id": "apr_f4a8b3",
  "kind": "app-tool:app:crm/send_mail",
  "title": "Send the press release",
  "target": "app:crm/send_mail",
  "payloadHash": "af2abddfc3a57357bdc06678890d8271ab00f83042a2c873df2a5740d1a99474",
  "status": "pending",
  "requestedBy": { "sessionId": "ses_publisher1" },
  "channels": ["ui_card"],
  "requestedAt": "2026-12-23T10:00:00.000Z",
  "approver": "human",
  "category": "outbound",
  "categoryVerified": true,
  "source": { "type": "app", "id": "crm", "verified": true },
  "operationId": "op_9201",
  "voluntary": true,
  "personal": true,
  "control": "host",
  "reason": "agent-request",
  "responders": [{ "who": "owner" }],
  "pendingResponder": "owner",
  "origin": { "conversation": "conv_publisher1" }
}
```

A yes from `operator://crm-reviewer` is refused `personal_only`. When the
owner answers on a card, the record is `approved` and gains
`resumption: { "state": "decided" }`; the host writes the
outcome to `conv_publisher1` (`delivered`), the agent acknowledges and
resumes once (`resumed`, with `resumedAt`). A duplicate delivery or a
second acknowledgement is ignored. If `conv_publisher1` is gone, the
record keeps `resumption: { "state": "decided", "manual": true,
"manualReason": "origin conversation closed" }` and is never handed to
another conversation.

---

## 14. Several subjects and a joint approval

The amendment of 2026-12-23 on open subjects and joint approvals in
[AIP-7](/docs/aip-7) adds two things to the cases of section 13. The names
are invented. The tool `app:reports/export` writes a report; its manifest
declares that the call also stores the file in `app:vault/archive`, so the
host computes that second target as a **subject** of the call. The
operator's rules:

```yaml
defaults:
  "*": ask
agents:
  analyst:
    rules:
      "app:reports/export": allow
      "app:vault/archive":
        decision: ask
        approver:
          - { all: ["operator://vault-keeper", "operator://auditor"], timeoutMs: 600000 }
          - owner
```

For `analyst` the `target` resolves to `allow` and the subject to `ask`.
The strictest answer is kept: `ask`, with `policyRuleId` and the responders
of the vault rule. With only the `target` the call would be allowed, as
under 1.5.0. Had a second subject been equally strict with other
responders, the responders would be `[owner]` alone and both rules would be
listed in `policyRuleIds`.

```json
{
  "$schema": "governance/v1",
  "doctype": "approval-request",
  "id": "apr_5c19e0",
  "kind": "app-tool:app:reports/export",
  "title": "Export the Q3 report and archive it",
  "target": "app:reports/export",
  "subjects": ["app:vault/archive"],
  "payloadHash": "6f1b2d3c4a5e60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef",
  "status": "pending",
  "requestedBy": { "sessionId": "ses_analyst1" },
  "channels": ["ui_card"],
  "requestedAt": "2026-12-23T11:00:00.000Z",
  "approver": "human",
  "category": "data",
  "categoryVerified": true,
  "source": { "type": "app", "id": "reports", "verified": true },
  "operationId": "op_a310",
  "control": "host",
  "reason": "agent-rule",
  "policyRuleId": "analyst:app:vault/archive",
  "responders": [
    { "all": ["operator://vault-keeper", "operator://auditor"], "timeoutMs": 600000 },
    { "who": "owner" }
  ],
  "pendingResponders": ["operator://vault-keeper", "operator://auditor"]
}
```

The vault keeper approves the same `payloadHash`. The host records that
consent, signed on its own, and the request stays `pending`:

```json
{
  "status": "pending",
  "pendingResponders": ["operator://auditor"],
  "consents": [
    {
      "who": "operator://vault-keeper",
      "step": 0,
      "channel": "delegate",
      "decidedAt": "2026-12-23T11:02:10.000Z",
      "signaturePath": "approvals/apr_5c19e0/signatures/vault-keeper.signature.json"
    }
  ]
}
```

When the auditor approves too, `status` becomes `approved`, `consents`
holds both, and `decision` describes the final result (the channel and time
of the last consent, with its `signaturePath`). Had the auditor said no, the
request would be `denied`. Had it declined, or stayed silent for ten
minutes, or had its grant ended, the step would not be granted and the
request would pass to `owner`; the vault keeper's consent would stay
recorded and count for nothing. A call that later touches a second subject
the record does not list is not covered by this yes.

---

## 15. Notify: let it run, show it to me

The agent `gardener` may label tickets without asking, and the owner wants
to see that it did.

```yaml
defaults:
  "*": ask
agents:
  gardener:
    rules:
      "app:tickets/label": notify
```

Three calls run with no card: one call, then another one twice. The owner
finds two unread notices, since different calls are never grouped. The
second is:

```json
{
  "id": "ntc_01",
  "agent": "operator://gardener",
  "target": "app:tickets/label",
  "policyRuleIds": ["gardener:app:tickets/label"],
  "inputHash": "3c9d5e7f1a2b4c6d8e0f123456789abcdef0123456789abcdef0123456789abc",
  "preview": { "ticket": "T-204", "label": "needs-repro" },
  "operationIds": ["op_b117", "op_b118"],
  "missing": 0,
  "firstAt": "2026-12-25T09:02:00.000Z",
  "lastAt": "2026-12-25T09:04:00.000Z",
  "count": 2
}
```

Marking it read, having seen `count: 2`, sets `readAt` and nothing else.
A later identical call then starts a new notice. Had the host been unable
to write a notice, the call would have asked.

---

## 16. A rule that depends on a fact

`shipper` pushes on its own when no destination is protected, asks
otherwise, and asks whenever its checkout changes the release keys. The
plain `ask` on the shell speaks for the commands the glob does not match.

```yaml
agents:
  shipper:
    rules:
      "harness:cli-agent/Bash": ask
      "harness:cli-agent/Bash(git push*)":
        - { decision: allow, when: { field: git.push_protected, eq: false } }
        - { decision: ask, when: { field: git.changed_paths, contains: "release/keys.pub" } }
        - ask
```

| Facts | Verdict | Why |
|---|---|---|
| push_protected `false`, keys unchanged | `allow` | The `allow` condition holds |
| push_protected `false`, keys changed | `ask` | Two conditions hold; the stricter wins |
| push_protected `true`, keys unchanged | `ask` | Both conditions are false; the plain rule speaks |
| push_protected unknown | `ask` | The `allow` does not apply |

With `not` instead: `{ not: { field: git.push_protected, eq: true } }` is
`unknown`, not `true`, when the destination cannot be read, so it allows
nothing. The request records what was read:

```json
{
  "$schema": "governance/v1",
  "doctype": "approval-request",
  "id": "apr_9d02b4",
  "kind": "harness-tool:cli-agent/Bash",
  "title": "git push origin HEAD:main",
  "target": "harness:cli-agent/Bash",
  "payloadHash": "0a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef",
  "status": "pending",
  "requestedBy": { "sessionId": "ses_shipper1" },
  "channels": ["ui_card"],
  "requestedAt": "2026-12-25T10:00:00.000Z",
  "policyRuleId": "shipper:harness:cli-agent/Bash(git push*)",
  "facts": {
    "git.push_protected": true,
    "git.changed_paths": ["docs/guide.md"]
  }
}
```

### Reference cases for `git.push_protected`

The setup: protected branches `[main]`; one remote, `origin`; local
branches `main`, `dev` and `topic`; a local tag `v1.0`; `topic` checked out
with upstream `origin/topic`; no push setting. Each command is the whole
line, run in the session's directory.

| Command | Value |
|---|---|
| `git push` | `false` |
| `git push origin topic` | `false` |
| `git push origin topic:refs/heads/topic --no-verify` | `false` |
| `git push origin HEAD:refs/heads/topic` | `false` |
| `git push origin topic 2>&1` | `false` |
| `git push origin HEAD:main` | `true` |
| `git push origin HEAD:heads/main` | `true` |
| `git push origin +main` | `true` |
| `git push origin :main` | `true` |
| `git push origin --delete main` | `true` |
| `git push origin main topic` | `true` |
| `git push --all origin` | `true` |
| `git push --follow-tags origin main` | `true` |
| `git push origin HEAD` | unknown |
| `git push origin @` | unknown |
| `git push origin HEAD:refs/heads/x:refs/heads/main` | unknown |
| `git push origin :refs/heads/x:refs/heads/main` | unknown |
| `git push origin HEAD:refs/heads/topic2>&1` | unknown |
| `git push origin ""` | unknown |
| `git push origin HEAD:topic` | unknown |
| `git push origin v1.0:topic` | unknown |
| `git push origin --delete topic` | unknown |
| `git push --tags origin topic` | unknown |
| `git push origin v1.0` | unknown |
| `git push origin HEAD:refs/tags/v2` | unknown |
| `git push origin :` | unknown |
| `git push --mirror origin` | unknown |
| `git push --dele origin main` | unknown |
| `git push https://example.com/repo.git topic` | unknown |
| `git -c push.default=current push` | unknown |
| `GIT_DIR=other git push` | unknown |
| `git push origin HEAD:refs/heads/{topic,main}` | unknown |
| `git push origin HEAD:refs/heads/mai?` | unknown |
| `git push origin topic \` then `main` on the next line | unknown |
| `git push origin topic > out.txt` | unknown |
| `git push origin topic 2>&1 \| tail -5` | unknown |
| `git push origin HEAD 2>&1 \| git symbolic-ref HEAD refs/heads/main` | unknown |
| `git push origin HEAD & git symbolic-ref HEAD refs/heads/main` | unknown |
| `git push origin topic && echo done` | unknown |
| `git push origin main && echo done` (the first part) | `true` |
| `sudo git push origin topic` | unknown |
| `git commit -m wip && git push` (the second part) | unknown |
| `git status` | unknown |

The same setup with one change:

| Change | Command | Value |
|---|---|---|
| `remote.origin.push=refs/heads/main:refs/heads/staging` | `git push origin +main` | `true` |
| `remote.origin.push=main:refs/heads/staging` | `git push origin main` | `true` |
| `push.default=upstream`, upstream of `main` is `dev` | `git push origin +main` | `true` |
| same, `remote.origin.push=main`, `main` checked out | `git push` | `true` |
| same, `remote.origin.push=refs/heads/main`, `main` checked out | `git push` | `true` |
| `push.default=upstream`, `branch.main.merge=refs/heads/dev`, no `branch.main.remote` | `git push origin main` | `true` |
| `push.default=upstream`, two `branch.main.merge` values | `git push origin main` | `true` |
| `refs/heads/alias` is a symbolic ref to `main` | `git push origin alias` | unknown |
| `HEAD` names that `alias` | `git push origin HEAD` | `true` |
| `push.default=upstream`, upstream of `topic` is `main` | `git push` | `true` |
| same | `git push origin topic` | unknown |
| `push.default=matching` | `git push` | unknown |
| upstream of `topic` is `main`, `push.default` unset | `git push` | unknown |
| upstream of `topic` is `main`, `push.default=current` | `git push` | unknown |
| `topic` has no upstream | `git push` | unknown |
| `refs/heads/HEAD` is a symbolic ref to `main` | `git push origin HEAD` | unknown |
| same | `git push origin @` | unknown |
| same | `git push` | `false` |
| `refs/tags/HEAD` is a symbolic ref to `main` | `git push origin HEAD` | unknown |
| `refs/remotes/HEAD` is a symbolic ref to `main` | `git push origin HEAD` | unknown |
| `refs/remotes/HEAD/HEAD` is a symbolic ref to `main` | `git push origin HEAD` | unknown |
| `release2` is protected too | `git push origin HEAD:refs/heads/release2>&1` | unknown |
| `push.pushOption=merge` | `git push origin topic` | unknown |
| `remote.origin.push=refs/heads/topic:refs/heads/main` | `git push` | `true` |
| same | `git push origin topic` | unknown |
| a tag named `topic` | `git push origin topic` | unknown |
| `HEAD` detached | `git push` | unknown |
| same | `git push origin HEAD:refs/heads/topic` | `false` |
| the shell may be in another directory the host does not follow | `git push` | unknown |

---

## 17. The inbox: a waiting session and a notice

```json
[
  {
    "source": "session-waiting",
    "id": "wait_ses_writer1",
    "openedAt": "2026-12-25T10:05:00.000Z",
    "sessionId": "ses_writer1",
    "answer": { "method": "POST", "path": "/sessions/ses_writer1/prompt" }
  },
  {
    "source": "notice",
    "id": "ntc_01",
    "openedAt": "2026-12-25T09:02:00.000Z"
  }
]
```

The first is answered by sending the session a message, which approves
nothing. The second asks nothing. When either leaves, the host emits
`inbox:changed`, here with no more than:

```json
{ "source": "notice", "id": "ntc_01" }
```

---

## Anti-patterns to avoid

- **Mutating an audit entry after write.** The host MUST refuse; authors MUST
  NOT try. Append a corrective `audit.note` entry.
- **Omitting `prevHash`** (or using `null`). Use the literal string `"GENESIS"`
  for the first entry.
- **Missing `reason` on `decision: "reject"`** — schema rejects. Reasons make
  rejections actionable.
- **Storing private keys in the workspace.** Keys live in the host's key custody
  (HSM, secret manager). Only public keys appear in
  `.well-known/governance-keys.json`.
- **`decision: "allow"` with a wildcard matcher and no `budget`** — unbounded
  auto-approval. Hosts SHOULD warn at registration.
- **Backdated `ts`** — a new entry's `ts` MUST be `>=` the previous entry's.
  Equal is allowed (sub-millisecond ordering); earlier is not.
- **Per-host audit fields outside `metadata.<host>.*`.** Vendor extensions go
  under namespaced metadata; everything else stays cross-host comparable.
- **Exposing the decide action to a model.** Marking it app-only is not
  enough; serve it and the card resource on a surface agent sessions cannot
  reach.
- **Recording an approval whose `documentHash` differs from the request's
  `payloadHash`.** The approval would not be of the pinned payload.
- **Putting the card ticket in a signature, audit event, tool result, or log.**
  Store its hash only.
- **Trusting the host's verifier output without an independent re-run.** The
  point of AIP-7 is that _any_ compliant verifier on the same files reaches the
  same conclusion. Run two.

## See also

- [AIP-7 — governance/v1 spec](/docs/aip-7)
- [AIP-14 — TOOL.md](/docs/aip-14) — tool-side `approval: policy:<ref>`
- [AIP-15 — WORKFLOW.md](/docs/aip-15) — workflow-side `kind: "approval"`
- [`./SKILL.md`](./SKILL.md) — agent-side authoring skill
- [`./ADAPTER.md`](./ADAPTER.md) — implementer's guide
- [`./GOVERNANCE.schema.json`](./GOVERNANCE.schema.json) — manifest validator
