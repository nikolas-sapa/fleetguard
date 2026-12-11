# FleetGuard 90-Second Demo Script

Purpose: a tight narration outline for a public artifact video. Tone: sharp, organized, credible. Do not editorialize about boat. Keep the provider boundary explicit. The narration is approximately 210 words, a workable pace for a 90-second cut with visual pauses.

## Timing plan

### 0:00-0:08: Opening frame

**Visual:** title card or dashboard hero.

**Narration:**

“FleetGuard is an unofficial control-plane demo for boat cloud sandboxes. boat provides compute primitives. FleetGuard shows customer-side policy, observability, and containment.”

### 0:08-0:18: Architecture and boundary

**Visual:** README architecture diagram, then highlight `SandboxProvider` and `MockProvider`.

**Narration:**

“The dashboard calls a Next.js API. The orchestrator owns admission pacing, caps, TTLs, runaway detection, state, and audit-style events. This run uses the mock provider; the boat adapter exists but remains untested live and blocked pending test-plan gates.”

### 0:18-0:32: Normal fleet behavior

**Visual:** click **reset ledger**, then **run normal fleet**. Pan across metrics and machine tiles.

**Narration:**

“A normal fleet is bounded from the start. Jobs enter through a rolling create-attempt budget, each job has a cap, and every worker carries a TTL. Machines move through starting, running, stopping, and stopped automatically.”

### 0:32-0:46: Controlled failure scenario

**Visual:** reset again, then click **simulate broken CI loop**. Show the blast-radius panel as the 96-machine request appears.

**Narration:**

“Now the failure case: a broken CI loop requests ninety-six machines in one burst. This is deliberately mock-only, never a real boat scale test. Admission is paced, and abnormal admission velocity trips the kill switch before the process-local fleet ceiling is reached in the rehearsed path.”

### 0:46-1:02: Runaway detection and kill switch

**Visual:** zoom on admission velocity, kill-switch banner, red rogue tiles moving to stopping, blocked counter increasing.

**Narration:**

“The detector watches admission velocity. When the threshold is crossed, the kill switch trips. All admissions freeze, pending create requests are blocked, and rogue workers move toward stopping.”

### 1:02-1:14: Audit and incident receipt

**Visual:** scan the audit-style event ledger and incident receipt. Optionally show `GET /api/state` JSON in a small terminal overlay.

**Narration:**

“Key decisions leave receipts: admissions, TTL expirations, containment, and the kill reason. The same state is available as JSON for machine-readable evidence.”

### 1:14-1:24: Evidence discipline

**Visual:** safety card or README evidence methodology table.

**Narration:**

“The cost ledger here is modeled, not measured boat pricing. No live boat test has run. Real execution is blocked pending the test-plan gates; any future proof stays small: one small VM first, short TTL, explicit stop, verified cleanup.”

### 1:24-1:30: Close

**Visual:** closing card with “unofficial demo artifact” and links to the repository docs.

**Narration:**

“FleetGuard is not production software. It is a clear operations artifact with a respectful boat boundary and a blocked, carefully gated minimal test path.”

## Shot checklist

- [ ] Title card with unofficial status.
- [ ] Architecture diagram with provider boundary.
- [ ] Mock-provider safety card.
- [ ] Dashboard overview.
- [ ] Normal fleet click and lifecycle transitions.
- [ ] Broken CI loop click and 96-machine request.
- [ ] Kill-switch trip and rogue worker containment.
- [ ] Blocked starts and incident receipt.
- [ ] `/api/state` JSON evidence.
- [ ] Real-test boundary card.
- [ ] Closing limitations card.

## Recording notes

- Rehearse with the mock provider only.
- Reset the ledger before each major beat.
- Keep the browser zoom high enough for metrics and event text to remain legible.
- Do not show real credentials, account identifiers, or unredacted provider responses.
- Do not imply boat endorsement, production readiness, measured real-world cost, or measured real-world scale.
