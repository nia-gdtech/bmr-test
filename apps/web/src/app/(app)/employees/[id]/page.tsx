import { prisma } from "@/lib/db";
import { getRole } from "@/lib/auth";
import Link from "next/link";
import { getLocale, t } from "@/lib/i18n";
import {
  deleteEmployeeAction,
  updateSessionBookingNotesAction,
} from "@/app/(app)/employees/actions";
import { DeleteEmployeeButton } from "./_components/DeleteEmployeeButton";

function fmtTime(d: Date | null | undefined): string {
  if (!d) return "—";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export default async function EmployeeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const locale = await getLocale();
  const { id } = await params;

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

  // Current fiscal year range (Oct - Sep)
  const now = new Date();
  const fyEndYear =
    now.getMonth() + 1 >= 10 ? now.getFullYear() + 1 : now.getFullYear();
  const fyStartDate = new Date(fyEndYear - 1, 9, 1); // Oct 1
  const fyEndDate = new Date(fyEndYear, 8, 30, 23, 59, 59, 999); // Sep 30

  // Get class sessions conducted by this trainer
  const classSessions = isTrainer
    ? await prisma.classSession.findMany({
        where: {
          trainerId: id,
          status: { in: ["done", "confirmed"] },
          date: { gte: fyStartDate, lte: fyEndDate },
        },
        select: {
          date: true,
          startTime: true,
          endTime: true,
        },
      })
    : [];

  // Get trial reservations conducted by this trainer
  const trialReservations = isTrainer
    ? await prisma.trialReservation.findMany({
        where: {
          trainerId: id,
          status: "done",
          trialAt: { gte: fyStartDate, lte: fyEndDate },
        },
        select: { trialAt: true },
      })
    : [];

  // Calculate conduct hours
  let conductMinutes = 0;
  for (const session of classSessions) {
    if (session.startTime && session.endTime) {
      const startMinutes =
        session.startTime.getHours() * 60 + session.startTime.getMinutes();
      const endMinutes =
        session.endTime.getHours() * 60 + session.endTime.getMinutes();
      conductMinutes += Math.max(0, endMinutes - startMinutes);
    } else {
      conductMinutes += 60; // Default 60 min
    }
  }
  const conductHours = conductMinutes / 60;
  const trialsDone = trialReservations.length;

  const role = await getRole();
  const canEdit = role === "admin";

  const conductSessions = isTrainer
    ? await prisma.classSession.findMany({
        where: {
          trainerId: id,
          status: { in: ["done", "confirmed"] },
          date: { gte: fyStartDate, lte: fyEndDate },
        },
        orderBy: [
          { date: "desc" },
          { startTime: "desc" },
          { createdAt: "desc" },
        ],
        take: 100,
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

  const conductRows = conductSessions.flatMap((s) =>
    s.bookings.map((b) => ({
      bookingId: b.id,
      date: s.date,
      startTime: s.startTime,
      endTime: s.endTime,
      customerId: b.customer.id,
      customerName: b.customer.fullName,
      attendanceStatus: b.status,
      notes: b.notes ?? "",
    })),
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

        {/* Conduct Summary for Trainers */}
        {isTrainer ? (
          <div className="soft-panel md:col-span-2">
            <div className="text-sm font-medium">Conduct Summary</div>
            <div className="mt-1 text-xs text-slate-600">
              Current fiscal year (Oct {fyEndYear - 1} – Sep {fyEndYear})
            </div>

            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <div className="rounded-lg bg-white/60 p-4">
                <div className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                  Sessions Conducted
                </div>
                <div className="mt-1 text-2xl font-bold text-slate-900">
                  {classSessions.length}
                </div>
              </div>

              <div className="rounded-lg bg-white/60 p-4">
                <div className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                  Total Hours
                </div>
                <div className="mt-1 text-2xl font-bold text-slate-900">
                  {conductHours.toFixed(1)}
                </div>
              </div>

              <div className="rounded-lg bg-white/60 p-4">
                <div className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                  Trials Done
                </div>
                <div className="mt-1 text-2xl font-bold text-slate-900">
                  {trialsDone}
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {/* Conduct History for Trainers */}
        {isTrainer ? (
          <div className="soft-panel md:col-span-2" id="conduct-history">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium">Conduct History</div>
                <div className="mt-1 text-xs text-slate-600">
                  Latest conducted sessions with customers. Add notes per
                  customer and link to assessment upload.
                </div>
              </div>
            </div>

            {conductRows.length === 0 ? (
              <div className="mt-4 text-sm text-slate-600">
                No conducted sessions found in this fiscal year.
              </div>
            ) : (
              <div className="soft-table-wrap mt-4">
                <table className="w-full border-separate border-spacing-0 text-sm">
                  <thead>
                    <tr className="soft-thead text-left text-xs font-semibold tracking-wide uppercase">
                      <th className="soft-th">Date</th>
                      <th className="soft-th">Time</th>
                      <th className="soft-th">Customer</th>
                      <th className="soft-th">Status</th>
                      <th className="soft-th">Notes</th>
                      <th className="soft-th text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {conductRows.map((r) => (
                      <tr key={r.bookingId} className="bg-white/60">
                        <td className="soft-td text-slate-900">
                          {new Date(r.date).toLocaleDateString()}
                        </td>
                        <td className="soft-td text-slate-700">
                          {fmtTime(r.startTime)}–{fmtTime(r.endTime)}
                        </td>
                        <td className="soft-td font-medium text-slate-900">
                          <Link
                            href={`/customers/${r.customerId}`}
                            className="soft-link"
                          >
                            {r.customerName}
                          </Link>
                        </td>
                        <td className="soft-td text-slate-700">
                          {r.attendanceStatus}
                        </td>
                        <td className="soft-td">
                          <form
                            action={updateSessionBookingNotesAction.bind(
                              null,
                              r.bookingId,
                              id,
                            )}
                            className="flex items-center gap-2"
                          >
                            <input
                              name="notes"
                              defaultValue={r.notes}
                              className="soft-input w-full"
                              placeholder="Add note..."
                            />
                            <button
                              type="submit"
                              className="soft-button text-xs"
                            >
                              Save
                            </button>
                          </form>
                        </td>
                        <td className="soft-td text-right">
                          <div className="flex items-center justify-end gap-2">
                            <Link
                              href={`/customers/${r.customerId}#assessment-images`}
                              className="soft-button text-xs"
                            >
                              Open customer assessments
                            </Link>
                          </div>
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
