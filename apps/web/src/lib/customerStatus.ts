import type { PrismaClient } from "@prisma/client";

type Tx = Pick<
  PrismaClient,
  "customerPass" | "customer" | "sale" | "membership"
>;

export async function recomputeCustomerGlobalStatus(
  tx: Tx,
  customerId: string,
) {
  const now = new Date();

  // Mark expired passes.
  await tx.customerPass.updateMany({
    where: {
      customerId,
      status: "active",
      expiresAt: { lt: now },
    },
    data: { status: "expired" },
  });

  const activePass = await tx.customerPass.findFirst({
    where: {
      customerId,
      status: "active",
      remainingSessions: { gt: 0 },
      OR: [{ expiresAt: null }, { expiresAt: { gte: now } }],
    },
    select: { id: true },
  });

  if (activePass) {
    await tx.customer.update({
      where: { id: customerId },
      data: { globalStatus: "memberActive" },
    });
    return;
  }

  const activeMembership = await tx.membership.findFirst({
    where: {
      customerId,
      status: "active",
      OR: [{ endedAt: null }, { endedAt: { gte: now } }],
    },
    select: { id: true },
  });

  if (activeMembership) {
    await tx.customer.update({
      where: { id: customerId },
      data: { globalStatus: "memberActive" },
    });
    return;
  }

  const anyMembership = await tx.membership.findFirst({
    where: { customerId },
    select: { id: true },
  });

  const anyNonTrialSale = await tx.sale.findFirst({
    where: {
      customerId,
      NOT: {
        package: { name: { contains: "Trial" } },
      },
    },
    select: { id: true },
  });

  if (anyNonTrialSale || anyMembership) {
    await tx.customer.update({
      where: { id: customerId },
      data: { globalStatus: "memberInactive" },
    });
    return;
  }

  const anyTrialPaidSale = await tx.sale.findFirst({
    where: {
      customerId,
      package: { name: { contains: "Trial" } },
    },
    select: { id: true },
  });

  await tx.customer.update({
    where: { id: customerId },
    data: { globalStatus: anyTrialPaidSale ? "trialPaid" : "trialFree" },
  });
}
