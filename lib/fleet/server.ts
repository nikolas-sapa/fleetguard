import { randomUUID } from "node:crypto";
import { join } from "node:path";

import { BoatProvider } from "./boat-provider";
import { FleetOrchestrator } from "./orchestrator";
import { MockProvider } from "./mock-provider";
import { FileFleetPersistence } from "./file-persistence";
import { FleetProcessLock } from "./process-lock";
import type { SandboxProvider } from "./types";

const FLEET_SERVER_VERSION = "2026-05-11-trial-safe-provider-v6";
const FLEET_RUN_ID = process.env.FLEET_RUN_ID || `local-mock-${randomUUID().slice(0, 8)}`;
const RUN_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,120}$/;

declare global {
  var __fleetguard: FleetOrchestrator | undefined;
  var __fleetguardVersion: string | undefined;
  var __fleetguardProcessLock: FleetProcessLock | undefined;
}

function createProvider(): SandboxProvider {
  if (process.env.FLEET_PROVIDER !== "boat") return new MockProvider();
  const apiKey = process.env.BOAT_API_KEY;
  if (!apiKey) throw new Error("FLEET_PROVIDER=boat requires BOAT_API_KEY.");
  const operatorToken = process.env.FLEET_OPERATOR_TOKEN;
  if (!operatorToken || operatorToken.length < 16) throw new Error("FLEET_PROVIDER=boat requires FLEET_OPERATOR_TOKEN of at least 16 characters.");
  if (!process.env.FLEET_RUN_ID || !RUN_ID_PATTERN.test(process.env.FLEET_RUN_ID)) throw new Error("FLEET_PROVIDER=boat requires an explicit FLEET_RUN_ID matching [A-Za-z0-9._/-].");
  if (process.env.NODE_ENV !== "production") throw new Error("FLEET_PROVIDER=boat is refused outside production next start because hot reload can replace the control-plane process state.");
  if (!globalThis.__fleetguardProcessLock) {
    globalThis.__fleetguardProcessLock = FleetProcessLock.acquire(join(process.cwd(), ".fleetguard", "instance.lock"), FLEET_RUN_ID);
  }
  return new BoatProvider({
    apiKey,
    baseUrl: process.env.BOAT_API_BASE,
    runId: FLEET_RUN_ID,
  });
}

export function fleetRunId() {
  return FLEET_RUN_ID;
}

export function getFleet() {
  if (globalThis.__fleetguard && globalThis.__fleetguardVersion !== FLEET_SERVER_VERSION) {
    globalThis.__fleetguard.stop();
    globalThis.__fleetguard = undefined;
  }
  if (!globalThis.__fleetguard) {
    const provider = createProvider();
    const fleet = new FleetOrchestrator(
      provider,
      provider.kind === "boat"
        ? {
            maxConcurrentMachines: 2,
            startsPerMinute: 2,
            perJobMachineCap: 2,
            abnormalStartThreshold: 4,
          }
        : {},
      provider.kind === "boat" ? new FileFleetPersistence(join(process.cwd(), ".fleetguard", "recovery.json")) : undefined,
    );
    fleet.start();
    if (!fleet.wasRestored()) fleet.reset();
    globalThis.__fleetguard = fleet;
    globalThis.__fleetguardVersion = FLEET_SERVER_VERSION;
  }
  return globalThis.__fleetguard;
}
