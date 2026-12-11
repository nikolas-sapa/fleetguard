import assert from "node:assert/strict";
import test from "node:test";
import { BoatProvider } from "../lib/fleet/boat-provider";
import type { CreateMachineRequest } from "../lib/fleet/types";

function machineRequest(): CreateMachineRequest {
  return {
    jobId: "job_test",
    userId: "test-user",
    size: "small",
    ttlSeconds: 120,
    rogue: false,
    idempotencyKey: "job_test:1",
    sequence: 1,
  };
}

test("boat create sends documented sandbox request shape", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetchImplementation: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), init });
    return Response.json({
      ok: true,
      type: "sandbox.created",
      sandbox: { id: "bx_23456789", state: "provisioning" },
    });
  };
  const provider = new BoatProvider({ apiKey: "boat_test_key", fetchImplementation });

  const created = await provider.create(machineRequest());

  assert.deepEqual(created, { externalId: "bx_23456789" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.url, "https://boat.dev/api/v1/sandboxes");
  assert.equal(calls[0]?.init?.method, "POST");
  const headers = new Headers(calls[0]?.init?.headers);
  assert.equal(headers.get("authorization"), "Bearer boat_test_key");
  assert.equal(headers.get("idempotency-key"), "job_test:1");
  assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), {
    type: "small",
    ttlSeconds: 120,
    noEnv: true,
    labels: {
      "fleetguard.job-id": "job_test",
      "fleetguard.user-id": "test-user",
      "fleetguard.rogue": "false",
      "fleetguard.sequence": "1",
    },
  });
});

test("boat status parses state and stop operation metadata", async () => {
  const fetchImplementation: typeof fetch = async () => Response.json({
    ok: true,
    type: "sandbox.info",
    sandbox: {
      id: "bx_23456789",
      state: "archiving",
      error: null,
      stop: { id: "stop_test", status: "pending" },
      labels: { "fleetguard.job-id": "job_test" },
    },
  });
  const provider = new BoatProvider({ apiKey: "boat_test_key", fetchImplementation });

  const status = await provider.status("bx_23456789");

  assert.equal(status.state, "archiving");
  assert.deepEqual(status.stop, { id: "stop_test", status: "pending" });
  assert.equal(status.labels["fleetguard.job-id"], "job_test");
});

test("boat list fails closed on malformed response shape", async () => {
  const fetchImplementation: typeof fetch = async () => Response.json({ ok: true, type: "sandbox.list" });
  const provider = new BoatProvider({ apiKey: "boat_test_key", fetchImplementation });

  await assert.rejects(() => provider.listSandboxes(), /sandboxes array/);
});

test("boat create labels allocations with a unique run id", async () => {
  const bodies: unknown[] = [];
  const fetchImplementation: typeof fetch = async (_input, init) => {
    bodies.push(JSON.parse(String(init?.body)));
    return Response.json({ ok: true, sandbox: { id: "bx_run", state: "provisioning" } });
  };
  const provider = new BoatProvider({ apiKey: "boat_test_key", fetchImplementation, runId: "run-test-123" });

  await provider.create(machineRequest());

  const body = bodies[0] as { labels?: Record<string, string> };
  assert.equal(body.labels?.["fleetguard.run-id"], "run-test-123");
});

test("boat list follows cursor pagination and sends repeated label filters", async () => {
  const urls: string[] = [];
  const fetchImplementation: typeof fetch = async (input) => {
    urls.push(String(input));
    if (urls.length === 1) {
      return Response.json({
        ok: true,
        sandboxes: [{ id: "bx_one", state: "ready", labels: { "fleetguard.run-id": "run-test-123" } }],
        pageInfo: { hasMore: true, nextCursor: "cursor-2", limit: 200 },
      });
    }
    return Response.json({
      ok: true,
      sandboxes: [{ id: "bx_two", state: "archived", labels: { "fleetguard.run-id": "run-test-123" } }],
      pageInfo: { hasMore: false, nextCursor: null, limit: 200 },
    });
  };
  const provider = new BoatProvider({ apiKey: "boat_test_key", fetchImplementation });

  const sandboxes = await provider.listSandboxes({ labels: { "fleetguard.run-id": "run-test-123" } });

  assert.equal(sandboxes.length, 2);
  assert.equal(urls.length, 2);
  assert.match(urls[0] ?? "", /label=fleetguard\.run-id%3Drun-test-123/);
  assert.match(urls[0] ?? "", /include=labels/);
  assert.match(urls[1] ?? "", /cursor=cursor-2/);
});

test("boat list fails closed when pagination cursor is missing", async () => {
  const fetchImplementation: typeof fetch = async () => Response.json({
    ok: true,
    sandboxes: [],
    pageInfo: { hasMore: true, nextCursor: null },
  });
  const provider = new BoatProvider({ apiKey: "boat_test_key", fetchImplementation });

  await assert.rejects(() => provider.listSandboxes(), /nextCursor/);
});

test("boat provider rejects unsafe base URLs", () => {
  assert.throws(() => new BoatProvider({ apiKey: "boat_test_key", baseUrl: "http://boat.dev/api/v1" }), /HTTPS/);
  assert.throws(() => new BoatProvider({ apiKey: "boat_test_key", baseUrl: "https://user:pass@boat.dev/api/v1" }), /userinfo/);
});
