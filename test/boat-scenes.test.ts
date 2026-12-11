import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import test from "node:test";

const tsx = join(process.cwd(), "node_modules", ".bin", "tsx");

function renderScene(scene: string) {
  return execFileSync(tsx, ["scripts/boat-scenes.ts", "--once", `--scene=${scene}`], {
    cwd: process.cwd(),
    encoding: "utf8",
    env: { ...process.env, NO_COLOR: "1" },
  });
}

test("burst scene reaches the documented mock incident count", () => {
  const output = renderScene("burst");
  assert.match(output, /requested 96\/96 machines/);
  assert.match(output, /7 admitted · 89 blocked/);
  assert.match(output, /mock only · no real burst\/load/);
});

test("kill switch scene shows the tripped state", () => {
  const output = renderScene("kill");
  assert.match(output, /KILL SWITCH TRIPPED/);
  assert.match(output, /rogue workers stopping · creates blocked/);
});

test("ttl scene ends with provider-confirmed ledger evidence", () => {
  const output = renderScene("ttl");
  assert.match(output, /01 machine\.ttl/);
  assert.match(output, /02 machine\.archived/);
  assert.match(output, /provider confirmed stopped · ledger receipt retained/);
});

test("recovery scene ends with provider-confirmed orphan stop", () => {
  const output = renderScene("recovery");
  assert.match(output, /orphan in ledger · provider confirmed stop/);
  assert.match(output, /restart recovery does not blindly retry create/);
});

test("scene output keeps the mock evidence boundary visible", () => {
  for (const scene of ["quota", "containment", "offline"]) {
    const output = renderScene(scene);
    assert.match(output, /MOCK INCIDENT REPLAY · NO PROVIDER CALLS/);
    assert.match(output, /mock visual · evidence \/api\/state \+ tests/);
  }
});
