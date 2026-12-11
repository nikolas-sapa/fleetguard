import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { FileFleetPersistence } from "../lib/fleet/file-persistence";
import { FleetOrchestrator } from "../lib/fleet/orchestrator";
import type { FleetPersistedState, FleetPersistenceAdapter } from "../lib/fleet/persistence";
import type { CreateMachineRequest, SandboxProvider } from "../lib/fleet/types";

async function waitFor(condition: () => boolean, message: string, timeoutMs = 5_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (condition()) return;
    await delay(50);
  }
  throw new Error(message);
}

class MemoryPersistence implements FleetPersistenceAdapter {
  state: FleetPersistedState | undefined;

  load() {
    return this.state;
  }

  save(state: FleetPersistedState) {
    this.state = structuredClone(state);
  }
}

class RecoveryBoatProvider implements SandboxProvider {
  kind = "boat" as const;
  createCalls = 0;
  stopCalls: string[] = [];
  states = new Map<string, string>();
  inventory: { id: string; state: string; labels?: Record<string, string> }[] = [];
  createHook: ((request: CreateMachineRequest) => Promise<{ externalId: string }>) | undefined;

  async create(request: CreateMachineRequest): Promise<{ externalId: string }> {
    this.createCalls += 1;
    if (this.createHook) return this.createHook(request);
    const externalId = `bx_recovery_${this.createCalls}`;
    this.states.set(externalId, "ready");
    return { externalId };
  }

  async stop(externalId: string): Promise<void> {
    this.stopCalls.push(externalId);
    this.states.set(externalId, "archived");
  }

  async status(externalId: string): Promise<{ state: string }> {
    return { state: this.states.get(externalId) ?? "provisioning" };
  }

  async listRunSandboxes() {
    return this.inventory;
  }
}

function recoveryConfig() {
  return {
    machineStartupMs: 20,
    machineStopMs: 20,
  };
}

function smokeJob() {
  return {
    key: "recovery-smoke",
    userId: "test-user",
    kind: "normal" as const,
    requestedMachines: 1,
    maxConcurrency: 1,
    costBudget: 1,
    ttlSeconds: 60,
    note: "recovery test",
  };
}

test("file persistence saves and reloads validated recovery state", () => {
  const directory = mkdtempSync(join(tmpdir(), "fleetguard-recovery-"));
  const file = join(directory, "recovery.json");
  const persistence = new FileFleetPersistence(file);
  const state: FleetPersistedState = {
    version: 1,
    savedAt: Date.now(),
    generation: 0,
    jobs: [],
    machines: [],
    events: [],
    startTimes: [],
    retryNotBefore: [],
    createAttempts: [],
    stopRequestedAt: [],
    inFlightCreates: [],
    killSwitch: { tripped: false, reason: null, trippedAt: null },
    counters: {
      blockedBeforeAdmissionTotal: 0,
      containmentRequestedTotal: 0,
      createAttemptsTotal: 0,
      providerAllocationsTotal: 0,
      stopRequestsTotal: 0,
      stopConfirmationsTotal: 0,
      ttlCompletionsTotal: 0,
    },
    resetCleanupActive: false,
    teardownActive: false,
  };

  persistence.save(state);

  assert.equal(persistence.load()?.savedAt, state.savedAt);
});

test("tracked machines and jobs restore without duplicate creates", async (t) => {
  const provider = new RecoveryBoatProvider();
  const persistence = new MemoryPersistence();
  const fleet = new FleetOrchestrator(provider, recoveryConfig(), persistence);
  t.after(() => fleet.stop());
  fleet.start();
  fleet.submitJob(smokeJob());

  await waitFor(() => fleet.snapshot().machines.length === 1, "machine was not allocated");
  await waitFor(() => persistence.state?.machines.length === 1, "machine was not persisted");
  fleet.stop();

  const recovered = new FleetOrchestrator(provider, recoveryConfig(), persistence);
  t.after(() => recovered.stop());
  recovered.start();

  const snapshot = recovered.snapshot();
  assert.equal(snapshot.recovery.restored, true);
  assert.equal(snapshot.recovery.persistenceEnabled, true);
  assert.equal(snapshot.machines.length, 1);
  assert.equal(snapshot.jobs.length, 1);
  await delay(500);
  assert.equal(provider.createCalls, 1, "recovery duplicated a create");
});

test("interrupted in-flight create restores as unknown and inventory identifies the outcome", async (t) => {
  const provider = new RecoveryBoatProvider();
  const persistence = new MemoryPersistence();
  provider.createHook = () => new Promise<{ externalId: string }>(() => {});
  const fleet = new FleetOrchestrator(provider, recoveryConfig(), persistence);
  t.after(() => fleet.stop());
  fleet.start();
  fleet.submitJob(smokeJob());

  await waitFor(() => persistence.state?.inFlightCreates.length === 1, "in-flight create was not persisted before provider invocation");
  const interrupted = persistence.state!.inFlightCreates[0];
  assert.ok(interrupted);
  fleet.stop();

  const recovered = new FleetOrchestrator(provider, recoveryConfig(), persistence);
  t.after(() => recovered.stop());
  assert.equal(recovered.snapshot().recovery.unknownCreateOutcomes, 1);
  assert.equal(recovered.snapshot().jobs[0]?.status, "failed");
  assert.equal(persistence.state?.inFlightCreates.length, 1, "unknown outcome was not preserved across recovery");

  provider.inventory = [{
    id: "bx_orphaned_create",
    state: "ready",
    labels: {
      "fleetguard.job-id": interrupted.jobId,
      "fleetguard.sequence": String(interrupted.sequence),
    },
  }];
  recovered.start();

  await waitFor(() => provider.stopCalls.includes("bx_orphaned_create"), "inventory outcome was not contained");
  await waitFor(() => recovered.snapshot().recovery.unknownCreateOutcomes === 0, "unknown outcome was not resolved");
  assert.ok(recovered.snapshot().events.some((event) => event.type === "machine.recovery_outcome_identified"));
  assert.equal(provider.createCalls, 1, "recovery duplicated an interrupted create");
});
