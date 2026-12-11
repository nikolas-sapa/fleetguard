# FleetGuard

FleetGuard is an unofficial TypeScript and Next.js control-plane demo for operating fleets of Boat cloud sandboxes. It demonstrates customer-side fleet operations: quota-aware admission, per-job concurrency caps, rolling start quota, TTL-driven lifecycle control, runaway detection, kill-switch containment, reconciliation-minded state, a cost ledger, and audit events.

Boat provides the compute primitives. FleetGuard sits outside Boat and demonstrates how a customer could place policy, observability, and containment around those primitives. It is not a Boat product and not affiliated with Boat. Its scope is the customer-side operating layer. It is a public demo artifact, not a production control plane.

> **Safety boundary:** the scale demo uses the built-in mock provider. A real Boat proof should use only 1-2 small VMs with a short TTL, maximum concurrency 2, explicit cleanup, and no chaos, load, or scale testing.

## What the demo shows

| Capability | Demonstrated behavior |
| --- | --- |
| Quota-aware admission | Jobs enter a queue instead of creating machines blindly. |
| Per-job concurrency caps | Each job is configured with a 4-machine ceiling. |
| Rolling start quota | Starts are paced against a 12-start rolling minute budget. |
| Global fleet ceiling | The demo configuration sets a 10-active-machine ceiling. |
| TTL-driven lifecycle | Machines move toward stopping when their TTL expires. |
| Runaway detection | Start velocity is watched in an 8-second window; abnormal chaos velocity trips the kill switch. |
| Kill switch | All admissions freeze, pending starts are blocked, and in-flight rogue workers are contained. |
| Reconciliation-minded state | Jobs, machines, lifecycle transitions, and provider IDs are tracked as one operational state model. |
| Cost ledger | Mock accrual makes fleet cost visible as a first-class operational signal. It is not a Boat price quote or measurement. |
| Audit events | Admission, TTL, cap, and kill-switch decisions are written to a visible event ledger. |

## Architecture

```text
+---------------------+       POST /api/action       +----------------------+
| Browser dashboard   | ---------------------------> | Next.js API routes   |
| operator controls   | <--------------------------- | GET /api/state       |
+---------------------+       FleetSnapshot JSON     +----------+-----------+
                                                               |
                                                               v
                                                +-----------------------------+
                                                | FleetOrchestrator           |
                                                |                             |
                                                | admission queue             |
                                                | rolling start quota         |
                                                | global + per-job caps       |
                                                | TTL lifecycle               |
                                                | runaway detector            |
                                                | kill switch                 |
                                                | state reconciliation model  |
                                                | cost ledger + audit events  |
                                                +-------------+---------------+
                                                              |
                                                SandboxProvider interface
                                                              |
                                +-----------------------------+-----------------------------+
                                |                                                           |
                                v                                                           v
                  +---------------------------+                             +---------------------------+
                  | MockProvider              |                             | BoatProvider              |
                  | implemented, in-memory    |                             | implemented REST adapter  |
                  | safe scale simulation     |                             | explicit opt-in wiring    |
                  +---------------------------+                             | BOAT_API_KEY              |
                                                                            | BOAT_API_BASE optional    |
                                                                            +-------------+-------------+
                                                                                          |
                                                                                          v
                                                                             Boat cloud sandboxes
```

The provider boundary is deliberate. Fleet operations policy lives in the orchestrator; provider-specific create and stop calls belong behind `SandboxProvider`. The default checkout wires `MockProvider`. `BoatProvider` is implemented and can be enabled explicitly with `FLEET_PROVIDER=boat` plus credentials.

## Quickstart

Prerequisites: Node.js and npm, using a Node version supported by the pinned Next.js release.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Useful checks:

```bash
npm test
npm run lint
npm run build
```

The application stores fleet state in memory. Restarting the dev server or pressing **reset ledger** clears the visible ledger.

## Demo script

Short path for a live walkthrough:

1. Open the dashboard and point out the provider badge: `mock`.
2. Click **reset ledger** to start from a clean audit trail.
3. Click **run normal fleet**.
   - Four bounded jobs are submitted.
   - Machines move through `starting`, `running`, `stopping`, and `stopped`.
   - TTL expiry is visible without operator intervention.
4. Click **reset ledger** again.
5. Click **simulate broken CI loop**.
   - The simulation requests 96 machines in one burst.
   - Per-job caps, the global ceiling, and the rolling start quota constrain admission.
   - The runaway detector trips the kill switch.
   - Rogue in-flight machines move toward stopping while pending starts are blocked.
6. Inspect the blast-radius panel, job queue, event ledger, and incident receipt.
7. Close with the boundary: the scale incident is mock-only; a real Boat proof stays at 1-2 small, short-lived VMs.

