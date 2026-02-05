import { PageTitle } from "@/components/PageTitle";
import { BranchPill } from "@/components/BranchPill";
import { prisma } from "@/lib/db";
import Link from "next/link";
import { createMembershipAction, updateMembershipAction } from "./actions";
import { getLocale, t } from "@/lib/i18n";
import { getRole } from "@/lib/auth";
import { can } from "@/lib/permissions";

export default async function MembershipsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const role = await getRole();
  const canEdit = can(role, "memberships.manage");
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;

  const [customers, branches, memberships] = await Promise.all([
    prisma.customer.findMany({
      where: { status: "active" },
      orderBy: { createdAt: "desc" },
      select: { id: true, fullName: true },
      take: 300,
    }),
    prisma.branch.findMany({
      where: { status: "active" },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true, color: true },
      take: 200,
    }),
    prisma.membership.findMany({
      where: {
        OR: [{ branchId: null }, { branch: { is: { status: "active" } } }],
      },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        customer: { select: { id: true, fullName: true } },
        branch: { select: { name: true, code: true, color: true, status: true } },
      },
    }),
  ]);

  return (
    <div>
      <PageTitle
        title={t(locale, "page.memberships.title")}
        description={t(locale, "page.memberships.desc")}
      />

      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          Failed: {error}
        </div>
      ) : null}

      <div className="soft-panel">
        {canEdit ? (
          <form
            action={createMembershipAction}
            className="grid gap-3 md:grid-cols-6"
          >
            <label className="block md:col-span-3">
              <span className="text-sm font-medium">Member *</span>
              <select
                name="customerId"
                required
                className="soft-select mt-2 w-full"
                defaultValue={customers[0]?.id}
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium">Branch</span>
              <select
                name="branchId"
                className="soft-select mt-2 w-full"
                defaultValue=""
              >
                <option value="">—</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                    {b.code ? ` (${b.code})` : ""}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium">Status</span>
              <select
                name="status"
                className="soft-select mt-2 w-full"
                defaultValue="active"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="withdrawn">Withdrawn</option>
                <option value="notRenewed">Not Renewed</option>
              </select>
            </label>

            <label className="block md:col-span-2">
              <span className="text-sm font-medium">Notes</span>
              <input name="notes" className="soft-input mt-2 w-full" />
            </label>

            <div className="md:col-span-5" />
            <button type="submit" className="btn-add">
              + Add Membership
            </button>
          </form>
        ) : (
          <div className="soft-panel-muted mb-4 text-sm text-[#4a3535]">
            View-only for role: {role ?? "(none)"}
          </div>
        )}

        <div className="soft-table-wrap mt-5">
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr className="soft-thead text-left text-xs font-semibold tracking-wide uppercase">
                <th className="soft-th">{t(locale, "table.member")}</th>
                <th className="soft-th">{t(locale, "table.branch")}</th>
                <th className="soft-th">{t(locale, "table.started")}</th>
                <th className="soft-th">{t(locale, "table.ended")}</th>
                <th className="soft-th">{t(locale, "common.status")}</th>
                <th className="soft-th">{t(locale, "table.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {memberships.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="soft-td py-6 text-sm text-[#6b4f4f]"
                  >
                    No memberships.
                  </td>
                </tr>
              ) : (
                memberships.map((m) => (
                  <tr key={m.id} className="text-sm">
                    <td className="soft-td">
                      <Link
                        href={`/customers/${m.customer.id}`}
                        className="soft-link font-medium"
                      >
                        {m.customer.fullName}
                      </Link>
                    </td>
                    <td className="soft-td text-[#4a3535]">
                      {m.branch ? (
                        <BranchPill
                          code={m.branch.code}
                          name={m.branch.name}
                          color={m.branch.color}
                          status={m.branch.status}
                        />
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="soft-td text-[#4a3535]">
                      {new Date(m.startedAt).toLocaleDateString()}
                    </td>
                    <td className="soft-td text-[#4a3535]">
                      {m.endedAt
                        ? new Date(m.endedAt).toLocaleDateString()
                        : "—"}
                    </td>
                    <td className="soft-td text-[#4a3535]">{m.status}</td>
                    <td className="soft-td">
                      {canEdit ? (
                        <form
                          action={updateMembershipAction.bind(null, m.id)}
                          className="flex flex-wrap items-center gap-2"
                        >
                          <select
                            name="status"
                            defaultValue={m.status}
                            className="soft-select-compact"
                          >
                            <option value="active">Active</option>
                            <option value="inactive">Inactive</option>
                            <option value="withdrawn">Withdrawn</option>
                            <option value="notRenewed">Not Renewed</option>
                          </select>
                          <input
                            name="endedAt"
                            type="date"
                            defaultValue={
                              m.endedAt
                                ? new Date(m.endedAt).toISOString().slice(0, 10)
                                : ""
                            }
                            className="soft-input-compact w-[140px]"
                          />
                          <input
                            name="notes"
                            defaultValue={m.notes ?? ""}
                            placeholder="Notes"
                            className="soft-input-compact w-[180px]"
                          />
                          <button type="submit" className="soft-button-compact">
                            Save
                          </button>
                        </form>
                      ) : (
                        <span className="text-xs text-[#6b4f4f]">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
