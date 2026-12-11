import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { FileFleetPersistence } from "../lib/fleet/file-persistence";
import type { FleetPersistedState } from "../lib/fleet/persistence";

test("server startup preserves restored real-provider state instead of resetting it", async (t) => {
  const originalCwd = process.cwd();
  const originalEnv = {
    FLEET_PROVIDER: process.env.FLEET_PROVIDER,
    BOAT_API_KEY: process.env.BOAT_API_KEY,
    FLEET_OPERATOR_TOKEN: process.env.FLEET_OPERATOR_TOKEN,
    FLEET_RUN_ID: process.env.FLEET_RUN_ID,
    NODE_ENV: process.env.NODE_ENV,
  };
  const directory = mkdtempSync(join(tmpdir(), "fleetguard-server-recovery-"));
  process.chdir(directory);

  const now = Date.now();
  const state: FleetPersistedState = {
    version: 1,
    savedAt: now,
    generation: 0,
    jobs: [{
      id: "job-restored",
      key: "restored-smoke",
      userId: "test-user",
      kind: "normal",
      status: "running",
      requestedMachines: 1,
      launchedMachines: 1,
      blockedMachines: 0,
      terminalMachines: 0,
      maxConcurrency: 1,
      costBudget: 1,
      ttlSeconds: 300,
      createdAt: now,
      updatedAt: now,
      note: "restored smoke",
    }],
    machines: [{
      id: "bx_restored",
      jobId: "job-restored",
      userId: "test-user",
      provider: "boat",
      size: "small",
      status: "running",
      createdAt: now,
      updatedAt: now,
      ttlSeconds: 300,
      runtimeSeconds: 10,
      costAccrued: 0,
      rogue: false,
    }],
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
      createAttemptsTotal: 1,
      providerAllocationsTotal: 1,
      stopRequestsTotal: 0,
      stopConfirmationsTotal: 0,
      ttlCompletionsTotal: 0,
    },
    resetCleanupActive: false,
    teardownActive: false,
  };
  new FileFleetPersistence(join(directory, ".fleetguard", "recovery.json")).save(state);

  process.env.FLEET_PROVIDER = "boat";
  process.env.BOAT_API_KEY = "test-key";
  process.env.FLEET_OPERATOR_TOKEN = "test-operator-token-16";
  process.env.FLEET_RUN_ID = "server-recovery-test";
  (process.env as Record<string, string | undefined>).NODE_ENV = "production";

  const globals = globalThis as { __fleetguard?: { stop(): void; wasRestored(): boolean; snapshot(): { machines: unknown[]; recovery: { restored: boolean } } }; __fleetguardVersion?: string; __fleetguardProcessLock?: { release(): void } };
  delete globals.__fleetguard;
  delete globals.__fleetguardVersion;

  t.after(() => {
    globals.__fleetguard?.stop();
    delete globals.__fleetguard;
    delete globals.__fleetguardVersion;
    globals.__fleetguardProcessLock?.release();
    delete globals.__fleetguardProcessLock;
    process.chdir(originalCwd);
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const { getFleet } = await import("../lib/fleet/server");
  const fleet = getFleet();

  assert.equal(fleet.wasRestored(), true);
  assert.equal(fleet.snapshot().recovery.restored, true);
  assert.equal(fleet.snapshot().machines.length, 1);
});
