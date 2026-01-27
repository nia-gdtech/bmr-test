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

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  const sale = await prisma.sale.findUnique({
    where: { id },
    include: {
      invoice: true,
      customer: true,
      branch: true,
      package: true,
      promo: true,
    },
  });

  if (!sale) {
    return new Response("Not found", { status: 404 });
  }

  const doc = new PDFDocument({ size: "A4", margin: 48 });

  doc.fontSize(18).text("BeMore - Invoice", { align: "left" });
  doc.moveDown(0.5);
  doc
    .fontSize(10)
    .fillColor("#666")
    .text(`Generated: ${new Date().toLocaleString()}`);
  doc.fillColor("#000");

  doc.moveDown();
  doc.fontSize(12).text("Invoice", { underline: true });
  doc.moveDown(0.25);
  doc.fontSize(11);
  doc.text(`Number: ${sale.invoice?.number ?? "-"}`);
  doc.text(
    `Issued: ${sale.invoice?.issuedAt ? new Date(sale.invoice.issuedAt).toLocaleString() : "-"}`,
  );
  doc.text(`Sale Date: ${new Date(sale.date).toLocaleDateString()}`);

  doc.moveDown();
  doc.fontSize(12).text("Customer", { underline: true });
  doc.moveDown(0.25);
  doc.fontSize(11);
  doc.text(`Name: ${sale.customer.fullName}`);
  doc.text(`Phone: ${sale.customer.phone ?? "-"}`);

  doc.moveDown();
  doc.fontSize(12).text("Details", { underline: true });
  doc.moveDown(0.25);
  doc.fontSize(11);
  doc.text(`Branch: ${sale.branch.code ?? sale.branch.name}`);
  doc.text(`Package: ${sale.package.name}`);
  doc.text(`Sale Type: ${sale.saleType}`);
  doc.text(`Base Price: ${sale.basePrice.toLocaleString()}`);
  doc.text(`Discount: ${(sale.discount ?? 0).toLocaleString()}`);
  if (sale.promo) {
    doc.text(
      `Promo: ${sale.promo.name} (${sale.promo.type} ${sale.promo.value})`,
    );
  }
  doc.text(`Final Price: ${sale.finalPrice.toLocaleString()}`);
  doc.text(
    `Payment: ${sale.paymentStatus}${sale.paymentMethod ? ` (${sale.paymentMethod})` : ""}`,
  );

  if (sale.notes) {
    doc.moveDown();
    doc.fontSize(12).text("Notes", { underline: true });
    doc.moveDown(0.25);
    doc.fontSize(11).text(sale.notes);
  }

  const buf = await docToBuffer(doc);
  const body = new Uint8Array(buf);
  const filename = `invoice-${sale.invoice?.number ?? sale.id}.pdf`;

  return new Response(body, {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename=\"${filename}\"`,
      "cache-control": "no-store",
    },
  });
}
