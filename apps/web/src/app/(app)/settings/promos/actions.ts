"use server";

import { prisma } from "@/lib/db";
import { redirect } from "next/navigation";

function parseRequiredInt(value: FormDataEntryValue | null): number | null {
  if (!value) return null;
  const s = String(value).trim();
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n);
}

function parseOptionalDate(value: FormDataEntryValue | null): Date | null {
  if (!value) return null;
  const s = String(value).trim();
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function createPromoAction(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const type = String(formData.get("type") ?? "").trim();
  const value = parseRequiredInt(formData.get("value"));
  const status = String(formData.get("status") ?? "active").trim();
  const validFrom = parseOptionalDate(formData.get("validFrom"));
  const validTo = parseOptionalDate(formData.get("validTo"));

  if (!name) redirect("/settings/promos?error=missing_name");
  if (type !== "amount" && type !== "percent") {
    redirect("/settings/promos?error=invalid_type");
  }
  if (value === null || value < 0) {
    redirect("/settings/promos?error=invalid_value");
  }

  await prisma.promo.create({
    data: {
      name,
      type,
      value,
      status: status === "inactive" ? "inactive" : "active",
      validFrom,
      validTo,
    },
  });

  redirect("/settings/promos");
}

export async function updatePromoStatusAction(
  promoId: string,
  formData: FormData,
) {
  const status = String(formData.get("status") ?? "active").trim();
  if (!promoId) redirect("/settings/promos?error=missing_promo");

  await prisma.promo.update({
    where: { id: promoId },
    data: { status: status === "inactive" ? "inactive" : "active" },
  });

  redirect("/settings/promos");
}
