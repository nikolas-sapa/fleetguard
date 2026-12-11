# Real Boat Integration Test Plan

Status: blocked, not ready for live execution. A real `SandboxProvider` adapter exists in `lib/fleet/boat-provider.ts`, and the control plane now has read-only preflight, explicit teardown, unique-run labels, cleanup verification, and single-operator token enforcement. It still has not been exercised against the live Boat API in this checkout. Do not use real credentials through the orchestrator until cancellation/persistence/restart recovery, durable job/idempotency recovery, human review, and contract-test gates in this plan are closed.

The application remains mock-only by default. Real mode requires explicit `FLEET_PROVIDER=boat`, `BOAT_API_KEY`, `FLEET_OPERATOR_TOKEN`, and a fresh explicit `FLEET_RUN_ID`. In real mode FleetGuard applies tighter trial-safe policy constants: maximum 2 concurrent machines, 2 starts per minute, per-job cap 2, and chaos simulation refusal.

This is a minimal integration proof. It is not a scale test, load test, quota probe, performance benchmark, or production readiness assessment.

## Objective

Prove only the narrow adapter path:

1. Authenticate with Boat through the adapter.
2. Create one small VM with a short TTL.
3. Observe provider and FleetGuard lifecycle state.
4. Stop the VM explicitly.
5. Confirm provider-side cleanup.
6. Optionally repeat with exactly two concurrent small VMs to confirm the maximum concurrency 2 configuration.

No other claims are in scope.

## Fixed guardrails

| Guardrail | Requirement |
| --- | --- |
| Machine count | No more than two machines created in any run. Never more than two active machines. |
| Machine size | Use `small`. Use `default` only if `small` is unavailable and the operator explicitly approves the substitution before starting. |
| TTL | Use the shortest TTL supported by the adapter. Target 120 seconds. Hard maximum 300 seconds. |
| Concurrency | FleetGuard maximum concurrency must be 2 or lower. |
| Test type | Smoke test only. No scale, load, burst, chaos, retry-storm, or quota-discovery testing. |
| Cleanup | Explicit stop first. TTL is only a backstop. |
| Evidence | Capture before, during, and after state. Redact secrets and account identifiers. |
| Cost | Record only directly observed provider cost or runtime data if available. Do not extrapolate. |

If any guardrail cannot be enforced, do not run the test. The TTL and concurrency values here are FleetGuard test constraints, not Boat recommendations.

## Preconditions

Complete every item before creating any real machine.

- [ ] Real adapter implementation is present and reviewed.
- [ ] Adapter implements create, stop, and provider status or list lookup.
- [ ] Adapter failure paths do not retry in an unbounded loop.
- [ ] The scale-demo policy constants have been replaced or explicitly overridden for the real test.
- [ ] FleetGuard per-job concurrency is configured at 2 or lower.
- [ ] FleetGuard global machine ceiling is configured at 2 or lower for this test.
- [ ] Rolling starts are limited to no more than 2 per minute for this test.
- [ ] TTL is set explicitly on every create request.
- [ ] Test machine naming or tagging includes a unique run identifier.
- [ ] Boat API endpoints and request shapes are taken from official Boat documentation or SDK references. Do not guess endpoints.
- [ ] `BOAT_API_KEY` is present in the local environment. Record only that the variable exists, never its value.
- [ ] `BOAT_API_BASE` is either unset or intentionally set. Record only whether it is set, never sensitive endpoint details if they are private.
- [ ] Credentials are dedicated test credentials with the least privilege Boat supports.
- [ ] Operator knows how to stop or delete a machine through Boat independently of FleetGuard.
- [ ] Operator has provider console or API access for cleanup verification.
- [ ] A human-approved cost ceiling has been written into the local test notes.
- [ ] A rollback owner and test timestamp are recorded.
- [ ] Mock-provider rehearsal of the same sequence has passed immediately before the real test.

## Evidence packet setup

Create a local evidence directory outside the public repository or in a private evidence store. Do not commit raw provider responses.

Recommended structure:

