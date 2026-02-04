"use server";

import { prisma } from "@/lib/db";
import { getRole } from "@/lib/auth";
import { redirect } from "next/navigation";

function getErrorSlug(err: unknown): string {
  const code =
    typeof err === "object" && err && "code" in err &&
    typeof (err as { code?: unknown }).code === "string"
      ? (err as { code: string }).code
      : null;

  const message =
    err instanceof Error
      ? err.message
      : typeof err === "string"
        ? err
        : "";

  if (code === "P2002") return "duplicate";
  if (code === "P2021" || code === "P2022") return "db_not_ready";

  // Some adapter/driver errors don't include Prisma `code`, but do include
  // helpful text.
  if (/relation\s+"?GroupClass"?\s+does not exist/i.test(message)) {
    return "db_not_ready";
  }
  if (/column\s+"?defaultCapacity"?\s+does not exist/i.test(message)) {
    return "db_not_ready";
  }
  return "unknown";
}

async function requireAdmin() {
  const role = await getRole();
  if (role !== "admin") redirect("/forbidden");
}

function normalizeName(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  return raw ? raw : null;
}

function parseDefaultCapacity(value: unknown): number | null {
  const raw = String(value ?? "").trim();
  if (!raw) return 10;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  const rounded = Math.floor(n);
  if (rounded < 1 || rounded > 999) return null;
  return rounded;
}

export async function createGroupClassAction(formData: FormData) {
  await requireAdmin();

  const name = normalizeName(formData.get("name"));
  const statusRaw = String(formData.get("status") ?? "active").trim();
  const status = statusRaw === "inactive" ? "inactive" : "active";
  const defaultCapacity = parseDefaultCapacity(formData.get("defaultCapacity"));

  if (!name) redirect("/settings/group-classes?error=missing_name");
  if (name.length > 120) redirect("/settings/group-classes?error=invalid_name");
  if (defaultCapacity == null) {
    redirect("/settings/group-classes?error=invalid_capacity");
  }

  try {
    await prisma.groupClass.create({
      data: {
        name,
        status,
        defaultCapacity,
      },
    });
  } catch (err) {
    redirect(
      `/settings/group-classes?error=${encodeURIComponent(getErrorSlug(err))}`,
    );
  }

  redirect("/settings/group-classes?success=created");
}

export async function updateGroupClassAction(id: string, formData: FormData) {
  await requireAdmin();

  const name = normalizeName(formData.get("name"));
  const statusRaw = String(formData.get("status") ?? "active").trim();
  const status = statusRaw === "inactive" ? "inactive" : "active";
  const defaultCapacity = parseDefaultCapacity(formData.get("defaultCapacity"));

  if (!id) redirect("/settings/group-classes?error=missing_id");
  if (!name) redirect("/settings/group-classes?error=missing_name");
  if (name.length > 120) redirect("/settings/group-classes?error=invalid_name");
  if (defaultCapacity == null) {
    redirect("/settings/group-classes?error=invalid_capacity");
  }

  try {
    await prisma.groupClass.update({
      where: { id },
      data: {
        name,
        status,
        defaultCapacity,
      },
    });
  } catch (err) {
    redirect(
      `/settings/group-classes?error=${encodeURIComponent(getErrorSlug(err))}`,
    );
  }

  redirect("/settings/group-classes?success=updated");
}

export async function deleteGroupClassAction(id: string) {
  await requireAdmin();
  if (!id) redirect("/settings/group-classes?error=missing_id");

  try {
    await prisma.groupClass.delete({ where: { id } });
  } catch (err) {
    redirect(
      `/settings/group-classes?error=${encodeURIComponent(getErrorSlug(err))}`,
    );
  }

  redirect("/settings/group-classes?success=deleted");
}
