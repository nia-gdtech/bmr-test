"use server";

import { prisma } from "@/lib/db";
import { requireBranchId, requireRole } from "@/lib/auth";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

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

  if (
    scopedBranchId &&
    customer.branchId &&
    customer.branchId !== scopedBranchId
  ) {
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

export async function uploadAssessmentImageAction(
  customerId: string,
  formData: FormData,
) {
  const role = await requireRole();
  const canUpload = role === "admin" || role === "cs" || role === "trainer";
  if (!canUpload) {
    redirect(`/customers/${customerId}?error=forbidden`);
  }

  const file = formData.get("image");
  if (!(file instanceof File)) {
    redirect(`/customers/${customerId}?error=missing_image`);
  }

  if (!file.type.startsWith("image/")) {
    redirect(`/customers/${customerId}?error=invalid_image_type`);
  }

  // Limit to ~10MB
  if (file.size > 10 * 1024 * 1024) {
    redirect(`/customers/${customerId}?error=image_too_large`);
  }

  const notes = String(formData.get("notes") ?? "").trim() || null;

  const extFromName = (() => {
    const base = file.name || "";
    const idx = base.lastIndexOf(".");
    if (idx === -1) return "";
    const ext = base.slice(idx + 1).toLowerCase();
    return /^[a-z0-9]{1,8}$/.test(ext) ? ext : "";
  })();

  const ext = extFromName || (file.type === "image/png" ? "png" : "jpg");
  const safeFileName = `${Date.now()}-${Math.random().toString(16).slice(2)}.${ext}`;

  const uploadDir = path.join(
    process.cwd(),
    "public",
    "uploads",
    "assessments",
    customerId,
  );
  await mkdir(uploadDir, { recursive: true });

  const buf = Buffer.from(await file.arrayBuffer());
  const diskPath = path.join(uploadDir, safeFileName);
  await writeFile(diskPath, buf);

  const imageUrl = `/uploads/assessments/${customerId}/${safeFileName}`;

  await prisma.assessmentImage.create({
    data: {
      customerId,
      imageUrl,
      notes,
      uploadedByRole: role as never,
    },
  });

  revalidatePath(`/customers/${customerId}`);
  redirect(`/customers/${customerId}#assessment-images`);
}
