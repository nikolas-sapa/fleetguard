<div align="center">
  <img src="docs/assets/limani-hero.png" alt="Limani mock incident replay showing a pixel sailboat, runaway machine demand, admission blocking, and kill-switch containment." width="100%" />
  <p><em>Illustrated mock incident replay. Operational proof comes from dashboard state, tests, and evidence rules.</em></p>

  <h1>Limani</h1>

  <p><strong>Fleet operations with a kill switch.</strong></p>

  <p><em>limani · λιμάνι · Greek for "port" — the harbor where fleets are admitted, contained, and accounted for.</em></p>

  <p>
    An unofficial, mock-first control-plane demo for operating fleets of
    <a href="https://boat.dev">boat</a> cloud sandboxes safely.
  </p>

  <p>
    <a href="https://github.com/nikolas-sapa/limani/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/nikolas-sapa/limani/actions/workflows/ci.yml/badge.svg" /></a>
    <img alt="Node 20+" src="https://img.shields.io/badge/node-%3E%3D20.9-006bff" />
    <img alt="MIT license" src="https://img.shields.io/badge/license-MIT-59c2ff" />
  </p>
</div>

> [!NOTE]
> **Proof boundary:** one small live boat sandbox completed create → stop → terminal `archived` state → cleanup verification. [Evidence](docs/evidence/2026-12-11-boat-smoke.md) Scale demonstrations run locally by design; Limani does not use boat infrastructure for chaos, load, scale, or quota testing.

## The incident in one line

A broken CI loop requests **96 machines**. Limani admits **7**, blocks **89 before allocation**, trips the kill switch, stops rogue workers, and writes the incident into an audit-style event ledger.

| Requested | Admitted | Blocked | Scale evidence |
| ---: | ---: | ---: | --- |
| 96 | 7 | 89 | mock-only, zero provider calls |

<div align="center">
  <img src="docs/assets/dashboard-incident.png" alt="Limani dashboard after the contained incident: kill switch tripped, 96 requested, 7 admitted, 89 blocked, rogue machines stopped in the machine ocean, and the job queue marked killed." width="100%" />
  <p><em>The dashboard after containment: kill switch tripped, admissions frozen, rogue machines stopped, every request accounted for.</em></p>
</div>

The real boat path is intentionally boring: one small VM, short TTL, explicit stop, terminal-state confirmation, and provider-side cleanup verification. No chaos, load, scale, or quota probing against boat.

## Why this exists

AI agents and CI systems can create compute faster than humans can notice mistakes. boat provides the sandbox primitive. Limani explores the customer-side operating layer around it:

- admission control before allocation
- rolling create-request pacing
- process-local and per-job concurrency caps
- TTL lifecycle management
- runaway detection
- kill-switch containment
- audit-style operational events
- conservative restart recovery for real-provider operations

Limani is not a boat product, is not affiliated with boat or Dedale AI, Corp., and does not claim production readiness.

## Quickstart

Requires Node.js `>=20.9` and npm. Mock mode needs no boat account or credentials.

```bash
npm ci
npm run boat:sail  # optional pixel-boat terminal intro
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The packaged dev and production scripts bind to loopback (`127.0.0.1`) by default.

Verify the checkout:

```bash
npm test
npm run lint
npm run typecheck
npm run build
```

## Run the incident demo

All scale behavior below is process-local and mock-only. “Global” means global to this single orchestrator process, not the boat account.

1. Open the dashboard and confirm the provider badge says `mock`.
2. Select **run normal fleet** and watch bounded jobs move through admission, running, TTL expiry, stopping, and stopped states.
3. Reset the ledger.
4. Select **simulate broken CI loop**.
5. Watch the operational sequence: **96 requested → 7 admitted → 89 blocked → kill switch tripped**.
6. Inspect the job queue, machine ocean, event ledger, and incident receipt.

A narrated walkthrough is in [docs/demo-script.md](docs/demo-script.md).

## Proof status

| Surface | Status |
| --- | --- |
| Mock fleet simulation | Implemented and tested; safe for scale and chaos rehearsal. |
| Admission queue | Implemented with process-local ceiling, per-job caps, rolling create budget, and per-tick admission limits. |
| TTL lifecycle | Implemented and covered by orchestration tests. |
| Runaway containment | Implemented; abnormal chaos create-request velocity trips a fleet-wide kill switch. |
| Audit-style event log | Implemented with critical operational events; resettable and unattributed, not tamper-evident. |
| boat REST adapter | Implemented behind the provider boundary. |
| Real-mode operator gate | Implemented as a local single-operator token requirement. |
| Run-label inventory reconciliation | Implemented; unknown nonterminal boat sandboxes are discovered and stopped. |
| Durable local recovery | Implemented for one local real-mode process, including in-flight create records and conservative restart recovery. |
| Real-mode process fencing | Implemented as a same-host instance lock plus production-only real mode. |
| Live boat smoke evidence | Verified for one small sandbox lifecycle: create, stop, `archived`, and cleanup confirmation. See [evidence](docs/evidence/2026-12-11-boat-smoke.md). |

## Architecture

```mermaid
flowchart LR
  UI["Browser dashboard<br/>operator controls"]
  API["Next.js API routes<br/>POST /api/action · GET /api/state"]
  CORE["FleetOrchestrator<br/><br/>admission queue<br/>rolling create-request budget<br/>process-local + per-job caps<br/>TTL lifecycle<br/>runaway detector<br/>kill switch<br/>recovery state machine<br/>cost ledger + audit-style events"]
  MOCK["MockProvider<br/>implemented in-memory<br/>safe scale simulation"]
  BOAT["BoatProvider<br/>implemented REST adapter<br/>explicit opt-in wiring"]
  CLOUD["boat cloud sandboxes"]

  UI -->|"POST /api/action"| API
  API -->|"FleetSnapshot JSON"| UI
  API --> CORE
  CORE -->|"SandboxProvider interface"| MOCK
  CORE -->|"SandboxProvider interface"| BOAT
  BOAT --> CLOUD

  classDef surface fill:#eef6ff,stroke:#7ab8ff,color:#071f5c;
  classDef core fill:#061a44,stroke:#006bff,color:#ffffff;
  classDef provider fill:#f5fbff,stroke:#8fc7ff,color:#071f5c;
  class UI,API surface;
  class CORE core;
  class MOCK,BOAT,CLOUD provider;
