"use server";

import { prisma } from "@/lib/db";
import { getRole } from "@/lib/auth";
import { revalidatePath } from "next/cache";

function parseNumberOrZero(value: FormDataEntryValue | null): number {
  if (value == null) return 0;
  const s = String(value).trim();
  if (!s) return 0;
  const n = Number(s);
  if (!Number.isFinite(n)) return 0;
  return n;
}

export async function upsertBusinessKpiYearTargetAction(formData: FormData) {
  const role = await getRole();
  if (role !== "admin" && role !== "management") {
    throw new Error("Forbidden");
  }

  const branchId = String(formData.get("branchId") ?? "").trim();
  if (!branchId) {
    throw new Error("Missing branchId");
  }

  const fyEndYear = Math.trunc(parseNumberOrZero(formData.get("fyEndYear")));
  if (!Number.isFinite(fyEndYear) || fyEndYear < 2000 || fyEndYear > 3000) {
    throw new Error("Invalid fyEndYear");
  }

  const data = {
    trialDone: Math.trunc(parseNumberOrZero(formData.get("target.trialDone"))),
    ticketBuyers: Math.trunc(
      parseNumberOrZero(formData.get("target.ticketBuyers")),
    ),
    ticketBuyersRenewal: Math.trunc(
      parseNumberOrZero(formData.get("target.ticketBuyersRenewal")),
    ),
    ticketBuyRateNewPct: parseNumberOrZero(
      formData.get("target.ticketBuyRateNewPct"),
    ),
    ticketBuyRateRenewalPct: parseNumberOrZero(
      formData.get("target.ticketBuyRateRenewalPct"),
    ),
    activeMembers: Math.trunc(
      parseNumberOrZero(formData.get("target.activeMembers")),
    ),
    conductHours: parseNumberOrZero(formData.get("target.conductHours")),
    withdrawalsNotRenewed: Math.trunc(
      parseNumberOrZero(formData.get("target.withdrawalsNotRenewed")),
    ),
    avgVisitsPerMonth: parseNumberOrZero(
      formData.get("target.avgVisitsPerMonth"),
    ),
    customerUnitPrice: Math.trunc(
      parseNumberOrZero(formData.get("target.customerUnitPrice")),
    ),
    oneSessionUnitPrice: Math.trunc(
      parseNumberOrZero(formData.get("target.oneSessionUnitPrice")),
    ),
    totalSalesAmount: Math.trunc(
      parseNumberOrZero(formData.get("target.totalSalesAmount")),
    ),
  };

  await prisma.businessKpiYearTarget.upsert({
    where: { branchId_fyEndYear: { branchId, fyEndYear } },
    create: { branchId, fyEndYear, ...data },
    update: data,
  });

  revalidatePath("/kpi");
}
