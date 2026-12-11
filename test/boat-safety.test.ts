import assert from "node:assert/strict";
import test from "node:test";
import { runReadOnlyPreflight, verifyRunCleanup } from "../lib/fleet/boat-safety";
import type { SandboxProvider } from "../lib/fleet/types";

class InventoryFake implements SandboxProvider {
  kind = "boat" as const;
  constructor(private states: string[]) {}
  async create(): Promise<{ externalId: string }> {
    throw new Error("not used");
  }
  async stop(): Promise<void> {}
  async listSandboxes(): Promise<{ id: string; state: string; labels: Record<string, string> }[]> {
    return this.states.map((state, index) => ({ id: `bx_${index}`, state, labels: { "fleetguard.run-id": "run-test" } }));
  }
}

test("read-only preflight validates inventory and run-label reads", async () => {
  const report = await runReadOnlyPreflight(new InventoryFake([]), "run-test");

  assert.equal(report.ok, true);
  assert.equal(report.checks.length, 2);
  assert.ok(report.checks.every((check) => check.ok));
});

test("cleanup verification passes only when every run-labeled sandbox is terminal", async () => {
  const passing = await verifyRunCleanup(new InventoryFake(["archived", "cancelled"]), "run-test");
  const failing = await verifyRunCleanup(new InventoryFake(["archived", "ready", "error"]), "run-test");

  assert.equal(passing.ok, true);
  assert.equal(passing.matched, 2);
  assert.equal(failing.ok, false);
  assert.deepEqual(failing.unresolved, [
    { id: "bx_1", state: "ready" },
    { id: "bx_2", state: "error" },
  ]);
});

test("cleanup verification can require positive evidence for a smoke-created allocation", async () => {
  const empty = await verifyRunCleanup(new InventoryFake([]), "run-test", 1);
  const present = await verifyRunCleanup(new InventoryFake(["archived"]), "run-test", 1);

  assert.equal(empty.ok, false);
  assert.match(empty.detail, /expected at least 1/);
  assert.equal(present.ok, true);
});
