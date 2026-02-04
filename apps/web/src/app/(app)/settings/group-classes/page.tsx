import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import { getLocale, t } from "@/lib/i18n";
import { getRole } from "@/lib/auth";
import { redirect } from "next/navigation";
import { GroupClassesManagerClient } from "@/app/(app)/settings/group-classes/GroupClassesManagerClient";

export const dynamic = "force-dynamic";

export default async function GroupClassesSettingsPage() {
  const locale = await getLocale();
  const role = await getRole();
  const canManage = role === "admin";

  if (!canManage) redirect("/forbidden");

  let rows: Array<{
    id: string;
    name: string;
    status: "active" | "inactive";
    defaultCapacity: number;
    createdAt: Date;
  }> = [];
  let loadFailed = false;
  try {
    rows = await prisma.groupClass.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, status: true, defaultCapacity: true, createdAt: true },
      take: 500,
    });
  } catch (err) {
    // Dev-safety: if DB schema hasn't been pushed/migrated yet OR the dev server
    // hasn't restarted after regenerating Prisma Client, avoid hard-500.
    console.error("[group-classes] failed to load", err);
    rows = [];
    loadFailed = true;
  }

  const effectiveRows = rows.map((r) => ({
    ...r,
    createdAt: r.createdAt.toISOString().slice(0, 10),
  }));

  return (
    <div>
      <PageTitle
        title={t(locale, "page.groupClasses.title")}
        description={t(locale, "page.groupClasses.desc")}
      />

      {loadFailed ? (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Group Classes failed to load from DB. Run `db:sync` and restart the dev server.
        </div>
      ) : null}

      <GroupClassesManagerClient
        rows={effectiveRows}
        canManage={canManage}
        labels={{
          add: t(locale, "groupClasses.add"),
          empty: t(locale, "groupClasses.empty"),
          name: t(locale, "common.name"),
          defaultCapacity: t(locale, "groupClasses.defaultCapacity"),
          status: t(locale, "common.status"),
          created: t(locale, "common.created"),
          actions: t(locale, "table.actions"),
          save: "Save",
          edit: "Edit",
          delete: "Delete",
          cancel: t(locale, "common.cancel"),
        }}
      />
    </div>
  );
}
