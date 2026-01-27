import { prisma } from "@/lib/db";
import PDFDocument from "pdfkit";

export const runtime = "nodejs";

function docToBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}

function safeString(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  return JSON.stringify(v);
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  const customer = await prisma.customer.findUnique({
    where: { id },
    include: { counseling: true, branch: true },
  });

  if (!customer) {
    return new Response("Not found", { status: 404 });
  }

  const doc = new PDFDocument({ size: "A4", margin: 48 });

  doc.fontSize(18).text("BeMore - Counseling Sheet", { align: "left" });
  doc.moveDown(0.5);
  doc
    .fontSize(10)
    .fillColor("#666")
    .text(`Generated: ${new Date().toLocaleString()}`);
  doc.fillColor("#000");

  doc.moveDown();
  doc.fontSize(12).text("Member", { underline: true });
  doc.moveDown(0.25);
  doc.fontSize(11);
  doc.text(`Name: ${customer.fullName}`);
  doc.text(`Phone: ${customer.phone ?? "-"}`);
  doc.text(`Email: ${customer.email ?? "-"}`);
  doc.text(`Branch: ${customer.branch?.code ?? customer.branch?.name ?? "-"}`);
  doc.text(`Gender: ${customer.gender ?? "-"}`);
  doc.text(
    `DOB: ${customer.dateOfBirth ? new Date(customer.dateOfBirth).toLocaleDateString() : "-"}`,
  );

  doc.moveDown();
  doc.fontSize(12).text("Counseling Payload", { underline: true });
  doc.moveDown(0.25);

  if (!customer.counseling) {
    doc.fontSize(11).fillColor("#666").text("No counseling data saved.");
    doc.fillColor("#000");
  } else {
    const payload = customer.counseling.payload as unknown;
    // Keep it readable: pretty print but not too dense.
    const pretty = safeString(payload);
    doc.fontSize(9).text(pretty, { width: 500 });
  }

  const buf = await docToBuffer(doc);
  const body = new Uint8Array(buf);

  const filename = `counseling-${customer.fullName.replace(/\s+/g, "-")}.pdf`;

  return new Response(body, {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename=\"${filename}\"`,
      "cache-control": "no-store",
    },
  });
}
