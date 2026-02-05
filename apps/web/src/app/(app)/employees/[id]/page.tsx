import { prisma } from "@/lib/db";
import { getRole } from "@/lib/auth";
import Link from "next/link";
import { getLocale, t } from "@/lib/i18n";
import {
  deleteEmployeeAction,
  updateSessionBookingNotesAction,
} from "@/app/(app)/employees/actions";
import { DeleteEmployeeButton } from "./_components/DeleteEmployeeButton";
import { AssessmentModalButton } from "./_components/AssessmentModal";
import { AutoRefreshQueryForm } from "@/components/AutoRefreshQueryForm";

function fmtTime(d: Date | null | undefined): string {
  if (!d) return "—";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function parseYearMonth(
  value: string | undefined,
): { year: number; monthIndex: number } | null {
  if (!value) return null;
  const m = /^([0-9]{4})-([0-9]{2})$/.exec(value);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (!Number.isFinite(year) || !Number.isFinite(month)) return null;
  if (year < 2000 || year > 3000) return null;
  if (month < 1 || month > 12) return null;
  return { year, monthIndex: month - 1 };
}

export default async function EmployeeDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const { id } = await params;
  const sp = searchParams ? await searchParams : {};

  // Parse month filter
  const conductMonthParam =
    typeof sp.conductMonth === "string" ? sp.conductMonth : undefined;

  const selectedMonth = (() => {
    const parsed = parseYearMonth(conductMonthParam);
    if (parsed) return new Date(parsed.year, parsed.monthIndex, 1);
    // Default to current month
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  })();

  const conductMonthValue = `${selectedMonth.getFullYear()}-${String(
    selectedMonth.getMonth() + 1,
  ).padStart(2, "0")}`;

  // Conduct history date range (selected month)
  const conductStartDate = new Date(
    selectedMonth.getFullYear(),
    selectedMonth.getMonth(),
    1,
  );
  conductStartDate.setHours(0, 0, 0, 0);
  const conductEndDate = new Date(
    selectedMonth.getFullYear(),
    selectedMonth.getMonth() + 1,
    0,
  );
  conductEndDate.setHours(23, 59, 59, 999);

  const monthLabel = new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
  }).format(selectedMonth);

  // Calculate prev/next month values for navigation
  const prevMonth = new Date(
    selectedMonth.getFullYear(),
    selectedMonth.getMonth() - 1,
    1,
  );
  const nextMonth = new Date(
    selectedMonth.getFullYear(),
    selectedMonth.getMonth() + 1,
    1,
  );
  const prevMonthValue = `${prevMonth.getFullYear()}-${String(
    prevMonth.getMonth() + 1,
  ).padStart(2, "0")}`;
  const nextMonthValue = `${nextMonth.getFullYear()}-${String(
    nextMonth.getMonth() + 1,
  ).padStart(2, "0")}`;
  const isCurrentMonth =
    selectedMonth.getFullYear() === new Date().getFullYear() &&
    selectedMonth.getMonth() === new Date().getMonth();

  const employee = await prisma.employee.findUnique({
    where: { id },
    include: { branch: true },
  });

  if (!employee) {
    return (
      <div>
        <div className="mb-4">
          <h1 className="text-xl font-semibold text-slate-900">
            {t(locale, "page.staff.title")}
          </h1>
          <p className="text-sm text-slate-600">Not found.</p>
        </div>
        <Link href="/employees" className="soft-button">
          Back to Staff
        </Link>
      </div>
    );
  }

  // Compute conduct summary for trainers
  const isTrainer = employee.roleLabel === "Trainer";

  // Get class sessions conducted by this trainer (selected month)
  const classSessions = isTrainer
    ? await prisma.classSession.findMany({
        where: {
          trainerId: id,
          status: { in: ["done", "confirmed"] },
          date: { gte: conductStartDate, lte: conductEndDate },
        },
        select: {
          date: true,
          startTime: true,
          endTime: true,
        },
      })
    : [];

  // Get trial reservations conducted by this trainer (selected month)
  const trialReservations = isTrainer
    ? await prisma.trialReservation.findMany({
        where: {
          trainerId: id,
          status: "done",
          trialAt: { gte: conductStartDate, lte: conductEndDate },
        },
        select: { trialAt: true, trialType: true },
      })
    : [];

  // Get member reservations (paid sessions) conducted by this trainer (selected month)
  const memberReservations = isTrainer
    ? await prisma.memberReservation.findMany({
        where: {
          trainerId: id,
          status: "done",
          date: { gte: conductStartDate, lte: conductEndDate },
        },
        select: {
          id: true,
          date: true,
          startTime: true,
          endTime: true,
          customer: {
            select: {
              id: true,
              fullName: true,
              passes: {
                where: { status: "active" },
                orderBy: { createdAt: "desc" },
                take: 1,
                select: {
                  sale: {
                    select: {
                      package: { select: { name: true } },
                    },
                  },
                },
              },
            },
          },
        },
        orderBy: [{ date: "desc" }, { startTime: "desc" }],
        take: 500,
      })
    : [];

  const role = await getRole();
  const canEdit = role === "admin";

  const conductSessions = isTrainer
    ? await prisma.classSession.findMany({
        where: {
          trainerId: id,
          status: { in: ["done", "confirmed"] },
          date: { gte: conductStartDate, lte: conductEndDate },
        },
        orderBy: [
          { date: "desc" },
          { startTime: "desc" },
          { createdAt: "desc" },
        ],
        take: 500,
        include: {
          bookings: {
            select: {
              id: true,
              status: true,
              notes: true,
              customer: { select: { id: true, fullName: true } },
            },
          },
        },
      })
    : [];

  // Get member reservations for conduct history is now the same as above (memberReservations)

  // Build conduct history from ClassSession bookings + MemberReservation
  const conductRowsFromClass = conductSessions.flatMap((s) =>
    s.bookings.map((b) => ({
      bookingId: b.id,
      date: s.date,
      startTime: s.startTime,
      endTime: s.endTime,
      customerId: b.customer.id,
      customerName: b.customer.fullName,
      attendanceStatus: b.status,
      notes: b.notes ?? "",
      source: "class" as const,
      packageName: null as string | null,
    })),
  );

  const conductRowsFromMember = memberReservations
    .filter((r) => r.customer)
    .map((r) => {
      const activePass = r.customer?.passes?.[0];
      const packageName = activePass?.sale?.package?.name ?? null;
      return {
        bookingId: r.id,
        date: r.date,
        startTime: r.startTime,
        endTime: r.endTime,
        customerId: r.customer!.id,
        customerName: r.customer!.fullName,
        attendanceStatus: "done" as const,
        notes: "",
        source: "member" as const,
        packageName,
      };
    });

  const conductRows = [...conductRowsFromClass, ...conductRowsFromMember].sort(
    (a, b) => {
      const dateCompare = new Date(b.date).getTime() - new Date(a.date).getTime();
      if (dateCompare !== 0) return dateCompare;
      const aTime = a.startTime?.getTime() ?? 0;
      const bTime = b.startTime?.getTime() ?? 0;
      return bTime - aTime;
    },
  );

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/employees"
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            title="Back to Staff"
          >
            <svg
              className="h-6 w-6"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15 19l-7-7 7-7"
              />
            </svg>
          </Link>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              {employee.name}
            </h1>
            <p className="text-sm text-slate-500">
              {t(locale, "page.staffDetail.desc")}
            </p>
          </div>
        </div>

        {canEdit ? (
          <div className="flex items-center gap-2">
            <Link href={`/employees/${id}/edit`} className="soft-button">
              Edit
            </Link>
            <DeleteEmployeeButton
              action={deleteEmployeeAction.bind(null, id)}
            />
          </div>
        ) : null}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="soft-panel">
          <div className="text-sm font-medium">Profile</div>
          <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2 text-sm">
            <dt className="col-span-1 text-slate-600">Branch</dt>
            <dd className="col-span-2 text-slate-900">
              {employee.branch?.name ?? "—"}
            </dd>

            <dt className="col-span-1 text-slate-600">Role</dt>
            <dd className="col-span-2 text-slate-900">{employee.roleLabel}</dd>

            <dt className="col-span-1 text-slate-600">Status</dt>
            <dd className="col-span-2 text-slate-900">{employee.status}</dd>

            <dt className="col-span-1 text-slate-600">Phone</dt>
            <dd className="col-span-2 text-slate-900">
              {employee.phone ?? "—"}
            </dd>

            <dt className="col-span-1 text-slate-600">Email</dt>
            <dd className="col-span-2 text-slate-900">
              {employee.email ?? "—"}
            </dd>

            <dt className="col-span-1 text-slate-600">Address</dt>
            <dd className="col-span-2 text-slate-900">
              {employee.address ?? "—"}
            </dd>
          </dl>
        </div>

        <div className="soft-panel">
          <div className="text-sm font-medium">Legal & Finance</div>
          <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2 text-sm">
            <dt className="col-span-1 text-slate-600">Birth Date</dt>
            <dd className="col-span-2 text-slate-900">
              {employee.birthDate
                ? new Date(employee.birthDate).toLocaleDateString()
                : "—"}
            </dd>

            <dt className="col-span-1 text-slate-600">KTP</dt>
            <dd className="col-span-2 text-slate-900">{employee.ktp ?? "—"}</dd>

            <dt className="col-span-1 text-slate-600">NPWP</dt>
            <dd className="col-span-2 text-slate-900">
              {employee.npwp ?? "—"}
            </dd>

            <dt className="col-span-1 text-slate-600">Bank</dt>
            <dd className="col-span-2 text-slate-900">
              {employee.bankName ?? "—"}
            </dd>

            <dt className="col-span-1 text-slate-600">Account No.</dt>
            <dd className="col-span-2 text-slate-900">
              {employee.bankAccountNumber ?? "—"}
            </dd>
          </dl>

          <hr className="my-4 border-slate-200/60" />

          <div className="text-sm font-medium">Emergency</div>
          <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2 text-sm">
            <dt className="col-span-1 text-slate-600">Name</dt>
            <dd className="col-span-2 text-slate-900">
              {employee.emergencyName ?? "—"}
            </dd>

            <dt className="col-span-1 text-slate-600">Phone</dt>
            <dd className="col-span-2 text-slate-900">
              {employee.emergencyPhone ?? "—"}
            </dd>
          </dl>

          <div className="mt-4 flex flex-wrap gap-2">
            {/* Actions moved to header */}
          </div>
        </div>

        {/* Conduct Summary & History for Trainers (unified card) */}
        {isTrainer ? (
          <div className="soft-panel md:col-span-2" id="conduct-history">
            {/* Header with month navigation */}
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-sm font-medium">Trainer Conduct</div>
                <div className="mt-1 text-xs text-slate-600">
                  Session history and summary for {monthLabel}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Link
                  href={`/employees/${id}?conductMonth=${prevMonthValue}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white/80 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                  title="Previous month"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                  </svg>
                </Link>

                <AutoRefreshQueryForm
                  action={`/employees/${id}`}
                  className="flex items-center"
                >
                  <input
                    name="conductMonth"
                    type="month"
                    defaultValue={conductMonthValue}
                    className="soft-input text-sm"
                  />
                </AutoRefreshQueryForm>

                {isCurrentMonth ? (
                  <span
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white/80 text-slate-300 cursor-not-allowed"
                    title="Already at current month"
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </span>
                ) : (
                  <Link
                    href={`/employees/${id}?conductMonth=${nextMonthValue}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white/80 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                    title="Next month"
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </Link>
                )}
              </div>
            </div>

            {/* Summary stats */}
            {/* Enhanced summary stats */}
            {(() => {
              const unitsFromSession = (startTime: Date | null, endTime: Date | null): number => {
                if (!startTime || !endTime) return 1;
                const startMinutes = startTime.getHours() * 60 + startTime.getMinutes();
                const endMinutes = endTime.getHours() * 60 + endTime.getMinutes();
                const mins = Math.max(0, endMinutes - startMinutes);
                if (mins <= 0) return 1;
                return mins / 60;
              };

              const nf1 = new Intl.NumberFormat(locale, {
                maximumFractionDigits: 1,
                minimumFractionDigits: 0,
              });

              // 1 hour = 1 session; 30 mins = 0.5
              const freeTrialUnits = trialReservations.filter((tr) => tr.trialType === "free").length;
              const paidTrialUnits = trialReservations.filter((tr) => tr.trialType === "paid").length;
              const paidSessionUnits = memberReservations.reduce(
                (sum, r) => sum + unitsFromSession(r.startTime ?? null, r.endTime ?? null),
                0,
              );
              const groupClassUnits = classSessions.reduce(
                (sum, s) => sum + unitsFromSession(s.startTime ?? null, s.endTime ?? null),
                0,
              );
              const totalUnits =
                freeTrialUnits + paidTrialUnits + paidSessionUnits + groupClassUnits;
              return (
                <div className="mt-4 grid gap-3 sm:grid-cols-5">
                  <div className="rounded-lg bg-white/60 p-3 text-center">
                    <div className="text-xs font-medium tracking-wide text-slate-500 uppercase">Free Trial</div>
                    <div className="mt-1 text-xl font-bold text-slate-900">{nf1.format(freeTrialUnits)}</div>
                  </div>
                  <div className="rounded-lg bg-white/60 p-3 text-center">
                    <div className="text-xs font-medium tracking-wide text-slate-500 uppercase">Paid Trial</div>
                    <div className="mt-1 text-xl font-bold text-slate-900">{nf1.format(paidTrialUnits)}</div>
                  </div>
                  <div className="rounded-lg bg-white/60 p-3 text-center">
                    <div className="text-xs font-medium tracking-wide text-slate-500 uppercase">Paid Session</div>
                    <div className="mt-1 text-xl font-bold text-slate-900">{nf1.format(paidSessionUnits)}</div>
                  </div>
                  <div className="rounded-lg bg-white/60 p-3 text-center">
                    <div className="text-xs font-medium tracking-wide text-slate-500 uppercase">Group Class</div>
                    <div className="mt-1 text-xl font-bold text-slate-900">{nf1.format(groupClassUnits)}</div>
                  </div>
                  <div className="rounded-lg bg-white/60 p-3 text-center">
                    <div className="text-xs font-medium tracking-wide text-slate-500 uppercase">Total</div>
                    <div className="mt-1 text-xl font-bold text-slate-900">{nf1.format(totalUnits)}</div>
                  </div>
                </div>
              );
            })()}

            {/* History table */}
            {conductRows.length === 0 ? (
              <div className="mt-4 text-sm text-slate-600">
                No conducted sessions found in {monthLabel}.
              </div>
            ) : (
              <div className="soft-table-wrap mt-4">
                <table className="w-full border-separate border-spacing-0 text-sm">
                  <thead>
                    <tr className="soft-thead text-center text-xs font-semibold tracking-wide uppercase">
                      <th className="soft-th">Date</th>
                      <th className="soft-th">Time</th>
                      <th className="soft-th">Customer</th>
                      <th className="soft-th">Package</th>
                      <th className="soft-th">Notes</th>
                      <th className="soft-th">Assessment</th>
                    </tr>
                  </thead>
                  <tbody>
                    {conductRows.map((r) => (
                      <tr key={`${r.source}-${r.bookingId}`} className="bg-white/60">
                        <td className="soft-td text-center text-slate-900">
                          {new Date(r.date).toLocaleDateString()}
                        </td>
                        <td className="soft-td text-center text-slate-700">
                          {fmtTime(r.startTime)}–{fmtTime(r.endTime)}
                        </td>
                        <td className="soft-td text-center font-medium text-slate-900">
                          <Link
                            href={`/customers/${r.customerId}`}
                            className="soft-link"
                          >
                            {r.customerName}
                          </Link>
                        </td>
                        <td className="soft-td text-center text-slate-700">
                          {r.source === "member" && r.packageName ? (
                            <span className="inline-flex items-center rounded bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-700">
                              {r.packageName}
                            </span>
                          ) : r.source === "member" ? (
                            <span className="text-xs text-slate-400">Member</span>
                          ) : (
                            <span className="inline-flex items-center rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                              Class
                            </span>
                          )}
                        </td>
                        <td className="soft-td text-center">
                          {r.source === "class" ? (
                            <form
                              action={updateSessionBookingNotesAction.bind(
                                null,
                                r.bookingId,
                                id,
                              )}
                              className="flex items-center justify-center gap-2"
                            >
                              <input
                                name="notes"
                                defaultValue={r.notes}
                                className="soft-input w-full max-w-[150px]"
                                placeholder="Add note..."
                              />
                              <button
                                type="submit"
                                className="soft-button text-xs"
                              >
                                Save
                              </button>
                            </form>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="soft-td text-center">
                          <AssessmentModalButton
                            customerId={r.customerId}
                            customerName={r.customerName}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
