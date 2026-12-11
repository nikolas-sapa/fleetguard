# FleetGuard Operations Reference

This document carries the detailed operator contract. The README is the public landing page; this file is the manual.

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
- `recovery`: persistence and restart-recovery status.
- `metrics`: active, queued, create-attempt, provider-allocation, blocked-before-admission, containment-request, stop-request/confirmation, TTL-completion, provider-failure, start-rate, cost, and modeled loss-avoidance counters.
- `jobs`: job admission and lifecycle state.
- `machines`: machine lifecycle state, TTL, size, provider, and mock cost accrual.
- `events`: newest-first audit-style operational events.

The route is request-time dynamic and sends `cache-control: no-store`.

### `POST /api/action`

Runs one control action. `normal`, `chaos`, `teardown`, and `reset` return the updated `FleetSnapshot`; `preflight` and `verify_cleanup` return safety-check report objects.

```bash
curl -X POST http://localhost:3000/api/action \
  -H 'Content-Type: application/json' \
  -d '{"action":"normal"}'
```

| Action | Effect |
| --- | --- |
| `normal` | Mock mode: submits four bounded demo jobs with explicit TTLs, six requested small machines in total. boat mode: submits one small smoke worker with a 120-second TTL; duplicate submission folding is in-memory/process-local only. |
| `chaos` | Submits 24 simulated broken-loop jobs, 96 requested machines in total. Mock provider only. |
| `teardown` | Stops nonterminal machines and refuses further admissions without erasing job, event, or machine evidence. Clear the ledger with `reset` only after reviewing teardown evidence. |
| `reset` | Clears jobs, counters, kill-switch state, teardown state, and events. Provider-backed machines remain visible while stop and terminal cleanup are confirmed, then the machine ledger clears. |
| `preflight` | boat mode only: performs read-only inventory and unique-run label-filter checks. No machine is created. |
| `verify_cleanup` | boat mode only: lists sandboxes carrying the current `fleetguard.run-id` label and fails if any are not `archived` or `cancelled`. |

Unknown actions return HTTP 400. Non-JSON mutation attempts return HTTP 415, cross-origin browser mutations are rejected, and mutation calls return HTTP 401 when `FLEET_OPERATOR_TOKEN` is configured without a matching bearer or `x-fleetguard-token` header.

## Trust boundary

`GET /api/state` is unauthenticated and can expose demo machine IDs, job keys, and event metadata. Mutation actions accept one local operator token through bearer auth or `x-fleetguard-token`. This is loopback-only demo protection, not multi-user authentication, authorization, tenant isolation, or attributed audit identity. The packaged `dev` and `start` scripts bind to `127.0.0.1`; do not override that binding in real mode.

## Real boat adapter boundary

A real REST adapter is implemented in `lib/fleet/boat-provider.ts`. It uses explicit credential injection, boat idempotency keys for sandbox creation, bounded logical create retry, create and stop calls, typed HTTP error metadata, a concrete `status()` helper, and a fail-closed `listSandboxes()` parsing helper. New sandboxes default to boat `noEnv: true` so account secrets are not injected unless the operator explicitly changes adapter configuration.

FleetGuard polls provider status for real machines in starting or stopping states, retries failed stop operations with `force` only after boat reports that stop operation failed, labels allocations with an explicit unique run id, and implements read-only preflight plus cleanup-verification actions. Continuous run-label inventory reconciliation discovers unknown nonterminal sandboxes and requests stop.

Reserved environment variable names:

| Variable | Required for real adapter | Purpose |
| --- | --- | --- |
| `FLEET_PROVIDER` | Yes | Must be `boat` to leave mock mode. Any other value keeps the mock provider. |
| `BOAT_API_KEY` | Yes | Credential used by the boat adapter. Never commit or print the value. |
| `BOAT_API_BASE` | No | Optional API base URL override. Omit it to use the adapter default. |
| `FLEET_OPERATOR_TOKEN` | Yes | Local operator token, at least 16 characters. Required before real mode starts; send it as `x-fleetguard-token` or bearer auth for mutations. |
| `FLEET_RUN_ID` | Yes | Explicit unique run identifier used in the `fleetguard.run-id` label. Do not change it until cleanup for that run is verified. |

`BOAT_API_KEY` and `BOAT_API_BASE` are read only when `FLEET_PROVIDER=boat`. Without that explicit opt-in, the application remains mock-only. Do not interpret the adapter's presence as proof that a real integration test has passed.

Before any real adapter test, follow [real-boat-test-plan.md](real-boat-test-plan.md).

## Durable local recovery

