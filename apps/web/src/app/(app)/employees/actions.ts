"use server";

import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { can } from "@/lib/permissions";

function parseOptionalDate(value: FormDataEntryValue | null): Date | null {
  if (!value) return null;
  const s = String(value).trim();
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseOptionalString(value: FormDataEntryValue | null): string | null {
  if (!value) return null;
  const s = String(value).trim();
  return s ? s : null;
}

export async function createEmployeeAction(formData: FormData) {
  const role = await requireRole();
  if (!can(role, "employees.manage")) {
    redirect("/employees?error=forbidden");
  }
  const name = String(formData.get("name") ?? "").trim();
  const branchId = String(formData.get("branchId") ?? "").trim();
  const roleLabel = String(formData.get("roleLabel") ?? "").trim();
  const status = String(formData.get("status") ?? "active").trim();

  if (!name) redirect("/employees/new?error=missing_name");
  if (!branchId) redirect("/employees/new?error=missing_branch");
  if (!roleLabel) redirect("/employees/new?error=missing_role");

  const created = await prisma.employee.create({
    data: {
      name,
      branchId,
      roleLabel,
      status: status === "inactive" ? "inactive" : "active",
      address: parseOptionalString(formData.get("address")),
      phone: parseOptionalString(formData.get("phone")),
      email: parseOptionalString(formData.get("email")),
      ktp: parseOptionalString(formData.get("ktp")),
      npwp: parseOptionalString(formData.get("npwp")),
      birthDate: parseOptionalDate(formData.get("birthDate")),
      emergencyName: parseOptionalString(formData.get("emergencyName")),
      emergencyPhone: parseOptionalString(formData.get("emergencyPhone")),
      bankName: parseOptionalString(formData.get("bankName")),
      bankAccountNumber: parseOptionalString(formData.get("bankAccountNumber")),
    },
    select: { id: true },
  });

  redirect(`/employees/${created.id}`);
}

export async function updateEmployeeAction(
  employeeId: string,
  formData: FormData,
) {
  const role = await requireRole();
  if (!can(role, "employees.manage")) {
    redirect(`/employees/${employeeId}?error=forbidden`);
  }
  const name = String(formData.get("name") ?? "").trim();
  const branchId = String(formData.get("branchId") ?? "").trim();
  const roleLabel = String(formData.get("roleLabel") ?? "").trim();
  const status = String(formData.get("status") ?? "active").trim();

  if (!name) redirect(`/employees/${employeeId}/edit?error=missing_name`);
  if (!branchId) redirect(`/employees/${employeeId}/edit?error=missing_branch`);
  if (!roleLabel) redirect(`/employees/${employeeId}/edit?error=missing_role`);

  await prisma.employee.update({
    where: { id: employeeId },
    data: {
      name,
      branchId,
      roleLabel,
      status: status === "inactive" ? "inactive" : "active",
      address: parseOptionalString(formData.get("address")),
      phone: parseOptionalString(formData.get("phone")),
      email: parseOptionalString(formData.get("email")),
      ktp: parseOptionalString(formData.get("ktp")),
      npwp: parseOptionalString(formData.get("npwp")),
      birthDate: parseOptionalDate(formData.get("birthDate")),
      emergencyName: parseOptionalString(formData.get("emergencyName")),
      emergencyPhone: parseOptionalString(formData.get("emergencyPhone")),
      bankName: parseOptionalString(formData.get("bankName")),
      bankAccountNumber: parseOptionalString(formData.get("bankAccountNumber")),
    },
  });

  redirect(`/employees/${employeeId}`);
}

export async function deleteEmployeeAction(employeeId: string) {
  const role = await requireRole();
  if (role !== "admin") {
    redirect(`/employees/${employeeId}?error=forbidden`);
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.classSession.updateMany({
        where: { trainerId: employeeId },
        data: { trainerId: null },
      });
      await tx.trialReservation.updateMany({
        where: { trainerId: employeeId },
        data: { trainerId: null },
      });
      await tx.memberReservation.updateMany({
        where: { trainerId: employeeId },
        data: { trainerId: null },
      });
      await tx.assessmentImage.updateMany({
        where: { uploadedByEmployeeId: employeeId },
        data: { uploadedByEmployeeId: null },
      });

      await tx.employee.delete({ where: { id: employeeId } });
    });
  } catch {
    redirect(`/employees/${employeeId}?error=delete_failed`);
  }

  redirect("/employees");
}

export async function updateSessionBookingNotesAction(
  bookingId: string,
  employeeId: string,
  formData: FormData,
) {
  const role = await requireRole();
  const canWrite = role === "admin" || role === "cs" || role === "trainer";
  if (!canWrite) {
    redirect(`/employees/${employeeId}?error=forbidden`);
  }

  const notes = String(formData.get("notes") ?? "").trim() || null;
  await prisma.sessionBooking.update({
    where: { id: bookingId },
    data: { notes },
  });

  revalidatePath(`/employees/${employeeId}`);
  redirect(`/employees/${employeeId}#conduct-history`);
}
