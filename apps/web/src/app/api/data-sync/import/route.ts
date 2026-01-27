import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { importDataBaseBemoreZip } from "@/lib/dataSync/importDataBaseBemoreZip";
import { importPrismaTsvZip } from "@/lib/dataSync/importPrismaTsvZip";
import JSZip from "jszip";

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

  const wipeExistingRaw = form.get("wipeExisting");
  const wipeExisting = wipeExistingRaw !== "false";

  const buf = Buffer.from(await file.arrayBuffer());

  try {
    // Auto-detect ZIP content: prefer TSV pipeline if any .tsv exists.
    const zip = await JSZip.loadAsync(buf);
    let hasTsv = false;
    zip.forEach((path, entry) => {
      if (entry.dir) return;
      if (path.toLowerCase().endsWith(".tsv")) hasTsv = true;
    });

    const stats = hasTsv
      ? await importPrismaTsvZip({ zipBuffer: buf, prisma, wipeExisting })
      : await importDataBaseBemoreZip({ zipBuffer: buf, prisma, wipeExisting });

    return Response.json({ ok: true, stats });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
