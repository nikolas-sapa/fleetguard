# FleetGuard 90-Second Demo Script

Purpose: a tight narration outline for a public artifact video. Tone: sharp, organized, credible. Do not editorialize about Boat. Keep the provider boundary explicit. The narration is approximately 210 words, a workable pace for a 90-second cut with visual pauses.

## Timing plan

### 0:00-0:08: Opening frame

**Visual:** title card or dashboard hero.

**Narration:**

“FleetGuard is an unofficial control-plane demo for Boat cloud sandboxes. Boat provides compute primitives. FleetGuard shows customer-side policy, observability, and containment.”

### 0:08-0:18: Architecture and boundary

**Visual:** README architecture diagram, then highlight `SandboxProvider` and `MockProvider`.

**Narration:**

“The dashboard calls a Next.js API. The orchestrator owns admission, quotas, TTLs, runaway detection, state, and audit events. Provider calls sit behind one interface, currently mock.”

### 0:18-0:32: Normal fleet behavior

**Visual:** click **reset ledger**, then **run normal fleet**. Pan across metrics and machine tiles.

**Narration:**

“A normal fleet is bounded from the start. Jobs enter through a rolling quota, each job has a cap, and every worker carries a TTL. Machines move through starting, running, stopping, and stopped automatically.”

### 0:32-0:46: Controlled failure scenario

**Visual:** reset again, then click **simulate broken CI loop**. Show the blast-radius panel as the 96-machine request appears.

**Narration:**

“Now the failure case: a broken CI loop requests ninety-six machines in one burst. This is deliberately mock-only, never a real Boat scale test. Admission is paced, and abnormal start velocity trips the kill switch before the broader ceilings bind.”

### 0:46-1:02: Runaway detection and kill switch

**Visual:** zoom on start velocity, kill-switch banner, red rogue tiles moving to stopping, blocked counter increasing.

**Narration:**

“The detector watches start velocity. When the threshold is crossed, the kill switch trips. All admissions freeze, pending starts are blocked, and rogue workers move toward stopping.”

### 1:02-1:14: Audit and incident receipt

**Visual:** scan the event ledger and incident receipt. Optionally show `GET /api/state` JSON in a small terminal overlay.

**Narration:**

“Key decisions leave receipts: admissions, TTL expirations, containment, and the kill reason. The same state is available as JSON for repeatable evidence.”

### 1:14-1:24: Evidence discipline

**Visual:** safety card or README evidence methodology table.

**Narration:**

“The cost ledger here is modeled, not measured Boat pricing. A real proof stays small: one or two small VMs, short TTL, concurrency two, explicit stop, verified cleanup.”

### 1:24-1:30: Close

**Visual:** closing card with “unofficial demo artifact” and links to the repository docs.

**Narration:**

“FleetGuard is not production software. It is a clear operations artifact with a respectful Boat boundary and a careful minimal test path.”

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
- Do not imply Boat endorsement, production readiness, measured real-world cost, or measured real-world scale.
