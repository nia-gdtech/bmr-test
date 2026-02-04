import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import { getRole } from "@/lib/auth";
import { getLocale, t } from "@/lib/i18n";
import { BranchesManagerClient } from "@/app/(app)/settings/branches/BranchesManagerClient";

export default async function BranchSettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const role = await getRole();
  const canManage = role === "admin";
  const locale = await getLocale();

  // Intentionally ignore server-rendered flash errors here.
  // The client toast reads the querystring and shows a readable notification.
  await searchParams;

  const branches = await prisma.branch.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      name: true,
      code: true,
      color: true,
      status: true,
      createdAt: true,
    },
  });

  // Use branch color directly from DB
  const effectiveBranches = branches.map((b) => ({
    ...b,
    createdAt: b.createdAt.toISOString().slice(0, 10),
  }));

  return (
    <div>
      <PageTitle
        title={t(locale, "page.branches.title")}
        description={t(locale, "page.branches.desc")}
      />

      <BranchesManagerClient
        branches={effectiveBranches}
        canManage={canManage}
        labels={{
          add: t(locale, "branches.add"),
          empty: t(locale, "branches.empty"),
          name: t(locale, "common.name"),
          code: "Code",
          color: "Color",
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
