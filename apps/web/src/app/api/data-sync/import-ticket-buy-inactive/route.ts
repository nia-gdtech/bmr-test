import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { importTicketBuyInactiveXlsx } from "@/lib/dataSync/importTicketBuyInactiveXlsx";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let role: string;
  try {
    role = await requireRole();
  } catch {
    return new Response("Unauthorized", { status: 401 });
  }

  if (role !== "admin") {
    return new Response("Forbidden", { status: 403 });
  }

  const form = await req.formData();
  const file = form.get("file");

  if (!file || !(file instanceof File)) {
    return new Response("Missing file", { status: 400 });
  }

  const wipeExistingSalesRaw = String(
    form.get("wipeExistingSales") ?? "false",
  ).trim();
  const wipeExistingSales = wipeExistingSalesRaw === "true";

  const buf = Buffer.from(await file.arrayBuffer());

  try {
    const stats = await importTicketBuyInactiveXlsx({
      xlsxBuffer: buf,
      prisma,
      wipeExistingSales,
    });

    return Response.json({ ok: true, stats });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
