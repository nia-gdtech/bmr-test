import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { dedupeCustomers } from "@/lib/dataSync/dedupeCustomers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  let role: string;
  try {
    role = await requireRole();
  } catch {
    return new Response("Unauthorized", { status: 401 });
  }

  if (role !== "admin") {
    return new Response("Forbidden", { status: 403 });
  }

  try {
    const stats = await dedupeCustomers(prisma);
    return Response.json({ ok: true, stats });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
