import type { CreateMachineRequest, FleetConfig, FleetEvent, FleetSnapshot, Job, Machine, SandboxProvider } from "./types";
import type { FleetPersistedState, FleetPersistenceAdapter, InFlightCreateRecord } from "./persistence";

const TICK_SECONDS = 0.2;

const SIZE_RATE_PER_SECOND: Record<string, number> = {
  small: 0.018 / 3600,
  default: 0.036 / 3600,
};

const DEFAULT_CONFIG: FleetConfig = {
  maxConcurrentMachines: 10,
  startsPerMinute: 12,
  perJobMachineCap: 4,
  maxAdmissionsPerTick: 1,
  abnormalWindowMs: 8_000,
  abnormalStartThreshold: 7,
  machineStartupMs: 800,
  machineStopMs: 1_400,
  assumedLossSeconds: 600,
};

function id(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}

function retryAfterSeconds(error: unknown) {
  if (typeof error !== "object" || error === null || !("retryAfterSeconds" in error)) return undefined;
  const value = (error as { retryAfterSeconds?: unknown }).retryAfterSeconds;
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : undefined;
}

function errorStatus(error: unknown) {
  if (typeof error !== "object" || error === null || !("status" in error)) return undefined;
  const value = (error as { status?: unknown }).status;
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function errorCode(error: unknown) {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  const value = (error as { code?: unknown }).code;
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function permanentCreateError(error: unknown) {
  const status = errorStatus(error);
  const code = errorCode(error);
  if (status === undefined) return false;
  if (status === 429) return code === "trial_compute_limit_reached" || code === "member_limit_reached" || code === "limit_reached";
  if (status === 409 && code === "idempotency_in_progress") return false;
  return status >= 400 && status < 500;
}

export class FleetOrchestrator {
  private machines = new Map<string, Machine>();
  private jobs = new Map<string, Job>();
  private events: FleetEvent[] = [];
  private startTimes: number[] = [];
  private pendingCreates = new Map<string, number>();
  private retryNotBefore = new Map<string, number>();
  private createAttempts = new Map<string, number>();
  private statusPolls = new Map<string, number>();
  private statusInFlight = new Set<string>();
  private inFlightCreates = new Map<string, InFlightCreateRecord>();
  private unknownCreateOutcomes = new Map<string, InFlightCreateRecord>();
  private inventoryPollAt = 0;
  private inventoryInFlight = false;
  private killTripped = false;
  private killReason: string | null = null;
  private killTrippedAt: number | null = null;
  private blockedBeforeAdmissionTotal = 0;
  private containmentRequestedTotal = 0;
  private createAttemptsTotal = 0;
  private providerAllocationsTotal = 0;
  private stopRequestsTotal = 0;
  private stopConfirmationsTotal = 0;
  private ttlCompletionsTotal = 0;
  private generation = 0;
  private resetCleanupActive = false;
  private resetCleanupIds = new Set<string>();
  private teardownActive = false;
  private stopRequestedAt = new Map<string, number>();
  private timer: NodeJS.Timeout | null = null;
  private restoredAt: number | null = null;
  private persistenceDirty = false;
  private persistenceFailed = false;
  private lastPersistedAt = 0;

  private config: FleetConfig;

  constructor(
    private provider: SandboxProvider,
    config: Partial<FleetConfig> = {},
    private persistence?: FleetPersistenceAdapter,
  ) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    const persisted = this.persistence?.load();
    if (persisted) this.restore(persisted);
  }


  private restore(state: FleetPersistedState) {
    const now = Date.now();
    this.generation = state.generation;
    this.jobs = new Map(state.jobs.map((job) => [job.id, { ...job }]));
    this.machines = new Map(state.machines.map((machine) => [machine.id, { ...machine }]));
    this.events = state.events.slice(0, 120);
    this.startTimes = state.startTimes.filter((ts) => now - ts < 60_000);
    this.retryNotBefore = new Map(state.retryNotBefore);
    this.createAttempts = new Map(state.createAttempts);
    this.stopRequestedAt = new Map(state.stopRequestedAt);
    this.killTripped = state.killSwitch.tripped;
    this.killReason = state.killSwitch.reason;
    this.killTrippedAt = state.killSwitch.trippedAt;
    this.blockedBeforeAdmissionTotal = state.counters.blockedBeforeAdmissionTotal;
    this.containmentRequestedTotal = state.counters.containmentRequestedTotal;
    this.createAttemptsTotal = state.counters.createAttemptsTotal;
    this.providerAllocationsTotal = state.counters.providerAllocationsTotal;
    this.stopRequestsTotal = state.counters.stopRequestsTotal;
    this.stopConfirmationsTotal = state.counters.stopConfirmationsTotal;
    this.ttlCompletionsTotal = state.counters.ttlCompletionsTotal;
    this.resetCleanupActive = state.resetCleanupActive;

    for (const record of state.inFlightCreates) {
      this.unknownCreateOutcomes.set(record.attemptKey, record);
    }

    for (const job of this.jobs.values()) {
      const terminal = job.status === "completed" || job.status === "failed" || job.status === "blocked" || job.status === "killed";
      if (!terminal && job.launchedMachines < job.requestedMachines) {
        job.status = "failed";
        job.updatedAt = now;
      }
    }

    const hasOpenWork = state.inFlightCreates.length > 0
      || [...this.machines.values()].some((machine) => machine.status !== "stopped" && machine.status !== "failed")
      || [...this.jobs.values()].some((job) => job.status === "queued" || job.status === "admitting" || job.status === "running");
    this.teardownActive = state.teardownActive || hasOpenWork;
    this.restoredAt = now;
    this.emit("warn", "fleet.recovery_restored", `Durable recovery restored ${state.jobs.length} jobs and ${state.machines.length} machines. Admissions remain frozen while recovery state is reconciled.`);
    if (state.inFlightCreates.length > 0) {
      this.emit("critical", "machine.create_outcome_unknown", `${state.inFlightCreates.length} persisted create operation(s) were in flight during interruption. Run inventory reconciliation will contain any matching allocation.`);
    }
    this.inventoryPollAt = 0;
    this.persistenceDirty = true;
    this.persistState(true);
  }

  private persistState(force = false) {
    if (!this.persistence) return;
    const now = Date.now();
    if (!force && (!this.persistenceDirty || now - this.lastPersistedAt < 500)) return;
    try {
      this.persistence.save({
        version: 1,
        savedAt: now,
        generation: this.generation,
        jobs: [...this.jobs.values()],
        machines: [...this.machines.values()],
        events: this.events,
        startTimes: this.startTimes,
        retryNotBefore: [...this.retryNotBefore.entries()],
        createAttempts: [...this.createAttempts.entries()],
        stopRequestedAt: [...this.stopRequestedAt.entries()],
        inFlightCreates: [...this.inFlightCreates.values(), ...this.unknownCreateOutcomes.values()],
        killSwitch: {
          tripped: this.killTripped,
          reason: this.killReason,
          trippedAt: this.killTrippedAt,
        },
        counters: {
          blockedBeforeAdmissionTotal: this.blockedBeforeAdmissionTotal,
          containmentRequestedTotal: this.containmentRequestedTotal,
          createAttemptsTotal: this.createAttemptsTotal,
          providerAllocationsTotal: this.providerAllocationsTotal,
          stopRequestsTotal: this.stopRequestsTotal,
          stopConfirmationsTotal: this.stopConfirmationsTotal,
          ttlCompletionsTotal: this.ttlCompletionsTotal,
        },
        resetCleanupActive: this.resetCleanupActive,
        teardownActive: this.teardownActive,
      });
      this.persistenceDirty = false;
      this.lastPersistedAt = now;
    } catch (error) {
      if (!this.persistenceFailed) {
        this.persistenceFailed = true;
        this.emit("critical", "fleet.persistence_failed", `Durable recovery write failed: ${error instanceof Error ? error.message : "unknown error"}.`);
      }
    }
  }

  providerForSafetyChecks(): SandboxProvider {
    return this.provider;
  }

  wasRestored() {
    return this.restoredAt !== null;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.tick();
    }, TICK_SECONDS * 1000);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  reset() {
    this.generation += 1;
    let providerCleanupRequired = false;
    for (const machine of this.machines.values()) {
      if (machine.status === "stopped" || machine.status === "failed") continue;
      if (machine.status !== "stopping") {
        machine.status = "stopping";
        machine.stopReason = "reset";
        machine.updatedAt = Date.now();
        this.sendStop(machine);
      }
      if (this.provider.status) providerCleanupRequired = true;
    }
    this.resetCleanupIds = new Set(this.machines.keys());

    if (!providerCleanupRequired) {
      this.machines.clear();
      this.stopRequestedAt.clear();
    }
    this.jobs.clear();
    this.events = [];
    this.startTimes = [];
    this.pendingCreates.clear();
    this.retryNotBefore.clear();
    this.createAttempts.clear();
    this.statusPolls.clear();
    this.killTripped = false;
    this.killReason = null;
    this.killTrippedAt = null;
    this.blockedBeforeAdmissionTotal = 0;
    this.containmentRequestedTotal = 0;
    this.createAttemptsTotal = 0;
    this.providerAllocationsTotal = 0;
    this.stopRequestsTotal = 0;
    this.stopConfirmationsTotal = 0;
    this.ttlCompletionsTotal = 0;
    this.resetCleanupActive = providerCleanupRequired;
    this.teardownActive = false;
    this.emit(
      providerCleanupRequired ? "warn" : "info",
      providerCleanupRequired ? "fleet.reset_cleanup" : "fleet.reset",
      providerCleanupRequired
        ? "Fleet ledger reset. Stopping machines remain visible until provider terminal state is confirmed."
        : "Fleet state reset. Audit ledger started.",
    );
    this.persistState(true);
  }

  teardown() {
    if (this.teardownActive) {
      this.emit("info", "fleet.teardown_already_active", "Teardown is already active; existing stop operations remain visible.");
      this.persistState(true);
      return;
    }
    this.teardownActive = true;
    let stops = 0;
    for (const machine of this.machines.values()) {
      if (machine.status === "stopped" || machine.status === "failed" || machine.status === "stopping") continue;
      if (this.requestStop(machine, "reset")) stops += 1;
    }
    for (const job of this.jobs.values()) {
      if (job.status === "queued" || job.status === "admitting" || job.status === "running") {
        const remaining = Math.max(0, job.requestedMachines - job.launchedMachines - this.pendingForJob(job.id));
        if (remaining > 0) {
          job.blockedMachines += remaining;
          this.blockedBeforeAdmissionTotal += remaining;
        }
        job.status = "blocked";
        job.updatedAt = Date.now();
      }
    }
    this.emit("critical", "fleet.teardown", `Explicit teardown started: ${stops} machines stopping, all further admissions refused until reset.`);
    this.persistState(true);
  }

  submitNormalFleet() {
    if (this.teardownActive) {
      this.emit("warn", "demo.normal_refused", "Normal fleet submission refused: explicit teardown is active until reset.");
      return;
    }
    if (this.killTripped) {
      this.emit("warn", "demo.normal_refused", "Normal fleet submission refused: kill switch is tripped and all admissions are frozen until reset.");
      return;
    }
    const specs = this.provider.kind === "boat"
      ? [{ name: "boat smoke", count: 1, ttlSeconds: 120 }]
      : [
          { name: "ci lint", count: 1, ttlSeconds: 14 },
          { name: "ci unit", count: 2, ttlSeconds: 14 },
          { name: "agent eval", count: 1, ttlSeconds: 14 },
          { name: "browser test", count: 2, ttlSeconds: 14 },
        ];
    for (const spec of specs) {
      this.submitJob({
        key: this.provider.kind === "boat" ? "normal-boat-smoke" : `normal-${spec.name.replaceAll(" ", "-")}-${Date.now()}`,
        userId: "demo-builder",
        kind: "normal",
        requestedMachines: spec.count,
        maxConcurrency: spec.count,
        costBudget: 0.25,
        ttlSeconds: spec.ttlSeconds,
        note: this.provider.kind === "boat" ? `${spec.name} workload, real adapter local smoke path` : `${spec.name} workload`,
      });
    }
    this.emit("info", "demo.normal", this.provider.kind === "boat" ? "Real-provider smoke job submitted: one small worker, five minute TTL, hard trial caps." : "Normal fleet submitted: bounded jobs, explicit TTLs, per-job budgets.");
  }

  submitChaosLoop() {
    if (this.teardownActive) {
      this.emit("warn", "demo.chaos_refused", "Broken CI loop simulation refused: explicit teardown is active until reset.");
      return;
    }
    if (this.killTripped) {
      this.emit("warn", "demo.chaos_refused", "Broken CI loop simulation refused: kill switch is already tripped and all admissions are frozen until reset.");
      return;
    }
    if (this.provider.kind !== "mock") {
      this.emit("critical", "demo.chaos_refused", "Broken CI loop simulation refused: chaos mode is pinned to the mock provider and never runs against real infrastructure.");
      return;
    }
    for (let index = 0; index < 24; index += 1) {
      this.submitJob({
        key: `rogue-ci-loop-${index}-${Date.now()}`,
        userId: "broken-ci",
        kind: "chaos",
        requestedMachines: 4,
        maxConcurrency: 4,
        costBudget: 999,
        ttlSeconds: 900,
        note: "simulated broken retry loop",
      });
    }
    this.emit("critical", "demo.chaos", "Broken CI loop simulation requested 96 machines in one burst.");
  }

  submitJob(input: {
    key: string;
    userId: string;
    kind: "normal" | "chaos";
    requestedMachines: number;
    maxConcurrency: number;
    costBudget: number;
    ttlSeconds: number;
    note: string;
  }) {
    const existing = [...this.jobs.values()].find((job) => job.key === input.key);
    if (existing) {
      this.emit("info", "job.idempotent_reuse", `${input.key}: duplicate submission folded into existing job ${existing.id}.`);
      return existing;
    }

    const now = Date.now();
    const hardCap = Math.min(input.maxConcurrency, this.config.perJobMachineCap);
    const job: Job = {
      id: id("job"),
      key: input.key,
      userId: input.userId,
      kind: input.kind,
      status: "queued",
      requestedMachines: input.requestedMachines,
      launchedMachines: 0,
      blockedMachines: 0,
      terminalMachines: 0,
      maxConcurrency: hardCap,
      costBudget: input.costBudget,
      ttlSeconds: input.ttlSeconds,
      createdAt: now,
      updatedAt: now,
      note: input.note,
    };
    this.jobs.set(job.id, job);
    if (input.requestedMachines > hardCap) {
      this.emit("info", "job.paced", `${job.key}: requested ${input.requestedMachines}, paced at ${hardCap} concurrent workers.`);
    }
    return job;
  }

  private tick() {
    const now = Date.now();
    this.transitionMachines(now);
    this.reconcileProviderStates(now);
    this.reconcileProviderInventory(now);
    this.reconcileJobs(now);
    this.admitJobs(now);
    this.detectRunaway(now);
    this.persistState();
  }

  private transitionMachines(now: number) {
    const usesLocalLifecycleClock = !this.provider.status;
    for (const machine of this.machines.values()) {
      if (usesLocalLifecycleClock && machine.status === "starting" && now - machine.createdAt >= this.config.machineStartupMs) {
        machine.status = "running";
        machine.updatedAt = now;
      }

      const ttlExpired = (machine.status === "starting" || machine.status === "running") && machine.ttlSeconds * 1000 <= now - machine.createdAt;
      if (ttlExpired) {
        this.requestStop(machine, "ttl", `${machine.id}: TTL expired, stopping worker.`, "machine.ttl");
      } else if (machine.status === "starting" || machine.status === "running") {
        machine.runtimeSeconds += TICK_SECONDS;
        machine.costAccrued += SIZE_RATE_PER_SECOND[machine.size] * TICK_SECONDS;
      }

      if (usesLocalLifecycleClock && machine.status === "stopping" && now - machine.updatedAt >= this.config.machineStopMs) {
        this.completeMachine(machine, now);
      }
    }
  }

  private reconcileProviderStates(now: number) {
    if (!this.provider.status) return;
    for (const machine of this.machines.values()) {
      if (machine.status !== "starting" && machine.status !== "stopping") continue;
      if ((this.statusPolls.get(machine.id) ?? 0) > now || this.statusInFlight.has(machine.id)) continue;

      const generation = this.generation;
      const machineId = machine.id;
      this.statusInFlight.add(machineId);
      void this.provider.status(machineId)
        .then((result) => {
          if (generation !== this.generation) return;
          this.statusPolls.set(machineId, Date.now() + 1_500);
          const current = this.machines.get(machineId);
          if (!current) return;
          this.applyProviderState(current, result.state, Date.now(), result.stop?.status);
        })
        .catch((error) => {
          if (generation !== this.generation) return;
          this.statusPolls.set(machineId, Date.now() + 5_000);
          const current = this.machines.get(machineId);
          if (!current) return;
          if (errorStatus(error) === 404) {
            if (!current.stopReason) current.stopReason = "provider";
            this.completeMachine(current, Date.now());
            this.emit("warn", "machine.provider_missing", `${machineId}: provider reports the sandbox is absent, treating it as terminal.`);
            return;
          }
          this.emit("warn", "machine.status_failed", `${machineId}: provider status check failed: ${error instanceof Error ? error.message : "unknown error"}.`);
        })
        .finally(() => {
          this.statusInFlight.delete(machineId);
        });
    }
  }

  private reconcileProviderInventory(now: number) {
    if (now < this.inventoryPollAt || this.inventoryInFlight || this.provider.kind !== "boat") return;
    const inventoryProvider = this.provider as SandboxProvider & {
      listRunSandboxes?: () => Promise<{ id: string; state: string; labels?: Record<string, string> }[]>;
    };
    if (!inventoryProvider.listRunSandboxes) return;
    this.inventoryPollAt = now + 30_000;
    this.inventoryInFlight = true;
    const generation = this.generation;
    void inventoryProvider.listRunSandboxes()
      .then((sandboxes) => {
        if (generation !== this.generation) return;
        for (const sandbox of sandboxes) {
          const state = sandbox.state.toLowerCase();
          if (state === "archived" || state === "cancelled") continue;
          if (this.machines.has(sandbox.id)) continue;
          const labels = sandbox.labels ?? {};
          const labeledJobId = labels["fleetguard.job-id"];
          const labeledSequence = Number(labels["fleetguard.sequence"]);
          const attemptKey = labeledJobId && Number.isInteger(labeledSequence) ? `${labeledJobId}:${labeledSequence}` : undefined;
          if (attemptKey && this.inFlightCreates.has(attemptKey)) continue;
          const recoveredCreate = attemptKey ? this.unknownCreateOutcomes.get(attemptKey) : undefined;
          const recoveredJob = labeledJobId ? this.jobs.get(labeledJobId) : undefined;
          if (attemptKey) this.unknownCreateOutcomes.delete(attemptKey);
          const machine: Machine = {
            id: sandbox.id,
            jobId: recoveredJob?.id ?? "provider-inventory",
            userId: recoveredJob?.userId ?? "unknown",
            provider: this.provider.kind,
            size: "small",
            status: "stopping",
            createdAt: now,
            updatedAt: now,
            ttlSeconds: recoveredJob?.ttlSeconds ?? 0,
            runtimeSeconds: 0,
            costAccrued: 0,
            rogue: recoveredJob?.kind === "chaos",
            stopReason: "provider",
          };
          this.machines.set(machine.id, machine);
          this.sendStop(machine);
          this.emit("critical", "machine.inventory_orphan", `${machine.id}: provider inventory found a run-labeled sandbox absent from local state; stop requested.`);
          if (recoveredCreate) {
            this.emit("warn", "machine.recovery_outcome_identified", `${machine.id}: allocation matches persisted in-flight create ${recoveredCreate.idempotencyKey}; cleanup is authoritative.`);
          }
        }
      })
      .catch((error) => {
        this.emit("warn", "machine.inventory_reconcile_failed", `Provider inventory reconciliation failed: ${error instanceof Error ? error.message : "unknown error"}.`);
      })
      .finally(() => {
        this.inventoryInFlight = false;
      });
  }

  private applyProviderState(machine: Machine, providerState: string, now: number, stopStatus?: string) {
    const state = providerState.toLowerCase();
    if (stopStatus === "failed" && machine.status === "stopping" && now - (this.stopRequestedAt.get(machine.id) ?? 0) >= 8_000) {
      this.emit("critical", "machine.stop_operation_failed", `${machine.id}: provider stop operation failed, retrying with force because the operation is already failed.`);
      this.sendStop(machine, true);
    }
    if (state === "provisioning" || state === "provisioned" || state === "cloning") {
      if (machine.status === "stopping") this.retryStopIfStillLive(machine, state, now);
      return;
    }
    if (state === "ready" || state === "idle" || state === "running") {
      if (machine.status === "starting") {
        machine.status = "running";
        machine.updatedAt = now;
        this.emit("success", "machine.ready", `${machine.id}: provider reports ${state}, worker is ready.`);
      } else if (machine.status === "stopping") {
        this.retryStopIfStillLive(machine, state, now);
      }
      return;
    }
    if (state === "archiving") {
      if (machine.status !== "stopping") {
        machine.status = "stopping";
        machine.stopReason ??= "provider";
        machine.updatedAt = now;
        this.emit("info", "machine.archiving", `${machine.id}: provider reports archival in progress.`);
      }
      return;
    }
    if (state === "archived" || state === "stopped") {
      this.completeMachine(machine, now);
      this.emit("info", "machine.archived", `${machine.id}: provider confirmed stopped state.`);
      return;
    }
    if (state === "cancelled") {
      this.failMachine(machine, now, "provider cancelled the allocation before it became usable");
      return;
    }
    if (state === "error") {
      this.failMachine(machine, now, "provider reports error state");
    }
  }

  private retryStopIfStillLive(machine: Machine, state: string, now: number) {
    const requestedAt = this.stopRequestedAt.get(machine.id) ?? machine.updatedAt;
    if (now - requestedAt < 8_000) return;
    this.emit("warn", "machine.stop_retry", `${machine.id}: provider still reports ${state} after stop request, retrying stop.`);
    this.sendStop(machine);
  }

  private completeMachine(machine: Machine, now: number) {
    if (machine.status === "stopped" || machine.status === "failed") return;
    machine.status = "stopped";
    machine.stopReason ??= "provider";
    machine.updatedAt = now;
    if (this.stopRequestedAt.has(machine.id)) this.stopConfirmationsTotal += 1;
    if (machine.stopReason === "ttl") this.ttlCompletionsTotal += 1;
    const job = this.jobs.get(machine.jobId);
    if (job) {
      job.terminalMachines += 1;
      job.updatedAt = now;
    }
    this.maybeFinishResetCleanup();
  }

  private failMachine(machine: Machine, now: number, reason: string) {
    if (machine.status === "stopped" || machine.status === "failed") return;
    machine.status = "failed";
    machine.stopReason ??= "provider";
    machine.updatedAt = now;
    const job = this.jobs.get(machine.jobId);
    if (job) {
      job.terminalMachines += 1;
      job.updatedAt = now;
    }
    this.emit("critical", "machine.provider_error", `${machine.id}: ${reason}.`);
    this.maybeFinishResetCleanup();
  }

  private maybeFinishResetCleanup() {
    if (!this.resetCleanupActive) return;
    const pending = [...this.resetCleanupIds].some((id) => {
      const machine = this.machines.get(id);
      return machine !== undefined && machine.status !== "stopped" && machine.status !== "failed";
    });
    if (pending) return;
    for (const id of this.resetCleanupIds) {
      this.machines.delete(id);
      this.stopRequestedAt.delete(id);
      this.statusPolls.delete(id);
    }
    this.resetCleanupIds.clear();
    this.resetCleanupActive = false;
    this.emit("success", "fleet.reset_cleanup_complete", "Provider cleanup confirmed. Reset machine ledger cleared.");
  }

  private admitJobs(now: number) {
    if (this.killTripped || this.teardownActive) return;
    this.startTimes = this.startTimes.filter((ts) => now - ts < 60_000);
    let reservedActive = this.activeCount() + this.pendingCreateCount();
    let admittedThisTick = 0;
    const queued = [...this.jobs.values()].filter((job) => job.status === "queued" || job.status === "admitting" || job.status === "running");

    for (const job of queued) {
      if (admittedThisTick >= this.config.maxAdmissionsPerTick) break;
      if (this.startTimes.length >= this.config.startsPerMinute || reservedActive >= this.config.maxConcurrentMachines) break;
      if ((this.retryNotBefore.get(job.id) ?? 0) > now) continue;
      if (this.recentStarts(now) >= this.config.abnormalStartThreshold && this.hasUncontainedChaos()) {
        this.tripKillSwitch(`abnormal start velocity: ${this.recentStarts(now)} starts inside ${this.config.abnormalWindowMs / 1000}s`);
        break;
      }

      const activeForJob = this.countActiveForJob(job.id);
      const pendingForJob = this.pendingForJob(job.id);
      if (pendingForJob > 0) continue;
      const totalRemaining = job.requestedMachines - job.launchedMachines - pendingForJob;
      const concurrencyHeadroom = job.maxConcurrency - activeForJob - pendingForJob;
      if (totalRemaining <= 0 || concurrencyHeadroom <= 0) continue;

      job.status = "admitting";
      job.updatedAt = now;
      this.pendingCreates.set(job.id, pendingForJob + 1);
      reservedActive += 1;
      admittedThisTick += 1;
      this.startTimes.push(now);
      void this.createMachine(job).finally(() => {
        const pending = this.pendingCreates.get(job.id) ?? 0;
        if (pending <= 1) this.pendingCreates.delete(job.id);
        else this.pendingCreates.set(job.id, pending - 1);
      });
    }
  }

  private async createMachine(job: Job) {
    const generation = this.generation;
    const sequence = job.launchedMachines + 1;
    const attemptKey = `${job.id}:${sequence}`;
    const createAttempt = (this.createAttempts.get(attemptKey) ?? 0) + 1;
    this.createAttempts.set(attemptKey, createAttempt);
    this.createAttemptsTotal += 1;
    const request: CreateMachineRequest = {
      jobId: job.id,
      userId: job.userId,
      size: "small",
      ttlSeconds: job.ttlSeconds,
      rogue: job.kind === "chaos",
      idempotencyKey: `${job.id}:${sequence}`,
      sequence,
    };

    if (this.provider.kind === "boat") {
      const validTrialSmokeRequest = !request.rogue
        && request.size === "small"
        && Number.isInteger(request.ttlSeconds)
        && request.ttlSeconds >= 1
        && request.ttlSeconds <= 300;
      if (!validTrialSmokeRequest) {
        const remaining = Math.max(0, job.requestedMachines - job.launchedMachines);
        job.blockedMachines += remaining;
        job.status = "blocked";
        job.updatedAt = Date.now();
        this.blockedBeforeAdmissionTotal += remaining;
        this.createAttempts.delete(attemptKey);
        this.retryNotBefore.delete(job.id);
        this.emit("critical", "machine.create_policy_refused", `${job.key}: real-provider create refused by trial smoke policy before allocation, ${remaining} unlaunched workers blocked.`);
        return;
      }
    }

    this.inFlightCreates.set(attemptKey, {
      attemptKey,
      jobId: job.id,
      sequence,
      idempotencyKey: request.idempotencyKey,
      startedAt: Date.now(),
    });
    this.persistenceDirty = true;
    this.persistState(true);

    let created: { externalId: string };
    try {
      try {
        created = await this.provider.create(request);
      } catch (error) {
        const message = error instanceof Error ? error.message : "unknown error";
        if (generation !== this.generation) {
          if (this.provider.status) {
            this.emit("critical", "machine.create_outcome_unknown", `${job.key}: pre-reset create failed or timed out without an external id. Provider inventory reconciliation is required to exclude an orphan allocation.`);
          }
          return;
        }
        if (job.status === "killed" || job.status === "blocked") {
          job.blockedMachines += 1;
          job.updatedAt = Date.now();
          this.blockedBeforeAdmissionTotal += 1;
          this.emit("warn", "machine.create_abandoned", `${job.key}: in-flight create failed after termination: ${message}.`);
        } else if (permanentCreateError(error) || createAttempt >= 2) {
          const remaining = Math.max(0, job.requestedMachines - job.launchedMachines);
          job.blockedMachines += remaining;
          job.status = "blocked";
          job.updatedAt = Date.now();
          this.blockedBeforeAdmissionTotal += remaining;
          this.createAttempts.delete(attemptKey);
          this.retryNotBefore.delete(job.id);
          this.emit("critical", "machine.create_deadletter", `${job.key}: provider create failed permanently or exhausted bounded retry, ${remaining} unlaunched workers blocked: ${message}.`);
        } else {
          const delayMs = Math.max(500, (retryAfterSeconds(error) ?? 1.5) * 1000);
          this.retryNotBefore.set(job.id, Date.now() + delayMs);
          this.emit("warn", "machine.create_failed", `${job.key}: provider create failed before allocation, retrying with the same idempotency key in ${Math.round(delayMs / 100) / 10}s: ${message}.`);
        }
        return;
      }

      const now = Date.now();
      this.providerAllocationsTotal += 1;
      if (generation !== this.generation) {
        const machine: Machine = {
          id: created.externalId,
          jobId: job.id,
          userId: job.userId,
          provider: this.provider.kind,
          size: request.size,
          status: "stopping",
          createdAt: now,
          updatedAt: now,
          ttlSeconds: request.ttlSeconds,
          runtimeSeconds: 0,
          costAccrued: 0,
          rogue: request.rogue,
          stopReason: "reset",
        };
        if (this.provider.status) {
          this.machines.set(machine.id, machine);
          this.resetCleanupIds.add(machine.id);
          this.resetCleanupActive = true;
        }
        this.sendStop(machine);
        this.emit("warn", "machine.reset_contained", `${created.externalId}: allocation finished after reset, stop requested instead of admission.`);
        return;
      }

      const containedInFlight = (this.killTripped && request.rogue) || job.status === "killed" || job.status === "blocked";
      const machine: Machine = {
        id: created.externalId,
        jobId: job.id,
        userId: job.userId,
        provider: this.provider.kind,
        size: request.size,
        status: containedInFlight ? "stopping" : "starting",
        createdAt: now,
        updatedAt: now,
        ttlSeconds: request.ttlSeconds,
        runtimeSeconds: 0,
        costAccrued: 0,
        rogue: request.rogue,
        stopReason: containedInFlight ? (this.killTripped || job.status === "killed" ? "kill_switch" : this.teardownActive ? "reset" : "budget") : undefined,
      };
      const reconciled = this.machines.get(created.externalId);
      if (reconciled && reconciled.status === "stopping") {
        job.launchedMachines += 1;
        job.updatedAt = now;
        this.retryNotBefore.delete(job.id);
        this.createAttempts.delete(attemptKey);
        this.emit("warn", "machine.reconcile_collision", `${created.externalId}: create completed after inventory reconciliation already contained this allocation; stop remains authoritative.`);
        return;
      }
      this.machines.set(machine.id, machine);
      job.launchedMachines += 1;
      job.updatedAt = now;
      this.retryNotBefore.delete(job.id);
      this.createAttempts.delete(attemptKey);
      this.emit("info", "machine.start", `${machine.id}: admitted for ${job.key}.`);
      if (containedInFlight) {
        this.containmentRequestedTotal += 1;
        this.sendStop(machine);
        this.emit("warn", "machine.inflight_contained", `${machine.id}: in-flight allocation contained after admission closed.`);
      }
    } finally {
      this.inFlightCreates.delete(attemptKey);
      this.persistenceDirty = true;
      this.persistState(true);
    }
  }

  private detectRunaway(now: number) {
    if (this.killTripped) return;
    const recentStarts = this.recentStarts(now);
    if (recentStarts >= this.config.abnormalStartThreshold && this.hasUncontainedChaos()) {
      this.tripKillSwitch(`abnormal create-request velocity: ${recentStarts} create attempts inside ${this.config.abnormalWindowMs / 1000}s`);
    }
  }

  tripKillSwitch(reason: string) {
    if (this.killTripped) return;
    const now = Date.now();
    this.killTripped = true;
    this.killReason = reason;
    this.killTrippedAt = now;
    let contained = 0;
    let blocked = 0;

    for (const job of this.jobs.values()) {
      if (job.kind !== "chaos") continue;
      const remaining = Math.max(0, job.requestedMachines - job.launchedMachines - this.pendingForJob(job.id));
      blocked += remaining;
      job.blockedMachines += remaining;
      job.status = "killed";
      job.updatedAt = now;
    }

    for (const machine of this.machines.values()) {
      if (!machine.rogue || machine.status === "stopped" || machine.status === "stopping") continue;
      if (this.requestStop(machine, "kill_switch", `${machine.id}: rogue worker contained by kill switch.`, "machine.contained", "warn")) contained += 1;
    }

    this.blockedBeforeAdmissionTotal += blocked;
    this.containmentRequestedTotal += contained;
    this.emit("critical", "killSwitch.tripped", `Kill switch tripped: ${reason}. ${contained} workers contained, ${blocked} pending starts blocked.`);
    this.persistState(true);
  }

  private reconcileJobs(now: number) {
    for (const job of this.jobs.values()) {
      if (job.status === "killed" || job.status === "blocked" || job.status === "completed" || job.status === "failed") continue;

      if (this.costForJob(job.id) >= job.costBudget) {
        for (const machine of this.machines.values()) {
          if (machine.jobId === job.id && (machine.status === "starting" || machine.status === "running")) {
            this.requestStop(machine, "budget");
          }
        }
        const remaining = Math.max(0, job.requestedMachines - job.launchedMachines - this.pendingForJob(job.id));
        job.blockedMachines += remaining;
        this.blockedBeforeAdmissionTotal += remaining;
        job.status = "blocked";
        job.updatedAt = now;
        this.emit("critical", "job.budget_tripped", `${job.key}: cost budget reached, ${remaining} unlaunched workers blocked.`);
        continue;
      }

      const active = this.countActiveForJob(job.id);
      if (active > 0) {
        job.status = "running";
      } else if (job.launchedMachines >= job.requestedMachines && job.terminalMachines >= job.launchedMachines) {
        const jobMachines = [...this.machines.values()].filter((machine) => machine.jobId === job.id);
        job.status = jobMachines.some((machine) => machine.status === "failed") ? "failed" : "completed";
      } else if (this.killTripped && job.kind === "chaos") {
        job.status = "killed";
      }
      job.updatedAt = now;
    }
  }

  private requestStop(machine: Machine, reason: NonNullable<Machine["stopReason"]>, message?: string, type = "machine.stop_requested", level: FleetEvent["level"] = "info") {
    if (machine.status === "stopped" || machine.status === "stopping" || machine.status === "failed") return false;
    machine.status = "stopping";
    machine.stopReason = reason;
    machine.updatedAt = Date.now();
    this.sendStop(machine);
    if (message) this.emit(level, type, message);
    return true;
  }

  private sendStop(machine: Machine, force = false) {
    this.sendStopById(machine.id, force);
  }

  private sendStopById(externalId: string, force = false) {
    this.stopRequestedAt.set(externalId, Date.now());
    this.stopRequestsTotal += 1;
    void this.provider.stop(externalId, { force }).catch((error) => {
      this.emit("critical", "machine.stop_failed", `${externalId}: provider stop failed: ${error instanceof Error ? error.message : "unknown error"}.`);
    });
  }

  private recentStarts(now: number) {
    return this.startTimes.filter((ts) => now - ts < this.config.abnormalWindowMs).length;
  }

  private hasUncontainedChaos() {
    return [...this.jobs.values()].some((job) => job.kind === "chaos" && job.status !== "killed");
  }

  private costForJob(jobId: string) {
    return [...this.machines.values()].filter((machine) => machine.jobId === jobId).reduce((sum, machine) => sum + machine.costAccrued, 0);
  }

  private activeCount() {
    return [...this.machines.values()].filter((machine) => machine.status === "starting" || machine.status === "running" || machine.status === "stopping").length;
  }

  private pendingCreateCount() {
    return [...this.pendingCreates.values()].reduce((sum, count) => sum + count, 0);
  }

  private pendingForJob(jobId: string) {
    return this.pendingCreates.get(jobId) ?? 0;
  }

  private countActiveForJob(jobId: string) {
    return [...this.machines.values()].filter((machine) => machine.jobId === jobId && (machine.status === "starting" || machine.status === "running" || machine.status === "stopping")).length;
  }

  private emit(level: FleetEvent["level"], type: string, message: string) {
    this.persistenceDirty = true;
    this.events.unshift({ id: id("evt"), ts: Date.now(), level, type, message });
    this.events = this.events.slice(0, 120);
  }

  snapshot(): FleetSnapshot {
    const now = Date.now();
    this.startTimes = this.startTimes.filter((ts) => now - ts < 60_000);
    const machines = [...this.machines.values()].sort((a, b) => b.createdAt - a.createdAt);
    const jobs = [...this.jobs.values()].sort((a, b) => b.createdAt - a.createdAt);
    const starting = machines.filter((machine) => machine.status === "starting").length;
    const running = machines.filter((machine) => machine.status === "running").length;
    const stopping = machines.filter((machine) => machine.status === "stopping").length;
    const active = machines.filter((machine) => machine.status === "starting" || machine.status === "running" || machine.status === "stopping").length;
    const queuedMachines = jobs.reduce((sum, job) => {
      if (job.status === "completed" || job.status === "failed" || job.status === "killed" || job.status === "blocked") return sum;
      return sum + Math.max(0, job.requestedMachines - job.launchedMachines);
    }, 0);
    const cost = machines.reduce((sum, machine) => sum + machine.costAccrued, 0);
    const projectedLossAvoided = this.blockedBeforeAdmissionTotal * SIZE_RATE_PER_SECOND.small * this.config.assumedLossSeconds;

    return {
      now,
      provider: this.provider.kind,
      config: {
        maxConcurrentMachines: this.config.maxConcurrentMachines,
        startsPerMinute: this.config.startsPerMinute,
        perJobMachineCap: this.config.perJobMachineCap,
        abnormalWindowMs: this.config.abnormalWindowMs,
        abnormalStartThreshold: this.config.abnormalStartThreshold,
      },
      killSwitch: {
        tripped: this.killTripped,
        reason: this.killReason,
        trippedAt: this.killTrippedAt,
      },
      metrics: {
        activeMachines: active,
        startingMachines: starting,
        runningMachines: running,
        stoppingMachines: stopping,
        queuedJobs: jobs.filter((job) => job.status === "queued" || job.status === "admitting").length,
        queuedMachines,
        createAttemptsTotal: this.createAttemptsTotal,
        providerAllocationsTotal: this.providerAllocationsTotal,
        blockedBeforeAdmissionTotal: this.blockedBeforeAdmissionTotal,
        containmentRequestedTotal: this.containmentRequestedTotal,
        stopRequestsTotal: this.stopRequestsTotal,
        stopConfirmationsTotal: this.stopConfirmationsTotal,
        ttlCompletionsTotal: this.ttlCompletionsTotal,
        providerFailuresActive: machines.filter((machine) => machine.status === "failed").length,
        startsLastMinute: this.startTimes.length,
        startHeadroomMinute: Math.max(0, this.config.startsPerMinute - this.startTimes.length),
        costAccrued: cost,
        projectedLossAvoided,
      },
      recovery: {
        restored: this.restoredAt !== null,
        restoredAt: this.restoredAt,
        unknownCreateOutcomes: this.unknownCreateOutcomes.size,
        persistenceEnabled: this.persistence !== undefined,
        persistenceFailed: this.persistenceFailed,
      },
      jobs,
      machines: machines.slice(0, 80),
      events: this.events,
    };
  }
}
