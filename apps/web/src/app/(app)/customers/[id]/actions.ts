"use server";

import { prisma } from "@/lib/db";
import { requireBranchId, requireRole } from "@/lib/auth";
import { redirect } from "next/navigation";

export async function deleteCustomerAction(customerId: string) {
  const role = await requireRole();
  const canWrite = role === "admin" || role === "cs";

  if (!canWrite) {
    redirect(`/customers/${customerId}?error=forbidden`);
  }

  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  const customer = await prisma.customer.findUnique({
    where: { id: customerId },
    select: { id: true, branchId: true },
  });

  if (!customer) {
    redirect(`/customers?error=not_found`);
  }

  if (scopedBranchId && customer.branchId && customer.branchId !== scopedBranchId) {
    redirect(`/customers/${customerId}?error=branch_forbidden`);
  }

  try {
    await prisma.$transaction(async (tx) => {
      // Sales has a FK to customer without onDelete cascade.
      // Delete sales first; invoice/pass will cascade from sale.
      await tx.sale.deleteMany({ where: { customerId } });

      // Clear reservations linked to this customer.
      await tx.memberReservation.deleteMany({ where: { customerId } });
      await tx.trialReservation.deleteMany({ where: { customerId } });

      await tx.customer.delete({ where: { id: customerId } });
    });
  } catch {
    redirect(`/customers/${customerId}?error=delete_failed`);
  }

  redirect("/customers");
}
