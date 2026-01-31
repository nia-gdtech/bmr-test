import { prisma as prismaClient } from "@/lib/db";
import type { Prisma } from "@prisma/client";

type PrismaClientLike = typeof prismaClient;
type TxClient = Prisma.TransactionClient;

type CustomerRow = {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  branchId: string | null;
  createdAt: Date;
};

export type CustomerDedupeStats = {
  customersScanned: number;
  mergeGroups: number;
  customersMerged: number;
  customersDeactivated: number;
  warnings: string[];
};

function normalizeCustomerFullName(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  return trimmed.replace(/\s*\(\d+\)\s*$/i, "").trim();
}

function hasNumericSuffix(raw: string): boolean {
  return /\(\d+\)\s*$/i.test(raw.trim());
}

function chooseWinner(customers: CustomerRow[]): CustomerRow {
  // Prefer: has phone/email, then longer (more complete) name, then earliest created.
  return [...customers].sort((a, b) => {
    const aContact = (a.phone ? 1 : 0) + (a.email ? 1 : 0);
    const bContact = (b.phone ? 1 : 0) + (b.email ? 1 : 0);
    if (bContact !== aContact) return bContact - aContact;

    const aLen = normalizeCustomerFullName(a.fullName).length;
    const bLen = normalizeCustomerFullName(b.fullName).length;
    if (bLen !== aLen) return bLen - aLen;

    return a.createdAt.getTime() - b.createdAt.getTime();
  })[0];
}

async function mergeCustomerInto(
  tx: TxClient,
  args: { intoCustomerId: string; fromCustomerId: string },
): Promise<void> {
  const { intoCustomerId, fromCustomerId } = args;
  if (intoCustomerId === fromCustomerId) return;

  await tx.sale.updateMany({
    where: { customerId: fromCustomerId },
    data: { customerId: intoCustomerId },
  });
  await tx.customerPass.updateMany({
    where: { customerId: fromCustomerId },
    data: { customerId: intoCustomerId },
  });
  await tx.membership.updateMany({
    where: { customerId: fromCustomerId },
    data: { customerId: intoCustomerId },
  });
  await tx.sessionBooking.updateMany({
    where: { customerId: fromCustomerId },
    data: { customerId: intoCustomerId },
  });
  await tx.trialReservation.updateMany({
    where: { customerId: fromCustomerId },
    data: { customerId: intoCustomerId },
  });
  await tx.memberReservation.updateMany({
    where: { customerId: fromCustomerId },
    data: { customerId: intoCustomerId },
  });
  await tx.assessment.updateMany({
    where: { customerId: fromCustomerId },
    data: { customerId: intoCustomerId },
  });

  const counselingTarget = await tx.counselingResponse.findUnique({
    where: { customerId: intoCustomerId },
    select: { id: true },
  });
  if (!counselingTarget) {
    await tx.counselingResponse.updateMany({
      where: { customerId: fromCustomerId },
      data: { customerId: intoCustomerId },
    });
  } else {
    await tx.counselingResponse.deleteMany({
      where: { customerId: fromCustomerId },
    });
  }

  // Hide duplicate from lists.
  await tx.customer.update({
    where: { id: fromCustomerId },
    data: { status: "inactive" },
    select: { id: true },
  });
}

export async function dedupeCustomers(
  prisma: PrismaClientLike,
): Promise<CustomerDedupeStats> {
  const warnings: string[] = [];

  const customers = (await prisma.customer.findMany({
    where: { status: "active" },
    select: {
      id: true,
      fullName: true,
      phone: true,
      email: true,
      branchId: true,
      createdAt: true,
    },
    take: 50000,
  })) satisfies CustomerRow[];

  let mergeGroups = 0;
  let customersMerged = 0;
  let customersDeactivated = 0;

  const activeIds = new Set(customers.map((c) => c.id));

  const mergeGroup = async (group: CustomerRow[], reason: string) => {
    const activeGroup = group.filter((c) => activeIds.has(c.id));
    if (activeGroup.length <= 1) return;

    // Only merge when duplicates are the classic "Name (2)" style within the same branch.
    // (No cross-branch merges; no one-word/full-name heuristics.)
    const hasSuffix = activeGroup.some((c) => hasNumericSuffix(c.fullName));
    if (!hasSuffix) return;

    mergeGroups += 1;
    const winner = chooseWinner(activeGroup);
    const winnerCanonicalName = normalizeCustomerFullName(winner.fullName);
    const bestName = [...activeGroup]
      .map((c) => normalizeCustomerFullName(c.fullName))
      .sort((a, b) => b.length - a.length)[0];

    // Ensure winner has the best canonical name (outside the merge transactions).
    await prisma.customer.update({
      where: { id: winner.id },
      data: {
        fullName: bestName || winnerCanonicalName,
        phone: winner.phone || null,
        email: winner.email || null,
        status: "active",
      },
      select: { id: true },
    });

    for (const c of activeGroup) {
      if (c.id === winner.id) continue;

      // Merge each duplicate in its own transaction to avoid interactive transaction timeouts.
      await prisma.$transaction(
        async (tx) => {
          await mergeCustomerInto(tx, {
            intoCustomerId: winner.id,
            fromCustomerId: c.id,
          });
        },
        {
          maxWait: 20_000,
          timeout: 120_000,
        },
      );

      activeIds.delete(c.id);
      customersMerged += 1;
      customersDeactivated += 1;
    }

    if (activeGroup.length > 2) {
      warnings.push(
        `Merged ${activeGroup.length} customers into "${bestName}" (${reason}).`,
      );
    }
  };

  // Merge pass: same branch + exact canonical name (suffix stripped).
  const byBranchCanonical = new Map<string, CustomerRow[]>();
  for (const c of customers) {
    if (!activeIds.has(c.id)) continue;
    const canonical = normalizeCustomerFullName(c.fullName)
      .trim()
      .toLowerCase();
    if (!canonical) continue;
    const key = `${c.branchId ?? ""}::${canonical}`;
    byBranchCanonical.set(key, [...(byBranchCanonical.get(key) ?? []), c]);
  }
  for (const group of byBranchCanonical.values()) {
    if (group.length <= 1) continue;
    await mergeGroup(group, "same name + numeric suffix");
  }

  return {
    customersScanned: customers.length,
    mergeGroups,
    customersMerged,
    customersDeactivated,
    warnings,
  };
}
