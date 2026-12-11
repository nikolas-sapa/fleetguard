import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { FleetOrchestrator } from "../lib/fleet/orchestrator";
import { MockProvider } from "../lib/fleet/mock-provider";
import type { CreateMachineRequest, SandboxProvider } from "../lib/fleet/types";

async function waitFor(condition: () => boolean, message: string, timeoutMs = 5_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (condition()) return;
    await delay(50);
  }
  throw new Error(message);
}

function createFastFleet() {
  const fleet = new FleetOrchestrator(new MockProvider(20, 20), {
    machineStartupMs: 20,
    machineStopMs: 20,
  });
  return fleet;
}

test("duplicate job submissions fold into the existing job", () => {
  const fleet = createFastFleet();
  const input = {
    key: "idempotent-job",
    userId: "test-user",
    kind: "normal" as const,
    requestedMachines: 1,
    maxConcurrency: 1,
    costBudget: 1,
    ttlSeconds: 60,
    note: "test",
  };

  const first = fleet.submitJob(input);
  const second = fleet.submitJob(input);

  assert.equal(first.id, second.id);
  assert.equal(fleet.snapshot().jobs.length, 1);
  assert.ok(fleet.snapshot().events.some((event) => event.type === "job.idempotent_reuse"));
});

test("ttl workers stop and jobs reach completed state", async (t) => {
  const fleet = createFastFleet();
  t.after(() => fleet.stop());
  fleet.start();
  fleet.submitJob({
    key: "ttl-job",
    userId: "test-user",
    kind: "normal",
    requestedMachines: 1,
    maxConcurrency: 1,
    costBudget: 1,
    ttlSeconds: 1,
    note: "ttl lifecycle test",
  });

  await waitFor(() => fleet.snapshot().metrics.activeMachines === 1, "worker was not admitted");
  await waitFor(() => fleet.snapshot().metrics.ttlCompletionsTotal === 1, "worker did not complete after ttl");
  await waitFor(() => fleet.snapshot().jobs[0]?.status === "completed", "job did not reconcile to completed");

  const snapshot = fleet.snapshot();
  assert.equal(snapshot.jobs[0]?.status, "completed");
  assert.equal(snapshot.machines[0]?.stopReason, "ttl");
  assert.ok(snapshot.metrics.costAccrued > 0);
});

test("chaos simulation trips kill switch and accounts for every requested machine", async (t) => {
  const fleet = createFastFleet();
  t.after(() => fleet.stop());
  fleet.start();
  fleet.submitChaosLoop();

  await waitFor(() => fleet.snapshot().killSwitch.tripped, "kill switch did not trip");
  await waitFor(() => fleet.snapshot().metrics.blockedBeforeAdmissionTotal === 89, "expected blocked-before-admission count was not reached");
  await waitFor(() => {
    const current = fleet.snapshot();
    const currentLaunched = current.jobs.reduce((sum, job) => sum + job.launchedMachines, 0);
    return currentLaunched > 0 && current.metrics.containmentRequestedTotal === currentLaunched;
  }, "admitted chaos machines were not all containment-requested");

  const snapshot = fleet.snapshot();
  const launched = snapshot.jobs.reduce((sum, job) => sum + job.launchedMachines, 0);
  const blocked = snapshot.jobs.reduce((sum, job) => sum + job.blockedMachines, 0);
  assert.equal(launched + blocked, 96);
  assert.ok(snapshot.jobs.every((job) => job.status === "killed"));
  assert.equal(snapshot.metrics.providerAllocationsTotal, launched);
  assert.equal(snapshot.metrics.createAttemptsTotal, launched);
  assert.equal(snapshot.metrics.containmentRequestedTotal, launched);
  assert.ok(snapshot.metrics.stopRequestsTotal >= launched);
  assert.ok(snapshot.metrics.projectedLossAvoided > 0);
});

test("chaos simulation is refused for non-mock providers", () => {
  class BoatLikeProvider implements SandboxProvider {
    kind = "boat" as const;
    createCalls = 0;

    async create(): Promise<{ externalId: string }> {
      this.createCalls += 1;
      return { externalId: "bx_test" };
    }

    async stop(): Promise<void> {}
  }

  const provider = new BoatLikeProvider();
  const fleet = new FleetOrchestrator(provider);
  fleet.submitChaosLoop();

  assert.equal(provider.createCalls, 0);
  assert.equal(fleet.snapshot().jobs.length, 0);
  assert.ok(fleet.snapshot().events.some((event) => event.type === "demo.chaos_refused"));
});

class ControlledBoatProvider implements SandboxProvider {
  kind = "boat" as const;
  sequence = 0;
  createRequests: CreateMachineRequest[] = [];
  stopCalls: string[] = [];
  states = new Map<string, string>();
  createHook: ((request: CreateMachineRequest) => Promise<{ externalId: string }>) | undefined;
  inventory: { id: string; state: string }[] = [];

