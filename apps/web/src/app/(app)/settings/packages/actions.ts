"use server";

import { prisma } from "@/lib/db";
import { getRole } from "@/lib/auth";
import { redirect } from "next/navigation";

function parseRequiredInt(value: FormDataEntryValue | null): number | null {
  if (!value) return null;
  const s = String(value).trim();
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n);
}

function parseOptionalInt(value: FormDataEntryValue | null): number | null {
  if (value === null) return null;
  const s = String(value).trim();
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n);
}

function normalizePackageType(value: string): "voucher" | "package" | null {
  if (value === "voucher" || value === "package") return value;
  return null;
}

function normalizeStatus(value: string): "active" | "inactive" {
  return value === "inactive" ? "inactive" : "active";
}

function getErrorSlug(err: unknown): string {
  const code =
    typeof err === "object" && err && "code" in err &&
    typeof (err as { code?: unknown }).code === "string"
      ? (err as { code: string }).code
      : null;

  if (code === "P2002") return "duplicate";
  return "unknown";
}

async function requireAdmin() {
  const role = await getRole();
  if (role !== "admin") redirect("/forbidden");
}

export async function createPackageAction(formData: FormData) {
  await requireAdmin();

  const codeRaw = String(formData.get("code") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const type = normalizePackageType(String(formData.get("type") ?? "").trim());
  const basePrice = parseRequiredInt(formData.get("basePrice"));
  const sessions = parseRequiredInt(formData.get("sessions"));
  const sessionMinutes = parseRequiredInt(formData.get("sessionMinutes"));
  const validityMonths = parseRequiredInt(formData.get("validityMonths"));
  const pricePerSession = parseOptionalInt(formData.get("pricePerSession"));
  const status = normalizeStatus(String(formData.get("status") ?? "active").trim());

  if (!name) redirect("/settings/packages?error=missing_name");
  if (!type) {
    redirect("/settings/packages?error=invalid_type");
  }
  if (basePrice === null || basePrice < 0) {
    redirect("/settings/packages?error=invalid_price");
  }

  if (sessions === null || sessions <= 0) {
    redirect("/settings/packages?error=invalid_sessions");
  }
  if (sessionMinutes === null || sessionMinutes <= 0) {
    redirect("/settings/packages?error=invalid_session_minutes");
  }
  if (validityMonths === null || validityMonths <= 0) {
    redirect("/settings/packages?error=invalid_validity_months");
  }
  if (pricePerSession !== null && pricePerSession < 0) {
    redirect("/settings/packages?error=invalid_price_per_session");
  }

  try {
    await prisma.package.create({
      data: {
        code: codeRaw ? codeRaw : null,
        name,
        type,
        basePrice,
        sessions,
        sessionMinutes,
        validityMonths,
        pricePerSession,
        status,
      },
    });
  } catch (err) {
    redirect(`/settings/packages?error=${encodeURIComponent(getErrorSlug(err))}`);
  }

  redirect("/settings/packages");
}

export async function updatePackageAction(formData: FormData) {
  await requireAdmin();

  const id = String(formData.get("id") ?? "").trim();
  const codeRaw = String(formData.get("code") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const type = normalizePackageType(String(formData.get("type") ?? "").trim());
  const basePrice = parseRequiredInt(formData.get("basePrice"));
  const sessions = parseRequiredInt(formData.get("sessions"));
  const sessionMinutes = parseRequiredInt(formData.get("sessionMinutes"));
  const validityMonths = parseRequiredInt(formData.get("validityMonths"));
  const pricePerSession = parseOptionalInt(formData.get("pricePerSession"));
  const status = normalizeStatus(String(formData.get("status") ?? "active").trim());

  if (!id) redirect("/settings/packages?error=missing_id");
  if (!name) redirect("/settings/packages?error=missing_name");
  if (!type) redirect("/settings/packages?error=invalid_type");
  if (basePrice === null || basePrice < 0) {
    redirect("/settings/packages?error=invalid_price");
  }
  if (sessions === null || sessions <= 0) {
    redirect("/settings/packages?error=invalid_sessions");
  }
  if (sessionMinutes === null || sessionMinutes <= 0) {
    redirect("/settings/packages?error=invalid_session_minutes");
  }
  if (validityMonths === null || validityMonths <= 0) {
    redirect("/settings/packages?error=invalid_validity_months");
  }
  if (pricePerSession !== null && pricePerSession < 0) {
    redirect("/settings/packages?error=invalid_price_per_session");
  }

  try {
    await prisma.package.update({
      where: { id },
      data: {
        code: codeRaw ? codeRaw : null,
        name,
        type,
        basePrice,
        sessions,
        sessionMinutes,
        validityMonths,
        pricePerSession,
        status,
      },
    });
  } catch (err) {
    redirect(`/settings/packages?error=${encodeURIComponent(getErrorSlug(err))}`);
  }

  redirect("/settings/packages");
}

export async function deletePackageAction(formData: FormData) {
  await requireAdmin();

  const id = String(formData.get("id") ?? "").trim();
  if (!id) redirect("/settings/packages?error=missing_id");

  const inUse = await prisma.sale.count({ where: { packageId: id } });
  if (inUse > 0) {
    redirect("/settings/packages?error=package_in_use");
  }

  try {
    await prisma.package.delete({ where: { id } });
  } catch (err) {
    redirect(`/settings/packages?error=${encodeURIComponent(getErrorSlug(err))}`);
  }

  redirect("/settings/packages");
}