A timed narration outline is in [docs/demo-script.md](docs/demo-script.md).

## API endpoints

### `GET /api/state`

Returns the current `FleetSnapshot` JSON object.

```bash
curl http://localhost:3000/api/state
```

Top-level fields:

- `now`: server timestamp for the snapshot.
- `provider`: active provider kind, `mock` or `boat`.
- `config`: active admission and runaway-detection policy values.
- `killSwitch`: trip state, reason, and timestamp.
- `metrics`: active, queued, create-attempt, provider-allocation, blocked-before-admission, containment-request, stop-request/confirmation, TTL-completion, provider-failure, start-rate, cost, and modeled loss-avoidance counters.
- `jobs`: job admission and lifecycle state.
- `machines`: machine lifecycle state, TTL, size, provider, and mock cost accrual.
- `events`: newest-first audit events.

### `POST /api/action`

Runs one demo control action and returns the updated `FleetSnapshot`.

```bash
curl -X POST http://localhost:3000/api/action \
  -H 'Content-Type: application/json' \
  -d '{"action":"normal"}'
```

| Action | Effect |
| --- | --- |
| `normal` | Mock mode: submits four bounded demo jobs with explicit TTLs, six requested small machines in total. Boat mode: submits one idempotent small smoke worker with a 300-second TTL. |
| `chaos` | Submits 24 simulated broken-loop jobs, 96 requested machines in total. Mock provider only. |
| `teardown` | Stops nonterminal machines and refuses further admissions without erasing job, event, or machine evidence. Clear the ledger with `reset` only after reviewing teardown evidence. |
| `reset` | Clears in-memory jobs, counters, kill-switch state, teardown state, and events. Provider-backed machines remain visible while stop and terminal cleanup are confirmed, then the machine ledger clears. |
| `preflight` | Boat mode only: performs read-only inventory and unique-run label-filter checks. No machine is created. |
| `verify_cleanup` | Boat mode only: lists sandboxes carrying the current `fleetguard.run-id` label and fails if any are not `archived` or `cancelled`. |

Unknown actions return HTTP 400. Non-JSON mutation attempts return HTTP 415, cross-origin browser mutations are rejected, and mutation calls return HTTP 401 when `FLEET_OPERATOR_TOKEN` is configured without a matching bearer or `x-fleetguard-token` header.

## Real Boat adapter boundary

A real REST adapter is implemented in `lib/fleet/boat-provider.ts`. It uses explicit credential injection, Boat idempotency keys for sandbox creation, bounded logical create retry, create and stop calls, typed HTTP error metadata, a concrete `status()` helper, and a fail-closed `listSandboxes()` parsing helper. New sandboxes default to Boat `noEnv: true` so account secrets are not injected unless the operator explicitly changes adapter configuration. FleetGuard polls provider status for real machines in starting or stopping states, retries failed stop operations with `force` only after Boat reports that stop operation failed, labels allocations with an explicit unique run id, and implements read-only preflight plus cleanup-verification actions. Continuous run-label inventory reconciliation now discovers unknown nonterminal sandboxes and requests stop. Running-machine reconciliation, create cancellation, durable job recovery, and durable idempotency-key recovery are not yet implemented.

Reserved environment variable names for that adapter:

| Variable | Required for real adapter | Purpose |
| --- | --- | --- |
| `FLEET_PROVIDER` | Yes | Must be `boat` to leave mock mode. Any other value keeps the mock provider. |
| `BOAT_API_KEY` | Yes | Credential used by the Boat adapter. Never commit or print the value. |
| `BOAT_API_BASE` | No | Optional API base URL override. Omit it to use the adapter default. |
| `FLEET_OPERATOR_TOKEN` | Yes | Local operator token, at least 16 characters. Required before real mode starts; send it as `x-fleetguard-token` or bearer auth for mutations. |
| `FLEET_RUN_ID` | Yes | Explicit unique run identifier used in the `fleetguard.run-id` label. Use a fresh value for every real smoke run. |

`BOAT_API_KEY` and `BOAT_API_BASE` are read only when `FLEET_PROVIDER=boat`. Without that explicit opt-in, the application remains mock-only. Do not interpret the adapter's presence as proof that a real integration test has passed.

Before any real adapter test, follow [docs/real-boat-test-plan.md](docs/real-boat-test-plan.md).

## Safety rules

