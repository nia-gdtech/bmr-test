import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import Link from "next/link";
import { createMembershipAction, updateMembershipAction } from "./actions";
import { getLocale, t } from "@/lib/i18n";
import { getRole } from "@/lib/auth";

export default async function MembershipsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const role = await getRole();
  const canEdit = role === "admin" || role === "cs";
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
      select: { id: true, name: true, code: true },
      take: 200,
    }),
    prisma.membership.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        customer: { select: { id: true, fullName: true } },
        branch: { select: { name: true, code: true } },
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

      <div className="rounded-lg border border-zinc-200 bg-white p-4">
        {canEdit ? (
          <form action={createMembershipAction} className="grid gap-3 md:grid-cols-6">
            <label className="block md:col-span-3">
              <span className="text-sm font-medium">Member *</span>
              <select
                name="customerId"
                required
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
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
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
                defaultValue=""
              >
                <option value="">—</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}{b.code ? ` (${b.code})` : ""}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium">Status</span>
              <select
                name="status"
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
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
              <input
                name="notes"
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              />
            </label>

            <div className="md:col-span-5" />
            <button
              type="submit"
              className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
            >
              Add Membership
            </button>
          </form>
        ) : (
          <div className="mb-4 rounded-md border border-zinc-200 bg-zinc-50 p-3 text-sm text-zinc-700">
            View-only for role: {role ?? "(none)"}
          </div>
        )}

        <div className="mt-5 overflow-x-auto">
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr className="text-left text-xs text-zinc-600">
                <th className="border-b border-zinc-200 pb-2">Member</th>
                <th className="border-b border-zinc-200 pb-2">Branch</th>
                <th className="border-b border-zinc-200 pb-2">Started</th>
                <th className="border-b border-zinc-200 pb-2">Ended</th>
                <th className="border-b border-zinc-200 pb-2">Status</th>
                <th className="border-b border-zinc-200 pb-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {memberships.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-sm text-zinc-600">
                    No memberships.
                  </td>
                </tr>
              ) : (
                memberships.map((m) => (
                  <tr key={m.id} className="text-sm">
                    <td className="border-b border-zinc-100 py-3">
                      <Link
                        href={`/customers/${m.customer.id}`}
                        className="font-medium text-zinc-900 hover:underline"
                      >
                        {m.customer.fullName}
                      </Link>
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {m.branch?.name ?? "—"}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {new Date(m.startedAt).toLocaleDateString()}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {m.endedAt ? new Date(m.endedAt).toLocaleDateString() : "—"}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {m.status}
                    </td>
                    <td className="border-b border-zinc-100 py-3">
                      {canEdit ? (
                        <form
                          action={updateMembershipAction.bind(null, m.id)}
                          className="flex flex-wrap items-center gap-2"
                        >
                          <select
                            name="status"
                            defaultValue={m.status}
                            className="rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs"
                          >
                            <option value="active">Active</option>
                            <option value="inactive">Inactive</option>
                            <option value="withdrawn">Withdrawn</option>
                            <option value="notRenewed">Not Renewed</option>
                          </select>
                          <input
                            name="endedAt"
                            type="date"
                            defaultValue={m.endedAt ? new Date(m.endedAt).toISOString().slice(0, 10) : ""}
                            className="w-[140px] rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs"
                          />
                          <input
                            name="notes"
                            defaultValue={m.notes ?? ""}
                            placeholder="Notes"
                            className="w-[180px] rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs"
                          />
                          <button
                            type="submit"
                            className="rounded-md border border-zinc-200 bg-white px-3 py-1 text-xs"
                          >
                            Save
                          </button>
                        </form>
                      ) : (
                        <span className="text-xs text-zinc-600">—</span>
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
