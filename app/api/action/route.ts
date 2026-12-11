import { createHash, timingSafeEqual } from "node:crypto";

import { runReadOnlyPreflight, verifyRunCleanup } from "@/lib/fleet/boat-safety";
import { fleetRunId, getFleet } from "@/lib/fleet/server";

type Action = "normal" | "chaos" | "reset" | "teardown" | "preflight" | "verify_cleanup";

const noStoreHeaders = { "Cache-Control": "no-store" };

function jsonError(error: string, status: number) {
  return Response.json({ error }, { status, headers: noStoreHeaders });
}


function tokenMatches(presented: string | null, expected: string) {
  if (!presented) return false;
  const presentedHash = createHash("sha256").update(presented).digest();
  const expectedHash = createHash("sha256").update(expected).digest();
  return timingSafeEqual(presentedHash, expectedHash);
}

function operatorAuthorized(request: Request) {
  const expected = process.env.FLEET_OPERATOR_TOKEN;
  if (!expected) return true;
  const bearer = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1] ?? null;
  return tokenMatches(request.headers.get("x-fleetguard-token") ?? bearer, expected);
}

function validAction(value: unknown): value is Action {
  return value === "normal" || value === "chaos" || value === "reset" || value === "teardown" || value === "preflight" || value === "verify_cleanup";
}

export async function POST(request: Request) {
  if (!operatorAuthorized(request)) return jsonError("operator authentication required", 401);

  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") return jsonError("expected application/json", 415);

  const origin = request.headers.get("origin");
  if (origin) {
    try {
      if (new URL(origin).host !== request.headers.get("host")) return jsonError("origin mismatch", 403);
    } catch {
      return jsonError("invalid origin", 403);
    }
  }

  const body: unknown = await request.json().catch(() => undefined);
  if (typeof body !== "object" || body === null || !("action" in body)) return jsonError("invalid JSON object", 400);

  const action = (body as { action?: unknown }).action;
  if (!validAction(action)) return jsonError("unknown action", 400);

  try {
    const fleet = getFleet();
    if (action === "normal") fleet.submitNormalFleet();
    else if (action === "chaos") fleet.submitChaosLoop();
    else if (action === "teardown") fleet.teardown();
    else if (action === "reset") fleet.reset();
    else if (action === "preflight") return Response.json(await runReadOnlyPreflight(fleet.providerForSafetyChecks(), fleetRunId()), { headers: noStoreHeaders });
    else return Response.json(await verifyRunCleanup(fleet.providerForSafetyChecks(), fleetRunId()), { headers: noStoreHeaders });
    return Response.json(fleet.snapshot(), { headers: noStoreHeaders });
  } catch {
    return jsonError("fleet_unavailable", 503);
  }
}
