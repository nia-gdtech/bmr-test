"use server";

import { prisma } from "@/lib/db";
import { redirect } from "next/navigation";
import { recomputeCustomerGlobalStatus } from "@/lib/customerStatus";
import { requireBranchId, requireRole } from "@/lib/auth";
import { can } from "@/lib/permissions";

type PassInfo = {
  totalSessions: number;
  expiresAt: Date | null;
  isTrial: boolean;
};

function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}

/**
 * Compute pass info from package fields instead of parsing name.
 * Falls back to name parsing only if package fields are not set.
 */
function getPassInfoFromPackage(
  pkg: { name: string; sessions: number; validityMonths: number },
  saleDate: Date,
): PassInfo {
  const normalized = pkg.name.toLowerCase();
  const isTrial = normalized.includes("trial");

  // Use package.sessions field (default 1 if not set)
  const totalSessions = pkg.sessions > 0 ? pkg.sessions : 1;

  // Use package.validityMonths field to compute expiry
  const expiresAt =
    pkg.validityMonths > 0 ? addMonths(saleDate, pkg.validityMonths) : null;

  return { totalSessions, expiresAt, isTrial };
}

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

function periodYYMM(d: Date): string {
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${yy}${mm}`;
}

function formatInvoiceNumber(
  branchCode: string,
  yymm: string,
  seq: number,
): string {
  return `BM${branchCode}-${yymm}/${String(seq).padStart(4, "0")}`;
}

async function allocateInvoiceNumber(
  tx: typeof prisma,
  args: { branchId: string; issuedAt: Date },
) {
  const { branchId, issuedAt } = args;
  const yymm = periodYYMM(issuedAt);

  const branch = await tx.branch.findUnique({
    where: { id: branchId },
    select: { code: true },
  });

  const branchCode = (branch?.code || "XXX").toUpperCase();

  const seqRow = await tx.invoiceSequence.upsert({
    where: { branchId_period: { branchId, period: yymm } },
    create: { branchId, period: yymm, next: 2 },
    update: { next: { increment: 1 } },
    select: { next: true },
  });

  const seq = seqRow.next - 1;
  return formatInvoiceNumber(branchCode, yymm, seq);
}

export async function createSaleAction(formData: FormData) {
  const role = await requireRole();
  if (!can(role, "sales.create")) {
    redirect("/sales?error=forbidden");
  }
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  const branchId = String(formData.get("branchId") ?? "").trim();
  const customerIdRaw = String(formData.get("customerId") ?? "").trim();
  const customerName = String(formData.get("customerName") ?? "").trim();
  const customerPhone = String(formData.get("customerPhone") ?? "").trim();
  const customerEmail = String(formData.get("customerEmail") ?? "").trim();
  const packageId = String(formData.get("packageId") ?? "").trim();
  const saleTypeRaw = String(formData.get("saleType") ?? "new").trim();
  const promoIdRaw = String(formData.get("promoId") ?? "").trim();

  const saleType = saleTypeRaw === "renewal" ? "renewal" : "new";
  const errorBase = `/sales?mode=${saleType}`;

  if (!branchId) redirect(`${errorBase}&error=missing_branch`);

  if (scopedBranchId && branchId !== scopedBranchId) {
    redirect(`${errorBase}&error=branch_forbidden`);
  }

  const customerId = customerIdRaw;
  if (saleType === "renewal") {
    if (!customerId) redirect(`${errorBase}&error=missing_customer`);
  } else {
    if (!customerId && !customerName)
      redirect(`${errorBase}&error=missing_customer`);
  }
  if (!packageId) redirect(`${errorBase}&error=missing_package`);

  const saleDate = parseOptionalDate(formData.get("date")) ?? new Date();
  const discount = parseOptionalInt(formData.get("discount"));
  const paymentMethod =
    String(formData.get("paymentMethod") ?? "").trim() || null;
  const notes = String(formData.get("notes"))?.trim() || null;

  const promoId = promoIdRaw ? promoIdRaw : null;

  const created = await prisma.$transaction(async (tx) => {
    const resolvedCustomerId = customerId
      ? customerId
      : (
          await tx.customer.create({
            data: {
              fullName: customerName,
              phone: customerPhone || null,
              email: customerEmail || null,
              branchId,
              status: "active",
              globalStatus: "trialFree",
            },
            select: { id: true },
          })
        ).id;

    const pkg = await tx.package.findUnique({
      where: { id: packageId },
      select: { basePrice: true, status: true, name: true, sessions: true, validityMonths: true },
    });

    if (!pkg || pkg.status !== "active") {
      redirect(`${errorBase}&error=invalid_package`);
    }

    const basePrice = pkg.basePrice;
    const passInfo = getPassInfoFromPackage(pkg, saleDate);
    let discountAmount = discount && discount > 0 ? discount : 0;

    if (promoId) {
      const promo = await tx.promo.findUnique({
        where: { id: promoId },
        select: {
          status: true,
          type: true,
          value: true,
          validFrom: true,
          validTo: true,
        },
      });

      const now = new Date();
      const isActive =
        promo?.status === "active" &&
        (!promo.validFrom || promo.validFrom <= now) &&
        (!promo.validTo || promo.validTo >= now);

      if (promo && isActive) {
        if (promo.type === "amount") {
          discountAmount += Math.max(0, promo.value);
        } else {
          const pct = Math.max(0, promo.value);
          discountAmount += Math.round((basePrice * pct) / 100);
        }
      }
    }

    const finalPrice = Math.max(0, basePrice - discountAmount);

    const issuedAt = new Date();

    // Basic retry in case of unique conflicts under concurrency.
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const number = await allocateInvoiceNumber(tx as typeof prisma, {
          branchId,
          issuedAt,
        });

        const sale = await tx.sale.create({
          data: {
            date: saleDate,
            branchId,
            customerId: resolvedCustomerId,
            packageId,
            saleType,
            basePrice,
            discount: discountAmount || null,
            promoId,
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

        // Create pass/ticket (used to determine active vs inactive member).
        await tx.customerPass.create({
          data: {
            customerId: resolvedCustomerId,
            saleId: sale.id,
            totalSessions: passInfo.totalSessions,
            remainingSessions: passInfo.totalSessions,
            expiresAt: passInfo.expiresAt,
            status: "active",
          },
        });

        // Status logic:
        // - Trial purchase -> trialPaid
        // - Any non-trial ticket purchase -> memberActive
        await tx.customer.update({
          where: { id: resolvedCustomerId },
          data: {
            globalStatus: passInfo.isTrial ? "trialPaid" : "memberActive",
          },
        });

        // Also normalize based on pass expiry/exhaustion.
        await recomputeCustomerGlobalStatus(
          tx as typeof prisma,
          resolvedCustomerId,
        );

        return sale;
      } catch (err) {
        if (attempt === 2) throw err;
      }
    }

    throw new Error("FAILED_TO_CREATE_SALE");
  });

  redirect(`/sales/${created.id}`);
}
