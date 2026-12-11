#!/usr/bin/env node
import { BoatProvider } from "../lib/fleet/boat-provider";
import { runReadOnlyPreflight, verifyRunCleanup } from "../lib/fleet/boat-safety";

const apiKey = process.env.BOAT_API_KEY ?? "";
const runId = process.env.FLEET_RUN_ID ?? "";
const ttlSeconds = 120;
const stopTimeoutMs = 240_000;
const verifyOnly = process.argv.includes("--verify-only");
const sandboxArg = process.argv.find((arg) => arg.startsWith("--sandbox="));
const verifySandboxId = sandboxArg ? sandboxArg.slice("--sandbox=".length) : undefined;

function fail(message: string, code = 1): never {
  console.error(`boat smoke failed: ${message}`);
  process.exit(code);
}
function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function terminal(state: string) {
  return state === "archived" || state === "cancelled" || state === "error";
}

if (apiKey.length === 0) fail("BOAT_API_KEY is not set in this shell. Set it locally; never paste it into chat or commit it.");
if (!runId || !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,120}$/.test(runId)) fail("Set an explicit valid FLEET_RUN_ID for this smoke run.");
if ((process.env.FLEET_OPERATOR_TOKEN ?? "").length < 16) fail("Set FLEET_OPERATOR_TOKEN to at least 16 characters, matching the real-mode server policy.");

async function main() {
  const provider = new BoatProvider({ apiKey, baseUrl: process.env.BOAT_API_BASE, runId });
  const startedAt = new Date().toISOString();
  console.log(`boat smoke: run ${runId}, one small sandbox, ttl ${ttlSeconds}s, no chaos/load/scale`);

  const preflight = await runReadOnlyPreflight(provider, runId);
  console.log(`preflight: ${preflight.ok ? "pass" : "fail"}`);
  for (const check of preflight.checks) console.log(`  ${check.ok ? "ok" : "fail"} ${check.name}: ${check.detail}`);
  if (!preflight.ok) fail("read-only preflight did not pass", 2);

  if (verifyOnly) {
    let statusState: string | undefined;
    let terminalFailure: string | undefined;
    if (verifySandboxId) {
      let status = await provider.status(verifySandboxId);
      const stopDeadline = Date.now() + stopTimeoutMs;
      while (!terminal(status.state) && Date.now() < stopDeadline) {
        await sleep(3_000);
        status = await provider.status(verifySandboxId).catch(() => status);
      }
      statusState = status.state;
      console.log(`verify-only sandbox ${verifySandboxId} state: ${status.state}`);
      if (!terminal(status.state)) terminalFailure = `sandbox ${verifySandboxId} did not reach a terminal state within 240s`;
    } else {
      console.log("verify-only: no sandbox id supplied; checking run-label inventory only");
    }
    const cleanup = await verifyRunCleanup(provider, runId, 1);
    console.log(`cleanup verification: ${cleanup.ok ? "pass" : "fail"} · ${cleanup.detail}`);
    if (cleanup.unresolved.length > 0) {
      for (const item of cleanup.unresolved) console.log(`  unresolved ${item.id}: ${item.state}`);
    }
    console.log(JSON.stringify({ startedAt, finishedAt: new Date().toISOString(), runId, sandboxId: verifySandboxId ?? null, state: statusState ?? null, cleanupOk: cleanup.ok, terminalFailure, verifyOnly: true }, null, 2));
    if (!cleanup.ok) process.exitCode = 4;
    else if (terminalFailure) process.exitCode = 3;
    return;
  }

  let externalId: string | undefined;
  let createAttempted = false;
  let terminalFailure: string | undefined;
  try {
    createAttempted = true;
    const created = await provider.create({
      jobId: `cli-smoke-${runId}`,
      userId: "local-operator",
      size: "small",
      ttlSeconds,
      rogue: false,
      idempotencyKey: `cli-smoke:${runId}:1`,
      sequence: 1,
    });
    externalId = created.externalId;
    console.log(`create: accepted sandbox ${externalId}`);

    const readyDeadline = Date.now() + 75_000;
    let status = await provider.status(externalId);
    while (!terminal(status.state) && status.state !== "ready" && status.state !== "running" && Date.now() < readyDeadline) {
      await sleep(3_000);
      status = await provider.status(externalId);
    }
    console.log(`state before stop: ${status.state}`);

    await provider.stop(externalId);
    console.log("stop: requested");
    const stopDeadline = Date.now() + stopTimeoutMs;
    status = await provider.status(externalId).catch(() => status);
    while (!terminal(status.state) && Date.now() < stopDeadline) {
      await sleep(3_000);
      status = await provider.status(externalId).catch(() => status);
    }
    console.log(`state after stop: ${status.state}`);
    if (!terminal(status.state)) terminalFailure = `sandbox ${externalId} did not reach a terminal state within 240s`;
  } finally {
    if (!externalId) console.log("create did not return a sandbox id; inventory verification still runs because the response may have been lost after acceptance");
    const cleanup = await verifyRunCleanup(provider, runId, createAttempted ? 1 : 0);
    console.log(`cleanup verification: ${cleanup.ok ? "pass" : "fail"} · ${cleanup.detail}`);
    if (cleanup.unresolved.length > 0) {
      for (const item of cleanup.unresolved) console.log(`  unresolved ${item.id}: ${item.state}`);
    }
    console.log(JSON.stringify({ startedAt, finishedAt: new Date().toISOString(), runId, sandboxId: externalId ?? null, cleanupOk: cleanup.ok, terminalFailure }, null, 2));
    if (!cleanup.ok) process.exitCode = 4;
    else if (terminalFailure) process.exitCode = 3;
  }
}

main().catch((error) => {
  fail(error instanceof Error ? error.message : "unknown smoke harness error");
});
