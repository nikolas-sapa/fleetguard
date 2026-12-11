import { connection } from "next/server";
import { getFleet } from "@/lib/fleet/server";

const noStoreHeaders = { "Cache-Control": "no-store" };

export async function GET() {
  await connection();
  try {
    return Response.json(getFleet().snapshot(), { headers: noStoreHeaders });
  } catch {
    return Response.json({ error: "fleet_unavailable" }, { status: 503, headers: noStoreHeaders });
  }
}
