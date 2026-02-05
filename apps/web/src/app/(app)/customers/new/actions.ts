"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireBranchId, requireRole } from "@/lib/auth";
import { can } from "@/lib/permissions";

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

function parseCheckboxArray(formData: FormData, name: string): string[] {
  return formData.getAll(name).map((v) => String(v).trim()).filter(Boolean);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export async function createCustomerCounselingAction(formData: FormData) {
  const role = await requireRole();
  if (!can(role, "customers.create")) {
    redirect("/forbidden");
  }
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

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
      heightCm: parseOptionalNumber(formData.get("heightCm")),
      weightKg: parseOptionalNumber(formData.get("weightKg")),
      smokingHabit: String(formData.get("smokingHabit") ?? "").trim() || null,
      alcoholConsumption:
        String(formData.get("alcoholConsumption") ?? "").trim() || null,
      job: String(formData.get("job") ?? "").trim() || null,
      sportsExperience:
        String(formData.get("sportsExperience") ?? "").trim() || null,
      sportsExperienceYears:
        parseOptionalNumber(formData.get("sportsExperienceYears")),
      hadPersonalTraining:
        String(formData.get("hadPersonalTraining") ?? "").trim() || null,
      personalTrainingYears:
        parseOptionalNumber(formData.get("personalTrainingYears")),
    },
    medicalHistory: {
      conditions: parseCheckboxArray(formData, "medicalHistory"),
      other: String(formData.get("medicalHistoryOther") ?? "").trim() || null,
    },
    injuryHistory: {
      conditions: parseCheckboxArray(formData, "injuryHistory"),
      other: String(formData.get("injuryHistoryOther") ?? "").trim() || null,
    },
    programGoals: {
      goals: parseCheckboxArray(formData, "programGoals"),
      other: String(formData.get("programGoalsOther") ?? "").trim() || null,
    },
    infoSource: {
      sources: parseCheckboxArray(formData, "infoSource"),
      other: String(formData.get("infoSourceOther") ?? "").trim() || null,
    },
    attractions: {
      items: parseCheckboxArray(formData, "attractions"),
      other: String(formData.get("attractionsOther") ?? "").trim() || null,
    },
    documentationConsent:
      String(formData.get("documentationConsent") ?? "").trim() || null,
    session: {
      trainerId: String(formData.get("trainerId") ?? "").trim() || null,
      customerType: String(formData.get("customerType") ?? "").trim() || null,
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
  if (!can(role, "customers.update")) {
    redirect("/forbidden");
  }
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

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
      heightCm: parseOptionalNumber(formData.get("heightCm")),
      weightKg: parseOptionalNumber(formData.get("weightKg")),
      smokingHabit: String(formData.get("smokingHabit") ?? "").trim() || null,
      alcoholConsumption:
        String(formData.get("alcoholConsumption") ?? "").trim() || null,
      job: String(formData.get("job") ?? "").trim() || null,
      sportsExperience:
        String(formData.get("sportsExperience") ?? "").trim() || null,
      sportsExperienceYears:
        parseOptionalNumber(formData.get("sportsExperienceYears")),
      hadPersonalTraining:
        String(formData.get("hadPersonalTraining") ?? "").trim() || null,
      personalTrainingYears:
        parseOptionalNumber(formData.get("personalTrainingYears")),
    },
    medicalHistory: {
      conditions: parseCheckboxArray(formData, "medicalHistory"),
      other: String(formData.get("medicalHistoryOther") ?? "").trim() || null,
    },
    injuryHistory: {
      conditions: parseCheckboxArray(formData, "injuryHistory"),
      other: String(formData.get("injuryHistoryOther") ?? "").trim() || null,
    },
    programGoals: {
      goals: parseCheckboxArray(formData, "programGoals"),
      other: String(formData.get("programGoalsOther") ?? "").trim() || null,
    },
    infoSource: {
      sources: parseCheckboxArray(formData, "infoSource"),
      other: String(formData.get("infoSourceOther") ?? "").trim() || null,
    },
    attractions: {
      items: parseCheckboxArray(formData, "attractions"),
      other: String(formData.get("attractionsOther") ?? "").trim() || null,
    },
    documentationConsent:
      String(formData.get("documentationConsent") ?? "").trim() || null,
    session: {
      trainerId: String(formData.get("trainerId") ?? "").trim() || null,
      customerType: String(formData.get("customerType") ?? "").trim() || null,
    },
  };

  // Preserve unknown/legacy keys from existing payloads (backward compatibility).
  // We still overwrite the known shape from the current form.
  const existingCounseling = await prisma.counselingResponse.findUnique({
    where: { customerId },
    select: { payload: true },
  });
  const existingPayload =
    existingCounseling?.payload && typeof existingCounseling.payload === "object"
      ? (existingCounseling.payload as Record<string, unknown>)
      : null;

  const mergedPayload = existingPayload
    ? {
        ...existingPayload,
        ...counselingPayload,
        personalInfo: {
          ...(asRecord(existingPayload["personalInfo"]) ?? {}),
          ...counselingPayload.personalInfo,
        },
        emergencyContact: {
          ...(asRecord(existingPayload["emergencyContact"]) ?? {}),
          ...counselingPayload.emergencyContact,
        },
        lifestyle: {
          ...(asRecord(existingPayload["lifestyle"]) ?? {}),
          ...counselingPayload.lifestyle,
        },
        medicalHistory: {
          ...(asRecord(existingPayload["medicalHistory"]) ?? {}),
          ...counselingPayload.medicalHistory,
        },
        injuryHistory: {
          ...(asRecord(existingPayload["injuryHistory"]) ?? {}),
          ...counselingPayload.injuryHistory,
        },
        programGoals: {
          ...(asRecord(existingPayload["programGoals"]) ?? {}),
          ...counselingPayload.programGoals,
        },
        infoSource: {
          ...(asRecord(existingPayload["infoSource"]) ?? {}),
          ...counselingPayload.infoSource,
        },
        attractions: {
          ...(asRecord(existingPayload["attractions"]) ?? {}),
          ...counselingPayload.attractions,
        },
        session: {
          ...(asRecord(existingPayload["session"]) ?? {}),
          ...counselingPayload.session,
        },
      }
    : counselingPayload;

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
          create: { payload: mergedPayload },
          update: { payload: mergedPayload },
        },
      },
    },
  });

  redirect(`/customers/${customerId}`);
}