  async create(request: CreateMachineRequest): Promise<{ externalId: string }> {
    this.createRequests.push(request);
    if (this.createHook) return this.createHook(request);
    this.sequence += 1;
    const externalId = `bx_test_${this.sequence}`;
    this.states.set(externalId, "provisioning");
    return { externalId };
  }

  async stop(externalId: string): Promise<void> {
    this.stopCalls.push(externalId);
  }

  async status(externalId: string): Promise<{ state: string }> {
    return { state: this.states.get(externalId) ?? "provisioning" };
  }

  async listRunSandboxes(): Promise<{ id: string; state: string }[]> {
    return this.inventory;
  }
}

function smokeJob(key: string) {
  return {
    key,
    userId: "test-user",
    kind: "normal" as const,
    requestedMachines: 1,
    maxConcurrency: 1,
    costBudget: 1,
    ttlSeconds: 60,
    note: "provider cleanup test",
  };
}

test("provider inventory reconciliation discovers and stops unknown run-labeled sandboxes", async (t) => {
  const provider = new ControlledBoatProvider();
  provider.inventory = [{ id: "bx_orphan", state: "ready" }];
  const fleet = new FleetOrchestrator(provider);
  t.after(() => fleet.stop());
  fleet.start();

  await waitFor(() => provider.stopCalls.includes("bx_orphan"), "inventory orphan stop was not requested");

  const snapshot = fleet.snapshot();
  assert.equal(snapshot.machines.find((machine) => machine.id === "bx_orphan")?.status, "stopping");
  assert.ok(snapshot.events.some((event) => event.type === "machine.inventory_orphan"));
});

test("reset keeps provider-backed machines visible until cleanup is confirmed", async (t) => {
  const provider = new ControlledBoatProvider();
  const fleet = new FleetOrchestrator(provider);
  t.after(() => fleet.stop());
  fleet.start();
  fleet.submitJob(smokeJob("reset-cleanup"));

  await waitFor(() => fleet.snapshot().machines.length === 1, "provider worker was not admitted");
  const machineId = fleet.snapshot().machines[0]?.id;
  assert.ok(machineId);

  fleet.reset();
  const duringCleanup = fleet.snapshot();
  assert.equal(duringCleanup.machines.length, 1);
  assert.equal(duringCleanup.machines[0]?.status, "stopping");
  assert.deepEqual(provider.stopCalls, [machineId]);
  assert.ok(duringCleanup.events.some((event) => event.type === "fleet.reset_cleanup"));

  provider.states.set(machineId, "archived");
  await waitFor(() => fleet.snapshot().machines.length === 0, "provider cleanup did not clear the reset machine ledger");
  assert.ok(fleet.snapshot().events.some((event) => event.type === "fleet.reset_cleanup_complete"));
});

test("allocation finishing after reset is tracked until stop is confirmed", async (t) => {
  const provider = new ControlledBoatProvider();
  let resolveCreate: ((value: { externalId: string }) => void) | undefined;
  provider.createHook = () => new Promise((resolve) => {
    resolveCreate = resolve;
  });
  const fleet = new FleetOrchestrator(provider);
  t.after(() => fleet.stop());
  fleet.start();
  fleet.submitJob(smokeJob("reset-inflight-create"));

  await waitFor(() => provider.createRequests.length === 1, "create was not requested");
  fleet.reset();
  resolveCreate?.({ externalId: "bx_deferred" });

  await waitFor(() => fleet.snapshot().machines.some((machine) => machine.id === "bx_deferred"), "post-reset allocation was not tracked");
  assert.equal(fleet.snapshot().machines[0]?.status, "stopping");
  assert.ok(provider.stopCalls.includes("bx_deferred"));

  provider.states.set("bx_deferred", "archived");
  await waitFor(() => fleet.snapshot().machines.length === 0, "post-reset allocation cleanup was not confirmed");
  assert.ok(fleet.snapshot().events.some((event) => event.type === "fleet.reset_cleanup_complete"));
});

test("explicit teardown stops admissions and running machines without erasing evidence", async (t) => {
  const fleet = createFastFleet();
  t.after(() => fleet.stop());
  fleet.start();
  fleet.submitNormalFleet();
  await waitFor(() => fleet.snapshot().machines.length > 0, "normal fleet did not allocate");

  fleet.teardown();
  fleet.submitNormalFleet();

  const snapshot = fleet.snapshot();
  assert.ok(snapshot.jobs.length > 0, "teardown erased job evidence");
  assert.ok(snapshot.jobs.every((job) => job.status === "blocked" || job.status === "completed"));
  assert.ok(snapshot.events.some((event) => event.type === "fleet.teardown"));
  assert.ok(snapshot.events.some((event) => event.type === "demo.normal_refused"));
  await waitFor(() => fleet.snapshot().metrics.stopConfirmationsTotal > 0, "teardown stop was not confirmed");
});

