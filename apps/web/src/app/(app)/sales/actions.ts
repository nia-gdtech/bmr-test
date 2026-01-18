"use server";

import { prisma } from "@/lib/db";
import { redirect } from "next/navigation";

function parseOptionalDate(value: FormDataEntryValue | null): Date | null {
  if (!value) return null;
  const s = String(value).trim();
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseOptionalInt(value: FormDataEntryValue | null): number | null {
  if (!value) return null;
  const s = String(value).trim();
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n);
}

function dayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}${m}${day}`;
}

function formatInvoiceNumber(day: string, seq: number): string {
  return `INV-${day}-${String(seq).padStart(4, "0")}`;
}

async function allocateInvoiceNumber(tx: typeof prisma, issuedAt: Date) {
  const day = dayKey(issuedAt);

  // We store the next value. Returned `next` is the next available after this allocation.
  // So the allocated sequence is `next - 1`.
  const counter = await tx.invoiceCounter.upsert({
    where: { day },
    create: { day, next: 2 },
    update: { next: { increment: 1 } },
  });

  const seq = counter.next - 1;
  return formatInvoiceNumber(day, seq);
}

export async function createSaleAction(formData: FormData) {
  const branchId = String(formData.get("branchId") ?? "").trim();
  const customerId = String(formData.get("customerId") ?? "").trim();
  const packageId = String(formData.get("packageId") ?? "").trim();

  if (!branchId) redirect("/sales/new?error=missing_branch");
  if (!customerId) redirect("/sales/new?error=missing_customer");
  if (!packageId) redirect("/sales/new?error=missing_package");

  const saleDate = parseOptionalDate(formData.get("date")) ?? new Date();
  const discount = parseOptionalInt(formData.get("discount"));
  const paymentMethod =
    String(formData.get("paymentMethod") ?? "").trim() || null;
  const notes = String(formData.get("notes"))?.trim() || null;

  const created = await prisma.$transaction(async (tx) => {
    const pkg = await tx.package.findUnique({
      where: { id: packageId },
      select: { basePrice: true, status: true },
    });

    if (!pkg || pkg.status !== "active") {
      redirect("/sales/new?error=invalid_package");
    }

    const basePrice = pkg.basePrice;
    const discountAmount = discount && discount > 0 ? discount : 0;
    const finalPrice = Math.max(0, basePrice - discountAmount);

    const issuedAt = new Date();

    // Basic retry in case of unique conflicts under concurrency.
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const number = await allocateInvoiceNumber(
          tx as typeof prisma,
          issuedAt,
        );

        const sale = await tx.sale.create({
          data: {
            date: saleDate,
            branchId,
            customerId,
            packageId,
            basePrice,
            discount: discountAmount || null,
            finalPrice,
            paymentStatus: "paid",
            paymentMethod,
            notes,
            invoice: {
              create: {
                number,
                issuedAt,
              },
            },
          },
          select: { id: true },
        });

        return sale;
      } catch (err) {
        if (attempt === 2) throw err;
      }
    }

    throw new Error("FAILED_TO_CREATE_SALE");
  });

  redirect(`/sales/${created.id}`);
}
