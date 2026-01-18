"use server";

import { prisma } from "@/lib/db";
import { redirect } from "next/navigation";

export async function createBranchAction(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) redirect("/settings/branches?error=missing_name");

  await prisma.branch.create({
    data: {
      name,
      status: "active",
    },
  });

  redirect("/settings/branches");
}