test("normal and chaos submissions are refused while kill switch is tripped", async (t) => {
  const fleet = createFastFleet();
  t.after(() => fleet.stop());
  fleet.start();
  fleet.submitChaosLoop();
  await waitFor(() => fleet.snapshot().killSwitch.tripped, "kill switch did not trip");
  const jobCount = fleet.snapshot().jobs.length;

  fleet.submitNormalFleet();
  fleet.submitChaosLoop();

  const snapshot = fleet.snapshot();
  assert.equal(snapshot.jobs.length, jobCount);
  assert.ok(snapshot.events.some((event) => event.type === "demo.normal_refused"));
  assert.ok(snapshot.events.some((event) => event.type === "demo.chaos_refused" && event.message.includes("already tripped")));
});

test("real smoke submissions fold into one bounded job", async (t) => {
  const provider = new ControlledBoatProvider();
  const fleet = new FleetOrchestrator(provider);
  t.after(() => fleet.stop());
  fleet.start();

  fleet.submitNormalFleet();
  fleet.submitNormalFleet();
  await waitFor(() => provider.createRequests.length === 1, "smoke machine was not requested");
  await delay(500);

  assert.equal(fleet.snapshot().jobs.length, 1);
  assert.equal(provider.createRequests.length, 1);
  assert.ok(fleet.snapshot().events.some((event) => event.type === "job.idempotent_reuse"));
});

test("permanent real-provider create failures dead-letter instead of retrying forever", async (t) => {
  const provider = new ControlledBoatProvider();
  provider.createHook = () => Promise.reject(Object.assign(new Error("machine class forbidden"), { status: 403, code: "trial_machine_class_not_allowed" }));
  const fleet = new FleetOrchestrator(provider);
  t.after(() => fleet.stop());
  fleet.start();
  fleet.submitJob(smokeJob("permanent-create-failure"));

  await waitFor(() => fleet.snapshot().jobs[0]?.status === "blocked", "job did not dead-letter after permanent create failure");
  await delay(700);

  assert.equal(provider.createRequests.length, 1);
  assert.equal(fleet.snapshot().jobs[0]?.blockedMachines, 1);
  assert.ok(fleet.snapshot().events.some((event) => event.type === "machine.create_deadletter"));
});

test("real-provider policy refuses invalid ttl before allocation", async (t) => {
  const provider = new ControlledBoatProvider();
  const fleet = new FleetOrchestrator(provider);
  t.after(() => fleet.stop());
  fleet.start();
  fleet.submitJob({ ...smokeJob("invalid-real-ttl"), ttlSeconds: 301 });

  await waitFor(() => fleet.snapshot().jobs[0]?.status === "blocked", "invalid real ttl was not blocked");
  await delay(300);

  assert.equal(provider.createRequests.length, 0);
  assert.ok(fleet.snapshot().events.some((event) => event.type === "machine.create_policy_refused"));
});

test("reset cleanup keeps post-reset machine evidence when pre-reset cleanup finishes", async (t) => {
  const fleet = createFastFleet();
  t.after(() => fleet.stop());
  fleet.start();
  fleet.submitJob({
    key: "pre-reset-job",
    userId: "test-user",
    kind: "normal",
    requestedMachines: 1,
    maxConcurrency: 1,
    costBudget: 1,
    ttlSeconds: 600,
    note: "pre-reset machine",
  });

  await waitFor(() => fleet.snapshot().metrics.activeMachines === 1, "pre-reset worker was not admitted");
  const preResetMachineId = fleet.snapshot().machines[0]?.id;
  assert.ok(preResetMachineId);

  fleet.reset();
  fleet.submitJob({
    key: "post-reset-job",
    userId: "test-user",
    kind: "normal",
    requestedMachines: 1,
    maxConcurrency: 1,
    costBudget: 1,
    ttlSeconds: 600,
    note: "post-reset machine",
  });

  await waitFor(() => fleet.snapshot().machines.some((machine) => machine.jobId !== undefined && machine.id !== preResetMachineId), "post-reset worker was not admitted");
  await waitFor(() => !fleet.snapshot().machines.some((machine) => machine.id === preResetMachineId), "pre-reset machine did not finish cleanup");

  const surviving = fleet.snapshot().machines;
  assert.equal(surviving.length, 1);
  assert.notEqual(surviving[0]?.id, preResetMachineId);
});

test("reset preserves the original stop reason for machines already stopping", async (t) => {
  const fleet = createFastFleet();
  t.after(() => fleet.stop());
  fleet.start();
  fleet.submitJob({
    key: "ttl-then-reset-job",
    userId: "test-user",
    kind: "normal",
    requestedMachines: 1,
    maxConcurrency: 1,
    costBudget: 1,
    ttlSeconds: 1,
    note: "ttl stop reason test",
  });

  await waitFor(() => fleet.snapshot().machines[0]?.status === "stopping", "worker did not enter stopping after ttl");
  fleet.reset();

  const machine = fleet.snapshot().machines[0];
  assert.equal(machine?.stopReason, "ttl");
});
