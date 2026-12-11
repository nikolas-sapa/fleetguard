export type MachineStatus = "starting" | "running" | "stopping" | "stopped" | "failed";
export type JobStatus = "queued" | "admitting" | "running" | "completed" | "failed" | "blocked" | "killed";
export type EventLevel = "info" | "success" | "warn" | "critical";
export type ProviderKind = "mock" | "boat";

export type MachineSize = "small" | "default";

export interface Machine {
  id: string;
  jobId: string;
  userId: string;
  provider: ProviderKind;
  size: MachineSize;
  status: MachineStatus;
  createdAt: number;
  updatedAt: number;
  ttlSeconds: number;
  runtimeSeconds: number;
  costAccrued: number;
  rogue: boolean;
  stopReason?: "ttl" | "kill_switch" | "budget" | "reset" | "provider";
}

export interface Job {
  id: string;
  key: string;
  userId: string;
  kind: "normal" | "chaos";
  status: JobStatus;
  requestedMachines: number;
  launchedMachines: number;
  blockedMachines: number;
  terminalMachines: number;
  maxConcurrency: number;
  costBudget: number;
  ttlSeconds: number;
  createdAt: number;
  updatedAt: number;
  note: string;
}

export interface FleetEvent {
  id: string;
  ts: number;
  level: EventLevel;
  type: string;
  message: string;
}

export interface CreateMachineRequest {
  jobId: string;
  userId: string;
  size: MachineSize;
  ttlSeconds: number;
  rogue: boolean;
  idempotencyKey: string;
  sequence: number;
}

export interface SandboxProvider {
  kind: ProviderKind;
  create(request: CreateMachineRequest): Promise<{ externalId: string }>;
  stop(externalId: string, options?: { force?: boolean }): Promise<void>;
  status?(externalId: string): Promise<{ state: string; stop?: { status?: string } }>;
}

export interface FleetConfig {
  maxConcurrentMachines: number;
  startsPerMinute: number;
  perJobMachineCap: number;
  maxAdmissionsPerTick: number;
  abnormalWindowMs: number;
  abnormalStartThreshold: number;
  machineStartupMs: number;
  machineStopMs: number;
  assumedLossSeconds: number;
}

export interface FleetSnapshot {
  now: number;
  provider: ProviderKind;
  config: Pick<FleetConfig, "maxConcurrentMachines" | "startsPerMinute" | "perJobMachineCap" | "abnormalWindowMs" | "abnormalStartThreshold">;
  killSwitch: {
    tripped: boolean;
    reason: string | null;
    trippedAt: number | null;
  };
  metrics: {
    activeMachines: number;
    startingMachines: number;
    runningMachines: number;
    stoppingMachines: number;
    queuedJobs: number;
    queuedMachines: number;
    createAttemptsTotal: number;
    providerAllocationsTotal: number;
    blockedBeforeAdmissionTotal: number;
    containmentRequestedTotal: number;
    stopRequestsTotal: number;
    stopConfirmationsTotal: number;
    ttlCompletionsTotal: number;
    providerFailuresActive: number;
    startsLastMinute: number;
    startHeadroomMinute: number;
    costAccrued: number;
    projectedLossAvoided: number;
  };
  recovery: {
    restored: boolean;
    restoredAt: number | null;
    unknownCreateOutcomes: number;
    persistenceEnabled: boolean;
    persistenceFailed: boolean;
  };
  jobs: Job[];
  machines: Machine[];
  events: FleetEvent[];
}