```

Fleet policy lives in the orchestrator. Provider-specific create, stop, status, inventory, and idempotency behavior stays behind the provider boundary.

## Terminal visuals

Sail animation:

```bash
npm run boat:sail
npm run boat:sail -- --once
npm run boat:sail -- --loop
npm run boat:sail -- --size=16
```

Incident scene replay:

```bash
npm run boat:scenes
```

Run one scene:

```bash
npm run boat:scenes -- --scene=quota
npm run boat:scenes -- --scene=burst
npm run boat:scenes -- --scene=kill
npm run boat:scenes -- --scene=containment
npm run boat:scenes -- --scene=ttl
npm run boat:scenes -- --scene=recovery
npm run boat:scenes -- --scene=offline
```

| Scene | Operational meaning |
| --- | --- |
| quota gate | requests enter one at a time under admission policy |
| failure burst | the mock incident ramps to 96 requested machines |
| kill switch | admission freezes while in-flight rogue workers stop |
| containment | admitted rogue allocations are stopped and new demand is blocked |
| ttl cleanup | expiry requests stop, then provider confirmation writes ledger receipts |
| recovery scan | restart inventory finds orphans without blindly retrying creates |
| provider unreachable | provider state is unverified; inventory is authoritative |

Use `--once` for a static frame or `--no-motion` for reduced-motion output. These are explanatory local mock visualizations, not evidence. Evidence remains `/api/state`, automated tests, and provider cleanup verification.

## Real boat mode

Real mode is explicit, local-only, and production-server-only. It requires:

- `FLEET_PROVIDER=boat`
- `BOAT_API_KEY`
- `FLEET_OPERATOR_TOKEN`
- `FLEET_RUN_ID`
- `npm run build && npm run start`

Real mode is refused in hot-reloading development mode. A same-host instance lock refuses a second real-mode Limani process while the first owns the lock.

The gated smoke harness is:

```bash
npm run boat:smoke
```

It performs read-only preflight, creates one small sandbox with a 120-second TTL, explicitly stops it, waits for terminal state, verifies provider inventory cleanup, and prints redacted evidence. If a run is interrupted after creation, reuse the same run id and verify the existing sandbox instead of creating another one:

```bash
npm run boat:smoke -- --verify-only --sandbox=bx_your_sandbox_id
```

The full contract is in [docs/real-boat-test-plan.md](docs/real-boat-test-plan.md).

## Cost model

Cost accrual uses hard-coded demonstration inputs: `small` at $0.018/hour and `default` at $0.036/hour. Modeled machine-time cost avoided assumes each blocked small machine would otherwise run for 600 seconds. These are static model inputs, not live boat pricing, measured billing, or proof of savings.

## Honest limitations

- Live evidence is limited to one small sandbox create/stop/archive/cleanup lifecycle. Scale, chaos, concurrency, performance, and cost behavior remain unverified against live boat infrastructure.
- Scale and chaos evidence remains mock-only.
- Real-provider recovery is same-host single-process recovery, not distributed coordination.
- Boat create retries use stable provider idempotency keys, but Limani does not claim end-to-end exactly-once infrastructure.
- `GET /api/state` is unauthenticated and can expose demo machine IDs, job keys, and event metadata.
- Mutation actions accept one local operator token. There is no multi-user authentication or tenant isolation.
- Cost and loss-avoidance values in the scale demo are modeled simulation values, not measured boat costs.
- The UI and API are demonstration surfaces, not hardened production interfaces.
- Create cancellation is not implemented.

## Documentation

- [Operations reference](docs/operations.md): API actions, recovery behavior, adapter boundary, evidence rules, limitations.
- [Demo script](docs/demo-script.md): timed walkthrough and narration.
- [Real boat test plan](docs/real-boat-test-plan.md): preflight, smoke, cleanup, abort, and evidence gates.

## Repository map

```text
app/                  Next.js app entry and API routes
components/           Dashboard UI and fleet visualizations
lib/fleet/            Orchestrator, providers, persistence, recovery, types
scripts/              Terminal sail, incident scenes, gated boat smoke harness
docs/                 Operations manual, demo narration, test plan, assets
test/                 Provider contract, lifecycle, containment, scene, and recovery tests
```

## License

MIT. See [LICENSE](LICENSE).
