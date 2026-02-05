import { PageTitle } from "@/components/PageTitle";
import { AutoRefreshQueryForm } from "@/components/AutoRefreshQueryForm";
import { BranchPill } from "@/components/BranchPill";
import { prisma } from "@/lib/db";
import Link from "next/link";
import {
  createMemberReservationAction,
  updateMemberReservationStatusAction,
} from "@/app/(app)/member-reservations/actions";
import { getLocale, t } from "@/lib/i18n";
import { getBranchId, getRole } from "@/lib/auth";
import { GLOBAL_STATUS_LABELS } from "@/lib/customerLabels";
import { can } from "@/lib/permissions";

function toDateInput(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default async function MemberReservationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const role = await getRole();
  const scopedBranchId =
    role === "cs" || role === "trainer" ? await getBranchId() : null;

  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const error = typeof sp.error === "string" ? sp.error : null;

  const [branches, customers, reservations] = await Promise.all([
    prisma.branch.findMany({
      where: { status: "active" },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true, color: true },
      take: 200,
    }),
    prisma.customer.findMany({
      where: {
        status: "active",
        AND: [
          {
            OR: [
              { branchId: null },
              { branch: { is: { status: "active" } } },
            ],
          },
          ...(q
            ? [{ fullName: { contains: q, mode: "insensitive" as const } }]
            : []),
        ],
      },
      orderBy: { createdAt: "desc" },
      select: { id: true, fullName: true, globalStatus: true, branchId: true },
      take: 300,
    }),
    prisma.memberReservation.findMany({
      where: {
        branch: { is: { status: "active" } },
        ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
      },
      orderBy: [{ date: "desc" }, { startTime: "asc" }, { createdAt: "desc" }],
      include: {
        branch: { select: { name: true, code: true, color: true, status: true } },
        customer: { select: { id: true, fullName: true, globalStatus: true } },
      },
      take: 200,
    }),
  ]);

  const today = toDateInput(new Date());

  const canPickBranch = !(role === "cs" || role === "trainer");
  const canEdit = can(role, "memberReservations.manage");

  return (
    <div>
      <PageTitle
        title={t(locale, "page.memberReservations.title")}
        description={t(locale, "page.memberReservations.desc")}
      />

      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          Failed: {error}
        </div>
      ) : null}

      <div className="soft-panel">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <AutoRefreshQueryForm
            className="flex w-full gap-2 md:max-w-md"
            action="/member-reservations"
            debounceMs={300}
          >
            <input
              name="q"
              defaultValue={q}
              placeholder="Search customer name"
              className="soft-input w-full"
            />
          </AutoRefreshQueryForm>

          <Link href="/scheduling" className="soft-button">
            Go to Scheduling
          </Link>
        </div>

        {canEdit && (
        <div className="soft-panel-muted mt-4 p-4">
          <div className="text-sm font-medium text-[#390002]">
            Add member reservation
          </div>
          <div className="mt-1 text-xs text-[#6b4f4f]">
            Creates a reservation record; then you can schedule it on the daily
            grid.
          </div>

          <form
            action={createMemberReservationAction}
            className="mt-3 grid gap-3 md:grid-cols-6"
          >
            <label className="block md:col-span-2">
              <span className="text-sm font-medium text-[#3a2828]">
                Customer *
              </span>
              <select
                name="customerId"
                required
                className="soft-select mt-2 w-full"
                defaultValue=""
              >
                <option value="">—</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName} ·{" "}
                    {GLOBAL_STATUS_LABELS[c.globalStatus as keyof typeof GLOBAL_STATUS_LABELS] ??
                      String(c.globalStatus)}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium text-[#3a2828]">
                Branch *
              </span>
              {/* Hidden field ensures branchId is submitted when dropdown is disabled */}
              {!canPickBranch && scopedBranchId ? (
                <input type="hidden" name="branchId" value={scopedBranchId} />
              ) : null}
              <select
                name={canPickBranch ? "branchId" : undefined}
                required={canPickBranch}
                disabled={!canPickBranch}
                className="soft-select mt-2 w-full disabled:opacity-60"
                defaultValue={scopedBranchId ?? ""}
              >
                <option value="">—</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                    {b.code ? ` (${b.code})` : ""}
                  </option>
                ))}
              </select>
              {!canPickBranch ? (
                <div className="mt-1 text-[11px] text-[#8b6b6b]">
                  Scoped to your branch.
                </div>
              ) : null}
            </label>

            <label className="block">
              <span className="text-sm font-medium text-[#3a2828]">Date *</span>
              <input
                name="date"
                type="date"
                defaultValue={today}
                className="soft-input mt-2 w-full"
                required
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium text-[#3a2828]">
                Start *
              </span>
              <input
                name="startTime"
                type="time"
                required
                defaultValue="10:00"
                className="soft-input mt-2 w-full"
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium text-[#3a2828]">End</span>
              <input
                name="endTime"
                type="time"
                className="soft-input mt-2 w-full"
              />
            </label>

            <label className="block md:col-span-4">
              <span className="text-sm font-medium text-[#3a2828]">Notes</span>
              <input
                name="notes"
                className="soft-input mt-2 w-full"
                placeholder="e.g. Personal training"
              />
            </label>

            <div className="md:col-span-5" />
            <button type="submit" className="btn-add">
              + Add Reservation
            </button>
          </form>
        </div>
        )}

        <div className="soft-table-wrap mt-4">
          <table className="w-full border-separate border-spacing-0">
            <thead className="soft-thead">
              <tr>
                <th className="soft-th">{t(locale, "table.date")}</th>
                <th className="soft-th">{t(locale, "table.time")}</th>
                <th className="soft-th">{t(locale, "table.customer")}</th>
                <th className="soft-th">{t(locale, "common.status")}</th>
                <th className="soft-th">{t(locale, "table.branch")}</th>
                <th className="soft-th">{t(locale, "common.notes")}</th>
                <th className="soft-th">{t(locale, "table.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {reservations.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-sm text-[#6b4f4f]">
                    No member reservations.
                  </td>
                </tr>
              ) : (
                reservations.map((r) => {
                  const time = r.startTime
                    ? `${String(r.startTime.getHours()).padStart(2, "0")}:${String(r.startTime.getMinutes()).padStart(2, "0")}`
                    : "";
                  const timeEnd = r.endTime
                    ? `${String(r.endTime.getHours()).padStart(2, "0")}:${String(r.endTime.getMinutes()).padStart(2, "0")}`
                    : "";
                  return (
                    <tr key={r.id}>
                      <td className="soft-td">{toDateInput(r.date)}</td>
                      <td className="soft-td">
                        {time || timeEnd
                          ? `${time}${timeEnd ? `–${timeEnd}` : ""}`
                          : "—"}
                      </td>
                      <td className="soft-td font-medium text-[#390002]">
                        {r.customer.fullName}
                      </td>
                      <td className="soft-td">
                        {GLOBAL_STATUS_LABELS[r.customer.globalStatus as keyof typeof GLOBAL_STATUS_LABELS] ??
                          String(r.customer.globalStatus)}
                      </td>
                      <td className="soft-td">
                        <BranchPill
                          code={r.branch.code}
                          name={r.branch.name}
                          color={r.branch.color}
                          status={r.branch.status}
                        />
                      </td>
                      <td className="soft-td">{r.notes ?? "—"}</td>
                      <td className="soft-td">
                        {canEdit ? (
                        <form
                          action={updateMemberReservationStatusAction.bind(
                            null,
                            r.id,
                          )}
                          className="flex items-center gap-2"
                        >
                          <select
                            name="status"
                            defaultValue={r.status}
                            className="soft-select-compact"
                          >
                            <option value="scheduled">scheduled</option>
                            <option value="done">done</option>
                            <option value="noShow">noShow</option>
                            <option value="canceled">canceled</option>
                          </select>
                          <button type="submit" className="soft-button-compact">
                            Update
                          </button>
                        </form>
                        ) : (
                          <span className="text-sm text-[#8b6b6b]">{r.status}</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