Real-provider mode persists control-plane state to `.fleetguard/recovery.json`, which is intentionally gitignored. The store is a versioned atomic JSON snapshot, written through a temporary file and rename. It is designed for a single local operator process, not multi-instance coordination.

Persisted state includes:

- jobs and machine records,
- audit-style operational events,
- admission pacing state,
- stop-request timestamps,
- bounded retry metadata,
- kill-switch and teardown state,
- reset-cleanup obligations,
- in-flight create records with idempotency keys.

A create is recorded before the provider request is invoked. If the process exits while that request is in flight, restart recovery does not retry it blindly. The job is conservatively marked `failed`, admissions remain frozen through recovery teardown, and the unknown create outcome stays visible. FleetGuard then uses run-labeled provider inventory plus boat `fleetguard.job-id` and `fleetguard.sequence` labels to identify the allocation, place it in the visible machine ledger, and request stop.

Recovery is intentionally conservative. It does not resume creating demand after a restart. Operator review and reset are required before normal admissions continue.

Remaining boundaries:

- single-process local recovery only; do not run multiple real-mode FleetGuard processes against the same recovery file,
- use production `next start` for real smoke tests, not hot-reloading development mode,
- offline runtime and cost accrual are not reconstructed precisely,
- unknown create outcomes cannot be proven absent solely from local state; provider inventory remains authoritative,
- run-label reconciliation covers the active `FLEET_RUN_ID`; do not rotate that id until cleanup is verified.

## Safety rules

1. Use the mock provider for scale, chaos, UI development, and rehearsal.
2. Never run the broken CI loop simulation against real infrastructure.
3. A real boat smoke proof uses only 1-2 small VMs, short TTLs, and maximum concurrency 2.
4. Do not run load tests, scale tests, quota probes, or burst tests against boat.
5. Use dedicated test credentials. Redact keys, headers, and account identifiers in captured evidence.
6. Verify cleanup through both adapter stop calls and a provider-side list or status check.
7. Treat TTL as a backstop, not as the primary cleanup mechanism.
8. Do not publish extrapolated boat cost, performance, or scale claims from a smoke test.
9. Stop the test immediately if more than two machines become active, an unexpected machine size appears, or cleanup cannot be confirmed.
10. Never expose `FLEET_PROVIDER=boat` through a public deployment or network-accessible dev server. Run real smoke tests locally on loopback only. Real mode refuses to start without `FLEET_OPERATOR_TOKEN` and explicit `FLEET_RUN_ID`, but this is still demo-grade single-operator protection, not multi-tenant auth.

## Evidence methodology

Evidence should support narrow claims. Do not use the demo to imply production readiness, measured boat pricing, or real-world scale.

| Claim | Acceptable evidence | Not acceptable evidence |
| --- | --- | --- |
| Admission control works in the demo | Before, during, and after `/api/state` snapshots plus cap and queue counters | A screenshot with no timestamps or state transition history |
| TTL lifecycle works in the demo | Machine creation time, TTL value, and observed status transitions | A static tile labeled `stopped` |
| Runaway containment works in the demo | Event sequence, kill-switch reason, blocked-create-request count, and rogue machine transitions | The final blocked count alone |
| Real adapter smoke test passed | Redacted create, status, stop, and post-cleanup list evidence for 1-2 small VMs | A successful create response without cleanup proof |
| Cost behavior | Clearly labeled mock ledger output, or actual provider-observed cost from a specific real run | Mock ledger output presented as boat pricing, or small-test cost extrapolated to production scale |

A good evidence packet includes the commit SHA, date and time, Node/npm versions, environment variable names only, redacted terminal transcripts, state snapshots, provider-side status evidence, and a final cleanup confirmation.

## Current limitations

- Real boat adapter exists but remains untested against the live API in this checkout.
- Real-provider recovery is durable for one local process, but not distributed, multi-instance, or hot-reload safe.
- Demo-grade admission policy has not been formally verified under race, retry, or distributed execution conditions.
- No multi-user authentication, authorization, tenancy, or operator identity; the optional token is single-operator local protection only.
- Create cancellation is not implemented; interrupted creates are handled conservatively through persisted outcomes and provider inventory containment.
- No exactly-once provider allocation semantics are claimed. Create requests carry idempotency keys, restart recovery avoids blind retry, and inventory reconciliation contains unknown allocations.
- Provider-state polling exists for tracked real machines. Run-label inventory reconciliation discovers unknown nonterminal sandboxes and requests stop, but it does not reconstruct externally mutated machine metadata.
- Cost and loss-avoidance figures in the scale demo are modeled simulation values, not measured boat costs.
- The UI and API are demonstration surfaces, not hardened production interfaces.
- No production readiness is claimed.