1. Use the mock provider for scale, chaos, UI development, and rehearsal.
2. Never run the broken CI loop simulation against real infrastructure.
3. A real Boat smoke proof uses only 1-2 small VMs, short TTLs, and maximum concurrency 2.
4. Do not run load tests, scale tests, quota probes, or burst tests against Boat.
5. Use dedicated test credentials. Redact keys, headers, and account identifiers in captured evidence.
6. Verify cleanup through both adapter stop calls and a provider-side list or status check.
7. Treat TTL as a backstop, not as the primary cleanup mechanism.
8. Do not publish extrapolated Boat cost, performance, or scale claims from a smoke test.
9. Stop the test immediately if more than two machines become active, an unexpected machine size appears, or cleanup cannot be confirmed.
10. Never expose `FLEET_PROVIDER=boat` through a public deployment or network-accessible dev server. Run real smoke tests locally on loopback only. Real mode refuses to start without `FLEET_OPERATOR_TOKEN` and explicit `FLEET_RUN_ID`, but this is still demo-grade single-operator protection, not multi-tenant auth.

## Evidence methodology

Evidence should support narrow claims. Do not use the demo to imply production readiness, measured Boat pricing, or real-world scale.

| Claim | Acceptable evidence | Not acceptable evidence |
| --- | --- | --- |
| Admission control works in the demo | Before, during, and after `/api/state` snapshots plus cap and queue counters | A screenshot with no timestamps or state transition history |
| TTL lifecycle works in the demo | Machine creation time, TTL value, and observed status transitions | A static tile labeled `stopped` |
| Runaway containment works in the demo | Event sequence, kill-switch reason, blocked-start count, and rogue machine transitions | The final blocked count alone |
| Real adapter smoke test passed | Redacted create, status, stop, and post-cleanup list evidence for 1-2 small VMs | A successful create response without cleanup proof |
| Cost behavior | Clearly labeled mock ledger output, or actual provider-observed cost from a specific real run | Mock ledger output presented as Boat pricing, or small-test cost extrapolated to production scale |

A good evidence packet includes the commit SHA, date and time, Node/npm versions, environment variable names only, redacted terminal transcripts, state snapshots, provider-side status evidence, and a final cleanup confirmation.

## Video shot list

1. Title card: FleetGuard, unofficial customer-side fleet operations demo for Boat sandboxes.
2. Architecture diagram: dashboard, orchestrator, provider boundary, mock provider today.
3. Safety card: scale demo is mock-only; real proof means 1-2 small VMs with short TTL.
4. Dashboard overview: metrics, machine ocean, job queue, audit ledger.
5. Normal fleet run: admission, rolling headroom, TTL transitions.
6. Broken CI loop simulation: 96-machine mock request, admission pacing, and velocity pressure.
7. Kill switch: trip reason, blocked starts, rogue machines moving to stopping.
8. Incident receipt: audit trail and modeled loss avoidance, clearly labeled as modeled.
9. Closing card: respectful Boat boundary, current limitations, and minimal real-test path.

## Roadmap

Near-term, before real integration:

- Exercise the implemented Boat `SandboxProvider` adapter in the minimal smoke path.
- Keep the real test capped at two small machines with short TTLs.

After the smoke proof:

- Persist jobs, machines, events, recovery obligations, and idempotency keys in a durable local store.
- Deepen inventory reconciliation beyond orphan stop discovery: recover job attribution, machine metadata, and externally mutated states.
- Add real authentication, authorization, tenant isolation, and operator audit identity beyond the single local token.
- Make policy limits configurable and versioned.
- Add provider-native quota, error, and cost ingestion where Boat exposes them.
- Expand automated contract tests for the provider boundary, including pagination, stop operations, and retry classification.

## Limitations

- Real Boat adapter exists but remains untested against the live API in this checkout.
- In-memory, single-process state; not suitable for multi-instance deployment.
- Demo-grade admission policy has not been formally verified under race, retry, or distributed execution conditions.
- No persistence after process restart or reset.
- No multi-user authentication, authorization, tenancy, or operator identity; the optional token is single-operator local protection only.
- No exactly-once semantics or durable queue. Create requests carry idempotency keys, but the demo does not persist them across process restart.
- Provider-state polling exists for tracked real machines. Run-label inventory reconciliation discovers unknown nonterminal sandboxes and requests stop, but it does not reconstruct durable jobs, machine metadata, or idempotency state.
- Cost and loss-avoidance figures in the scale demo are modeled simulation values, not measured Boat costs.
- The UI and API are demonstration surfaces, not hardened production interfaces.
- No production readiness is claimed.

## Repository map

```text
app/                  Next.js app entry and API routes
components/           Dashboard UI
lib/fleet/            Orchestrator, provider interface, mock and Boat providers, types
docs/                 Demo narration and real Boat test plan
test/                 Orchestrator lifecycle, idempotency, and kill-switch tests
```
