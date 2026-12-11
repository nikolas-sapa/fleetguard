import type { FleetEvent, Job, Machine } from "./types";

export type InFlightCreateRecord = {
  attemptKey: string;
  jobId: string;
  sequence: number;
  idempotencyKey: string;
  startedAt: number;
};

export type FleetPersistedState = {
  version: 1;
  savedAt: number;
  generation: number;
  jobs: Job[];
  machines: Machine[];
  events: FleetEvent[];
  startTimes: number[];
  retryNotBefore: [string, number][];
  createAttempts: [string, number][];
  stopRequestedAt: [string, number][];
  inFlightCreates: InFlightCreateRecord[];
  killSwitch: {
    tripped: boolean;
    reason: string | null;
    trippedAt: number | null;
  };
  counters: {
    blockedBeforeAdmissionTotal: number;
    containmentRequestedTotal: number;
    createAttemptsTotal: number;
    providerAllocationsTotal: number;
    stopRequestsTotal: number;
    stopConfirmationsTotal: number;
    ttlCompletionsTotal: number;
  };
  resetCleanupActive: boolean;
  teardownActive: boolean;
};

export interface FleetPersistenceAdapter {
  load(): FleetPersistedState | undefined;
  save(state: FleetPersistedState): void;
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function tupleArray(value: unknown): value is [string, number][] {
  return Array.isArray(value) && value.every((entry) => Array.isArray(entry) && typeof entry[0] === "string" && typeof entry[1] === "number");
}

export function validatePersistedState(value: unknown): FleetPersistedState {
  if (!object(value)) throw new Error("Fleet recovery state is not an object.");
  if (value.version !== 1) throw new Error("Fleet recovery state has an unsupported version.");
  if (typeof value.savedAt !== "number") throw new Error("Fleet recovery state is missing savedAt.");
  if (typeof value.generation !== "number") throw new Error("Fleet recovery state is missing generation.");
  if (!Array.isArray(value.jobs)) throw new Error("Fleet recovery state jobs are invalid.");
  if (!Array.isArray(value.machines)) throw new Error("Fleet recovery state machines are invalid.");
  if (!Array.isArray(value.events)) throw new Error("Fleet recovery state events are invalid.");
  if (!Array.isArray(value.startTimes)) throw new Error("Fleet recovery state startTimes are invalid.");
  if (!tupleArray(value.retryNotBefore)) throw new Error("Fleet recovery state retryNotBefore is invalid.");
  if (!tupleArray(value.createAttempts)) throw new Error("Fleet recovery state createAttempts is invalid.");
  if (!tupleArray(value.stopRequestedAt)) throw new Error("Fleet recovery state stopRequestedAt is invalid.");
  if (!Array.isArray(value.inFlightCreates)) throw new Error("Fleet recovery state inFlightCreates is invalid.");
  if (!object(value.killSwitch)) throw new Error("Fleet recovery state killSwitch is invalid.");
  if (!object(value.counters)) throw new Error("Fleet recovery state counters are invalid.");
  return value as FleetPersistedState;
}