```text
evidence/YYYY-MM-DD-real-boat-smoke/
  00-context.txt
  01-preflight-provider-state.txt
  02-test-run-transcript.txt
  03-fleetguard-state-before.json
  04-fleetguard-state-during.json
  05-fleetguard-state-after.json
  06-provider-state-during.txt
  07-provider-state-after-cleanup.txt
  08-cost-or-runtime-observation.txt
  09-cleanup-attestation.txt
```

Capture context without secrets:

```bash
git rev-parse HEAD
node --version
npm --version
date -u
env | awk -F= '/^BOAT_/ { print $1 }'
```

Record the adapter version or commit, the configured TTL, machine size, maximum concurrency, and the unique test run identifier.

Exact local capture sequence:

```bash
EVIDENCE_DIR="${EVIDENCE_DIR:?set EVIDENCE_DIR to a private directory outside the repository}"
mkdir -p "$EVIDENCE_DIR"
{
  git rev-parse HEAD
  node --version
  npm --version
  date -u
  env | awk -F= '/^BOAT_/ { print $1 }'
} > "$EVIDENCE_DIR/00-context.txt"
curl -sS http://localhost:3000/api/state > "$EVIDENCE_DIR/03-fleetguard-state-before.json"
```

Use the same evidence directory for every subsequent file. Redact before sharing or publishing anything.

## Test 0: preflight, no machine creation

Purpose: prove the adapter can authenticate or read provider state without allocating resources. If Boat does not support a read-only authentication or list operation, mark this as unavailable and continue only after explicit operator approval.

Checklist:

- [ ] Record initial provider-side machine list or status view.
- [ ] Confirm no pre-existing machines match the test run identifier.
- [ ] Run the adapter read-only preflight if available.
- [ ] Confirm authentication failure is distinguishable from endpoint or permission failure.
- [ ] Confirm no machine was created.
- [ ] Save redacted output in `01-preflight-provider-state.txt`.

Abort if authentication fails, permissions are unclear, or pre-existing test-tagged resources are present.

## Test 1: single small VM lifecycle

Purpose: prove the minimum real integration path.

Exact sequence:

1. Record UTC start time.
2. Configure FleetGuard for:
   - machine size: `small` unless the approved substitution rule applies,
   - TTL: target 120 seconds, never above 300 seconds,
   - maximum concurrency: 1 for this test case,
   - unique test run identifier in the machine name or tags.
3. Submit demand for exactly one machine.
4. Capture the FleetGuard admission decision and job ID.
5. Capture the provider machine ID immediately after create. Redact only sensitive account fields, not lifecycle fields.
6. Poll provider state until the machine reaches the expected active state or the adapter reports failure.
7. Confirm FleetGuard machine state and provider machine state describe the same lifecycle progression.
8. Record elapsed create time as an observation for this single run only. Do not generalize it.
9. Explicitly call stop through FleetGuard or the adapter.
10. Capture the stop request result.
11. Poll provider state until the machine is stopped, deleted, or absent according to Boat semantics.
12. Confirm the machine no longer appears as active in the provider-side list or status view.
13. Capture final `/api/state` output.
14. Record UTC end time and total runtime.

Pass criteria:

- Exactly one machine was created.
- Machine size and TTL matched the approved configuration.
- No second machine was created.
- Explicit stop completed.
- Provider-side state confirmed cleanup.
- FleetGuard terminal state matched provider terminal state.
- Evidence packet contains before, during, and after records.

Fail the test if cleanup cannot be confirmed, even if create and stop appeared successful locally.

## Test 2: optional two-machine concurrency check

Run this only after Test 1 passes and all Test 1 resources are confirmed cleaned up.

Purpose: confirm that the configured cap permits no more than two concurrent small machines. This is not a scale test.

Exact sequence:

1. Record a new UTC start time and run identifier.
2. Configure maximum concurrency to exactly 2.
3. Submit demand for exactly two machines. Do not over-request in the real test.
4. Observe that at most two provider machines exist at any time.
5. Confirm both machines are small, or use the approved default substitution documented before the test.
6. Confirm both machines carry the short TTL.
7. Explicitly stop both machines.
8. Confirm provider-side cleanup for both machine IDs.
9. Capture final provider list or status output and FleetGuard state.

Pass criteria:

- No more than two machines existed concurrently.
- Both machines matched approved size and TTL settings.
- Both machine IDs were explicitly stopped.
- Provider-side cleanup was confirmed for both.
- No additional machine appeared during or after the stop transitions.

