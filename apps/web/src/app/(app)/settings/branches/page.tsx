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

  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;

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

      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          {error === "missing_branch_name" && "Branch name is required."}
          {error === "invalid_branch_name" && "Branch name is too long."}
          {error === "invalid_branch_code" &&
            "Branch code must be 1-10 chars (A-Z / 0-9)."}
          {error === "invalid_branch_color" &&
            "Branch color must be a hex value like #RRGGBB."}
          {error === "duplicate" &&
            "Duplicate branch name or code. Please choose another."}
          {error === "in_use" &&
            "This branch is still referenced by other records and cannot be deleted."}
          {error === "unknown" && "Something went wrong. Please try again."}
          {error !== "missing_branch_name" &&
          error !== "invalid_branch_name" &&
          error !== "invalid_branch_code" &&
          error !== "invalid_branch_color" &&
          error !== "duplicate" &&
          error !== "in_use" &&
          error !== "unknown"
            ? `Failed to save: ${error}`
            : null}
        </div>
      ) : null}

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
