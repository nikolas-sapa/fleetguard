# Boat smoke evidence, 2026-12-11

Status: **passed for one narrow authenticated lifecycle**.

This evidence proves only that the implemented Boat adapter could authenticate, read inventory, create one small sandbox, request stop, observe the terminal `archived` state, and verify run-label cleanup. It does not prove scale behavior, chaos safety, performance, cost efficiency, production readiness, or Boat endorsement.

## Run identity

- Run id: `fleetguard-smoke-20261211-113614`
- Sandbox id: `bx_jbhkhgex`
- Size: `small`
- TTL: 120 seconds
- Chaos/load/scale/quota probing: none
- Credential handling: API key entered locally in the terminal, never committed or pasted into the repository

## Redacted terminal evidence

```text
boat smoke: run fleetguard-smoke-20261211-113614, one small sandbox, ttl 120s, no chaos/load/scale
preflight: pass
  ok inventory_read: provider inventory read succeeded with limit=1
  ok run_label_filter: unique-run inventory filter succeeded, 1 existing allocations matched
verify-only sandbox bx_jbhkhgex state: archived
cleanup verification: pass · provider inventory confirms 1 run-labeled sandboxes are terminal
{
  "startedAt": "2026-12-11T10:53:11.287Z",
  "finishedAt": "2026-12-11T10:53:12.031Z",
  "runId": "fleetguard-smoke-20261211-113614",
  "sandboxId": "bx_jbhkhgex",
  "state": "archived",
  "cleanupOk": true,
  "verifyOnly": true
}
```

## Lifecycle note

The original smoke run reached:

```text
create: accepted sandbox bx_jbhkhgex
state before stop: idle
stop: requested
state after stop: archiving
```

The first harness window expired while Boat was still archiving the sandbox disk. A later verify-only run confirmed the terminal `archived` state and inventory cleanup without creating another sandbox. The harness now allows a longer archiving window.
