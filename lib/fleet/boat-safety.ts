import type { SandboxProvider } from "./types";

type InventoryProvider = SandboxProvider & {
  listSandboxes?: (options?: { limit?: number; labels?: Record<string, string>; maxPages?: number }) => Promise<{ id: string; state: string; labels: Record<string, string> }[]>;
};

export type SafetyCheck = {
  name: string;
  ok: boolean;
  detail: string;
};

export type CleanupVerification = {
  ok: boolean;
  checkedAt: number;
  runId: string;
  unresolved: { id: string; state: string }[];
  matched: number;
  detail: string;
};

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "unknown error";
}

function inventoryProvider(provider: SandboxProvider): InventoryProvider {
  return provider as InventoryProvider;
}

export async function runReadOnlyPreflight(provider: SandboxProvider, runId: string) {
  const inventory = inventoryProvider(provider);
  const checks: SafetyCheck[] = [];
  if (provider.kind !== "boat" || !inventory.listSandboxes) {
    return { ok: false, checkedAt: Date.now(), runId, checks: [{ name: "provider", ok: false, detail: "read-only preflight requires the Boat provider inventory API" }] };
  }

  try {
    await inventory.listSandboxes({ limit: 1, maxPages: 1 });
    checks.push({ name: "inventory_read", ok: true, detail: "provider inventory read succeeded with limit=1" });
  } catch (error) {
    checks.push({ name: "inventory_read", ok: false, detail: errorMessage(error) });
  }

  try {
    const matches = await inventory.listSandboxes({ labels: { "fleetguard.run-id": runId }, maxPages: 20 });
    checks.push({ name: "run_label_filter", ok: true, detail: `unique-run inventory filter succeeded, ${matches.length} existing allocations matched` });
  } catch (error) {
    checks.push({ name: "run_label_filter", ok: false, detail: errorMessage(error) });
  }

  return { ok: checks.every((check) => check.ok), checkedAt: Date.now(), runId, checks };
}

export async function verifyRunCleanup(provider: SandboxProvider, runId: string, expectedMinimumMatches = 0): Promise<CleanupVerification> {
  const inventory = inventoryProvider(provider);
  if (provider.kind !== "boat" || !inventory.listSandboxes) {
    return {
      ok: false,
      checkedAt: Date.now(),
      runId,
      unresolved: [],
      matched: 0,
      detail: "cleanup verification requires the Boat provider inventory API",
    };
  }

  try {
    const matches = await inventory.listSandboxes({ labels: { "fleetguard.run-id": runId }, maxPages: 20 });
    const unresolved = matches
      .filter((sandbox) => sandbox.state !== "archived" && sandbox.state !== "cancelled")
      .map((sandbox) => ({ id: sandbox.id, state: sandbox.state }));
    const enoughEvidence = matches.length >= expectedMinimumMatches;
    const ok = unresolved.length === 0 && enoughEvidence;
    return {
      ok,
      checkedAt: Date.now(),
      runId,
      unresolved,
      matched: matches.length,
      detail: unresolved.length > 0
        ? `${unresolved.length} run-labeled sandboxes are not terminal`
        : !enoughEvidence
          ? `provider inventory matched ${matches.length} run-labeled sandboxes, expected at least ${expectedMinimumMatches}`
          : `provider inventory confirms ${matches.length} run-labeled sandboxes are terminal`,
    };
  } catch (error) {
    return {
      ok: false,
      checkedAt: Date.now(),
      runId,
      unresolved: [],
      matched: 0,
      detail: errorMessage(error),
    };
  }
}