If the goal is to prove blocking behavior under excess demand, keep that evidence in the mock demo. Do not use real Boat resources for burst or over-request validation.

## Abort criteria

Stop immediately and move to cleanup if any condition occurs:

- More than two machines are active or visible in provider state.
- A machine larger than `small` appears without prior written approval for `default`.
- TTL is missing or exceeds the approved maximum.
- Adapter retries appear unbounded or begin repeating create calls.
- FleetGuard and provider state diverge materially.
- Stop calls fail or return ambiguous results.
- Provider authentication or permission behavior is unexpected.
- The operator cannot access provider-side cleanup verification.
- Actual or projected cost exceeds the human-approved ceiling.
- Any secret is written to logs, screenshots, terminal transcripts, or committed files.

## Exact cleanup procedure

Cleanup is part of the test. A test is not complete, and cannot be marked passed, until this sequence finishes.

1. Stop the test input or admission path so no new create calls can be issued.
2. Build the machine inventory from the evidence packet: every provider machine ID created during the run. Use one row per machine and do not proceed with missing fields.

   | machine ID | create confirmed UTC | stop requested UTC | terminal provider state | zero-active verified UTC |
   | --- | --- | --- | --- | --- |

3. Explicitly call stop for each machine ID.
4. Record each stop response or error.
5. Poll provider state for each machine ID until it is stopped, deleted, or absent according to Boat semantics.
6. Run a provider-side list or status query filtered by the unique test run identifier.
7. Confirm zero active test machines remain.
8. If tagging or filtering is unavailable, inspect the full provider machine list manually and record why the result is trustworthy.
9. Capture final provider evidence in `07-provider-state-after-cleanup.txt`.
10. Capture final FleetGuard `/api/state` in `05-fleetguard-state-after.json`.
11. Remove local credential material from the shell or local environment after evidence capture.
12. Revoke or rotate the dedicated test credential if it is no longer needed.
13. Write `09-cleanup-attestation.txt` with:
    - operator name or initials,
    - UTC completion time,
    - machine IDs created,
    - machine IDs confirmed cleaned,
    - final provider state,
    - unresolved exceptions, if any.

If any machine cannot be stopped or confirmed absent, keep polling and escalating. Do not mark the test passed. Do not run another real test until the exception is resolved.

## Evidence capture rules

Capture enough evidence to support narrow claims, but redact aggressively.

Required:

- [ ] Commit SHA and test date.
- [ ] Adapter version or implementation identifier.
- [ ] Environment variable names present, never values.
- [ ] Machine size, TTL, and concurrency configuration.
- [ ] Unique test run identifier.
- [ ] FleetGuard state before, during, and after.
- [ ] Provider state before, during, and after.
- [ ] Explicit stop evidence for every created machine.
- [ ] Final provider-side zero-active confirmation.
- [ ] Terminal transcript with secrets, tokens, cookies, and authorization headers redacted.

Optional:

- Provider console screenshots with account identifiers redacted.
- Directly observed runtime or cost shown by Boat for the specific run.
- Adapter request and response logs with secrets removed.

Evidence language rules:

- Say “observed in this smoke test,” not “Boat performs at.”
- Say “mock-modeled cost,” not “Boat cost,” when referring to the demo ledger.
- Do not annualize, extrapolate, or compare cost from a two-machine smoke test.
- Do not claim production readiness from this test.

## Final report template

```text
Test date UTC:
Commit SHA:
Operator:
Adapter version:
Run identifier:
Machine size:
TTL seconds:
Maximum concurrency:
Machines requested:
Machines created:
Peak active machines:
Create observed: yes/no
Stop observed: yes/no
Provider cleanup confirmed: yes/no
Unexpected resources created: yes/no
Secrets exposed in evidence: yes/no
Directly observed runtime:
Directly observed cost, if shown by provider:
Result: pass/fail/inconclusive
Exceptions:
Evidence location:
```

A pass means only this: the reviewed adapter completed a minimal authenticated lifecycle for at most two short-lived machines of the approved size, and cleanup was verified. It does not imply scale, cost efficiency, production readiness, or Boat endorsement.
