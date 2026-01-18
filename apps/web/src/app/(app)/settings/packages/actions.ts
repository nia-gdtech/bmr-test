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

export async function createPackageAction(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const type = String(formData.get("type") ?? "").trim();
  const basePrice = parseRequiredInt(formData.get("basePrice"));
  const status = String(formData.get("status") ?? "active").trim();

  if (!name) redirect("/settings/packages?error=missing_name");
  if (type !== "voucher" && type !== "package") {
    redirect("/settings/packages?error=invalid_type");
  }
  if (basePrice === null || basePrice < 0) {
    redirect("/settings/packages?error=invalid_price");
  }

  await prisma.package.create({
    data: {
      name,
      type,
      basePrice,
      status: status === "inactive" ? "inactive" : "active",
    },
  });

  redirect("/settings/packages");
}
