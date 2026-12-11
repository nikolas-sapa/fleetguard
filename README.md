<div align="center">
  <img src="docs/assets/fleetguard-hero.svg" alt="Illustrated FleetGuard incident replay showing a pixel sailboat, mock machine demand, admission blocking, and kill-switch containment." width="100%" />
  <p><em>Illustrated mock incident replay. Operational proof comes from the dashboard state, tests, and evidence rules.</em></p>

  <h1>FleetGuard</h1>

  <p><strong>Fleet operations with a kill switch.</strong></p>

  <p>
    An unofficial, mock-first control-plane demo for operating fleets of
    <a href="https://boat.dev">boat</a> cloud sandboxes safely.
  </p>

  <p>
    <a href="https://github.com/nikolas-sapa/fleetguard/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/nikolas-sapa/fleetguard/actions/workflows/ci.yml/badge.svg" /></a>
    <img alt="Node 20+" src="https://img.shields.io/badge/node-%3E%3D20.9-006bff" />
    <img alt="MIT license" src="https://img.shields.io/badge/license-MIT-59c2ff" />
  </p>
</div>


> [!IMPORTANT]
> Scale and chaos evidence is mock-only. The boat adapter is implemented, but it has not been verified against the live boat API in this checkout. Live execution remains blocked by the test-plan gates.

## The 5-second story

A broken CI loop requests **96 machines**.

FleetGuard admits only what policy allows, blocks **89 create requests before allocation**, detects abnormal admission velocity, trips the kill switch, contains in-flight rogue workers, and writes the incident into an audit-style event ledger.

The scale incident is deliberately **mock-only**. The real boat path is being built as a tiny, respectful smoke proof: one small VM first, short TTL, explicit stop, provider-side cleanup verification.

## Why this exists

AI agents and CI systems can create compute faster than humans can notice mistakes. boat provides the sandbox primitive; FleetGuard explores the customer-side operating layer around it:

- admission control before allocation,
- rolling create-request pacing,
- process-local and per-job concurrency caps,
- TTL lifecycle management,
- runaway detection,
- kill-switch containment,
- audit-style operational events and incident evidence,
- conservative restart recovery for real-provider operations.

FleetGuard is not a boat product, is not affiliated with boat or Dedale AI, Corp., and does not claim production readiness.

## Quickstart

Requires Node.js `>=20.9` and npm. Mock mode needs no boat account or credentials.

