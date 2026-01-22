"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireBranchId, requireRole } from "@/lib/auth";

function parseOptionalDate(value: FormDataEntryValue | null): Date | null {
  if (!value) return null;
  const s = String(value).trim();
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseOptionalNumber(value: FormDataEntryValue | null): number | null {
  if (!value) return null;
  const s = String(value).trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isNaN(n) ? null : n;
}

export async function createCustomerCounselingAction(formData: FormData) {
  const role = await requireRole();
  const scopedBranchId = role === "cs" || role === "trainer" ? await requireBranchId() : null;

  const fullName = String(formData.get("fullName") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim() || null;
  const email = String(formData.get("email") ?? "").trim() || null;
  const dateOfBirth = parseOptionalDate(formData.get("dateOfBirth"));
  const gender = String(formData.get("gender") ?? "").trim() || null;
  const address = String(formData.get("address") ?? "").trim() || null;
  const rawBranchId = String(formData.get("branchId") ?? "").trim() || null;
  const branchId = scopedBranchId ?? rawBranchId;

  if (scopedBranchId && rawBranchId && rawBranchId !== scopedBranchId) {
    redirect("/customers/new?error=branch_forbidden");
  }

  if (!fullName) {
    redirect("/customers/new?error=missing_name");
  }

  const counselingPayload = {
    submittedAt: new Date().toISOString(),
    personalInfo: {
      date: String(formData.get("counselingDate") ?? "").trim() || null,
      fullName,
      dateOfBirth: dateOfBirth?.toISOString() ?? null,
      gender,
      address,
      phone,
      email,
    },
    emergencyContact: {
      name: String(formData.get("emergencyName") ?? "").trim() || null,
      phone: String(formData.get("emergencyPhone") ?? "").trim() || null,
      relationship:
        String(formData.get("emergencyRelationship") ?? "").trim() || null,
    },
    lifestyle: {
      dailyHabitDescription:
        String(formData.get("dailyHabitDescription") ?? "").trim() || null,
      heightCm: parseOptionalNumber(formData.get("heightCm")),
      weightKg: parseOptionalNumber(formData.get("weightKg")),
      smokingHabit: String(formData.get("smokingHabit") ?? "").trim() || null,
      alcoholConsumption:
        String(formData.get("alcoholConsumption") ?? "").trim() || null,
      job: String(formData.get("job") ?? "").trim() || null,
      sportsExperience:
        String(formData.get("sportsExperience") ?? "").trim() || null,
      personalTrainingExperience:
        String(formData.get("personalTrainingExperience") ?? "").trim() || null,
    },
  };

  const created = await prisma.customer.create({
    data: {
      fullName,
      phone,
      email,
      dateOfBirth,
      gender,
      address,
      branchId,
      counseling: {
        create: {
          payload: counselingPayload,
        },
      },
    },
    select: { id: true },
  });

  redirect(`/customers/${created.id}`);
}

export async function updateCustomerCounselingAction(
  customerId: string,
  formData: FormData,
) {
  const role = await requireRole();
  const scopedBranchId = role === "cs" || role === "trainer" ? await requireBranchId() : null;

  const fullName = String(formData.get("fullName") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim() || null;
  const email = String(formData.get("email") ?? "").trim() || null;
  const dateOfBirth = parseOptionalDate(formData.get("dateOfBirth"));
  const gender = String(formData.get("gender") ?? "").trim() || null;
  const address = String(formData.get("address") ?? "").trim() || null;
  const rawBranchId = String(formData.get("branchId") ?? "").trim() || null;

  if (!fullName) {
    redirect(`/customers/${customerId}/edit?error=missing_name`);
  }

  const counselingPayload = {
    submittedAt: new Date().toISOString(),
    personalInfo: {
      date: String(formData.get("counselingDate") ?? "").trim() || null,
      fullName,
      dateOfBirth: dateOfBirth?.toISOString() ?? null,
      gender,
      address,
      phone,
      email,
    },
    emergencyContact: {
      name: String(formData.get("emergencyName") ?? "").trim() || null,
      phone: String(formData.get("emergencyPhone") ?? "").trim() || null,
      relationship:
        String(formData.get("emergencyRelationship") ?? "").trim() || null,
    },
    lifestyle: {
      dailyHabitDescription:
        String(formData.get("dailyHabitDescription") ?? "").trim() || null,
      heightCm: parseOptionalNumber(formData.get("heightCm")),
      weightKg: parseOptionalNumber(formData.get("weightKg")),
      smokingHabit: String(formData.get("smokingHabit") ?? "").trim() || null,
      alcoholConsumption:
        String(formData.get("alcoholConsumption") ?? "").trim() || null,
      job: String(formData.get("job") ?? "").trim() || null,
      sportsExperience:
        String(formData.get("sportsExperience") ?? "").trim() || null,
      personalTrainingExperience:
        String(formData.get("personalTrainingExperience") ?? "").trim() || null,
    },
  };

  if (scopedBranchId) {
    const existing = await prisma.customer.findUnique({
      where: { id: customerId },
      select: { branchId: true },
    });
    if (existing?.branchId && existing.branchId !== scopedBranchId) {
      redirect(`/customers/${customerId}/edit?error=branch_forbidden`);
    }
    if (rawBranchId && rawBranchId !== scopedBranchId) {
      redirect(`/customers/${customerId}/edit?error=branch_forbidden`);
    }
  }

  await prisma.customer.update({
    where: { id: customerId },
    data: {
      fullName,
      phone,
      email,
      dateOfBirth,
      gender,
      address,
      branchId: scopedBranchId ?? rawBranchId,
      counseling: {
        upsert: {
          create: { payload: counselingPayload },
          update: { payload: counselingPayload },
        },
      },
    },
  });

  redirect(`/customers/${customerId}`);
}