```bash
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The packaged dev and production start scripts bind to loopback (`127.0.0.1`) by default.

Useful verification commands:

```bash
npm test
npm run lint
npm run typecheck
npm run build
```

## Run the demo

All scale behavior below is process-local and mock-only. “Global” means global to this single orchestrator process, not the boat account.

1. Open the dashboard and confirm the provider badge says `mock`.
2. Select **run normal fleet** and watch bounded jobs move through admission, running, TTL expiry, stopping, and stopped states.
3. Reset the ledger.
4. Select **simulate broken CI loop**.
5. Watch the important numbers: **96 requested → 7 admitted → 89 blocked → kill switch tripped**.
6. Inspect the job queue, machine ocean, event ledger, and incident receipt.

A narrated walkthrough is in [docs/demo-script.md](docs/demo-script.md).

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

The provider boundary is deliberate: fleet policy lives in the orchestrator, while provider-specific create, stop, status, and inventory behavior stays behind the provider boundary.

## What is implemented

| Surface | Current state |
| --- | --- |
| Mock fleet simulation | Implemented; safe for scale and chaos rehearsal. |
| Admission queue | Implemented with a process-local nonterminal-machine ceiling, per-job caps, rolling create-request budget, and per-tick admission limits. |
| TTL lifecycle | Implemented and covered by orchestration tests. |
| Runaway containment | Implemented; abnormal chaos create-request velocity trips a fleet-wide kill switch. |
| Audit-style event log | Implemented with critical operational events; it is resettable and unattributed, not a tamper-evident audit trail. |
| boat REST adapter | Implemented, but not yet live-tested in this checkout. |
| Real-mode operator gate | Implemented as a local single-operator token requirement. |
| Run-label inventory reconciliation | Implemented; unknown nonterminal boat sandboxes are discovered and stopped. |
| Durable local recovery | Implemented for one local real-mode process, including in-flight create records and conservative restart recovery. |
| Real-mode process fencing | Implemented as a same-host instance lock plus production-only real mode; hot-reloading real mode is refused. |
| Real boat smoke evidence | Not yet collected. Live integration remains blocked pending human review and the test plan gates. |

## Terminal sail animation

FleetGuard includes a truecolor terminal animation using the same stepped-pixel boat shape as the dashboard:

```bash
npm run boat:sail
```

Variants:

```bash
npm run boat:sail -- --once       # static render
npm run boat:sail -- --loop       # continuous sail
npm run boat:sail -- --size=16    # larger boat
```

This is a local visual artifact only. It does not connect to boat or create infrastructure.


## Terminal incident scenes

Experimental terminal scene renderer:

```bash
npm run boat:scenes
```

Run one scene at a time:

```bash
npm run boat:scenes -- --scene=quota
npm run boat:scenes -- --scene=burst
npm run boat:scenes -- --scene=kill
npm run boat:scenes -- --scene=containment
npm run boat:scenes -- --scene=ttl
npm run boat:scenes -- --scene=recovery
npm run boat:scenes -- --scene=offline
```

The default `all` mode cycles through quota admission, failure burst, kill switch, containment, TTL cleanup, recovery scan, and provider-offline handling. These are explanatory local mock visualizations, not evidence. Evidence remains API state, automated tests, and provider cleanup verification.

## Cost model

Cost accrual uses hard-coded demonstration inputs: `small` at $0.018/hour and `default` at $0.036/hour. Modeled machine-time cost avoided assumes each blocked small machine would otherwise run for 600 seconds. These figures are static model inputs, not live boat pricing, measured billing, or proof of savings.

## Safety boundary

> **The scale demo is mock-only. Never point chaos, burst, load, quota-probing, or scale behavior at boat.**

A real proof is intentionally boring:

- one small VM first; a second small VM only in the explicitly gated follow-up,
- short TTL, hard maximum 300 seconds,
- maximum concurrency 2,
- explicit stop before relying on TTL,
- provider-side cleanup verification,
- no chaos simulation,
- no extrapolated cost or performance claims.

Real mode is local-only and also requires explicit `FLEET_PROVIDER=boat`, `BOAT_API_KEY`, `FLEET_OPERATOR_TOKEN`, and `FLEET_RUN_ID`. It must remain local on loopback. The detailed contract is in [docs/operations.md](docs/operations.md), and the live-test gates are in [docs/real-boat-test-plan.md](docs/real-boat-test-plan.md).

## Honest limitations

- The boat adapter has not yet been exercised against the live API in this checkout. `npm run boat:smoke` is the gated one-machine harness for collecting that evidence after credentials exist locally.
- Real-provider recovery is same-host single-process recovery. A local instance lock refuses a second real-mode process on the same machine, but this is not distributed coordination.
- `GET /api/state` is unauthenticated and can expose demo machine IDs, job keys, and event metadata. Mutation actions accept one local operator token.
- No multi-user authentication, tenant isolation, or production authorization model exists.
- Cost and loss-avoidance values in the scale demo are modeled simulation values, not measured boat costs.
- The UI and API are demonstration surfaces, not hardened production interfaces.
- Create cancellation is not implemented.
- Boat create retries use stable provider idempotency keys, but FleetGuard still does not claim end-to-end exactly-once infrastructure or production readiness.

## Documentation

- [Operations reference](docs/operations.md) — API actions, recovery behavior, adapter boundary, evidence rules, limitations.
- [Demo script](docs/demo-script.md) — timed walkthrough and narration.
- [Real boat test plan](docs/real-boat-test-plan.md) — preflight, smoke, cleanup, abort, and evidence gates.

## Repository map

```text
app/                  Next.js app entry and API routes
components/           Dashboard UI and fleet visualizations
lib/fleet/            Orchestrator, providers, persistence, recovery, types
scripts/              Terminal sail, incident scenes, and gated boat smoke harness
docs/                 Operations manual, demo narration, test plan, assets
test/                 Provider contract, lifecycle, containment, and recovery tests
```

## License

MIT. See [LICENSE](LICENSE).
