import { BranchPill } from "@/components/BranchPill";
import { prisma } from "@/lib/db";
import { getBranchId, getRole } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { recomputeCustomerGlobalStatus } from "@/lib/customerStatus";
import Link from "next/link";
import { deleteCustomerAction, uploadAssessmentImageAction } from "./actions";
import { DeleteCustomerButton } from "./_components/DeleteCustomerButton";
import { getLocale, t } from "@/lib/i18n";
import { GLOBAL_STATUS_LABELS } from "@/lib/customerLabels";

function isExpired(expiresAt: Date | null | undefined): boolean {
  if (!expiresAt) return false;
  const now = new Date();
  const end = new Date(expiresAt);
  end.setHours(23, 59, 59, 999);
  return end.getTime() < now.getTime();
}

function fmtTime(d: Date | null | undefined): string {
  if (!d) return "—";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function normalizeSessionStatusForUi(value: string | null | undefined):
  | "scheduled"
  | "done"
  | "canceled" {
  const raw = String(value ?? "").trim().toLowerCase();
  if (raw === "attended" || raw === "done") return "done";
  if (raw === "canceled" || raw === "cancelled" || raw === "noshow" || raw === "late")
    return "canceled";
  return "scheduled";
}

function effectiveSessionBookingStatus(
  bookingStatus: string | null | undefined,
  sessionStatus: string | null | undefined,
): "scheduled" | "done" | "canceled" {
  if (bookingStatus && bookingStatus !== "registered") {
    return normalizeSessionStatusForUi(bookingStatus);
  }
  return normalizeSessionStatusForUi(sessionStatus);
}

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const locale = await getLocale();

  const role = await getRole();
  const branchId = await getBranchId();
  const scopedBranchId =
    (role === "cs" || role === "trainer") && branchId ? branchId : null;

  const customer = await prisma.customer.findFirst({
    where: {
      id,
      OR: [{ branchId: null }, { branch: { is: { status: "active" } } }],
      ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
    },
    include: {
      counseling: true,
      assessments: {
        orderBy: [{ createdAt: "desc" }],
        include: { items: true },
      },
      assessmentImages: {
        orderBy: [{ createdAt: "desc" }],
        take: 50,
        include: {
          uploadedByEmployee: { select: { id: true, name: true } },
        },
      },
      sales: {
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        take: 50,
        include: {
          invoice: { select: { number: true, issuedAt: true } },
          package: { select: { name: true } },
          branch: {
            select: { id: true, name: true, code: true, color: true, status: true },
          },
          pass: {
            select: {
              expiresAt: true,
              remainingSessions: true,
              totalSessions: true,
              status: true,
            },
          },
        },
      },
      trialReservations: {
        orderBy: [{ trialAt: "desc" }, { createdAt: "desc" }],
        take: 20,
        include: {
          trainer: { select: { id: true, name: true } },
          branch: {
            select: { id: true, name: true, code: true, color: true, status: true },
          },
        },
      },
      memberReservations: {
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        take: 20,
        include: {
          trainer: { select: { id: true, name: true } },
          branch: {
            select: { id: true, name: true, code: true, color: true, status: true },
          },
        },
      },
      bookings: {
        orderBy: [{ createdAt: "desc" }],
        take: 20,
        include: {
          session: {
            select: {
              id: true,
              title: true,
              groupName: true,
              date: true,
              startTime: true,
              endTime: true,
              status: true,
              branch: {
                select: { id: true, name: true, code: true, color: true, status: true },
              },
              trainer: { select: { id: true, name: true } },
            },
          },
        },
      },
    },
  });

  if (customer) {
    // Keep the stored globalStatus in sync with tickets/expiry.
    await recomputeCustomerGlobalStatus(prisma, id);
  }
  const canEdit = can(role, "customers.update");
  const canDelete = can(role, "customers.delete");
  const canUploadAssessment =
    role === "admin" || role === "cs" || role === "trainer";

  if (!customer) {
    return (
      <div>
        <div className="mb-4 flex items-center gap-2">
          <Link
            href="/customers"
            className="text-slate-500 hover:text-slate-700"
          >
            <svg
              className="h-5 w-5"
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
          <h1 className="text-xl font-semibold text-slate-900">
            Customer Not Found
          </h1>
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Header with back arrow, name, and delete button */}
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/customers"
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            title="Back to Customers"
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
              {customer.fullName}
            </h1>
            <p className="text-sm text-slate-500">
              Customer profile and history
            </p>
          </div>
        </div>

        {canDelete ? (
          <DeleteCustomerButton action={deleteCustomerAction.bind(null, id)} />
        ) : null}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {/* 1. PROFILE + COUNSELING (merged) */}
        <div className="soft-panel md:col-span-2">
          <div className="flex items-center justify-between gap-3">
            <div className="text-sm font-medium">Profile & Counseling</div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`/api/customers/${id}/counseling/pdf`}
                target="_blank"
                rel="noreferrer"
                className="soft-button text-xs"
              >
                Print PDF
              </a>
              {canEdit ? (
                <Link
                  href={`/customers/${id}/edit`}
                  className="soft-button text-xs"
                >
                  Edit
                </Link>
              ) : null}
            </div>
          </div>

          <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2 text-sm">
            <dt className="col-span-1 text-slate-600">Global status</dt>
            <dd className="col-span-2 text-slate-900">
              <span className="soft-badge">
                {GLOBAL_STATUS_LABELS[customer.globalStatus as keyof typeof GLOBAL_STATUS_LABELS] ??
                  String(customer.globalStatus)}
              </span>
            </dd>

            <dt className="col-span-1 text-slate-600">Phone</dt>
            <dd className="col-span-2 text-slate-900">
              {customer.phone ?? "—"}
            </dd>

            <dt className="col-span-1 text-slate-600">Email</dt>
            <dd className="col-span-2 text-slate-900">
              {customer.email ?? "—"}
            </dd>

            <dt className="col-span-1 text-slate-600">DOB</dt>
            <dd className="col-span-2 text-slate-900">
              {customer.dateOfBirth
                ? new Date(customer.dateOfBirth).toLocaleDateString()
                : "—"}
            </dd>

            <dt className="col-span-1 text-slate-600">Gender</dt>
            <dd className="col-span-2 text-slate-900">
              {customer.gender ?? "—"}
            </dd>

            <dt className="col-span-1 text-slate-600">Address</dt>
            <dd className="col-span-2 text-slate-900">
              {customer.address ?? "—"}
            </dd>
          </dl>

          {canEdit &&
          customer.globalStatus !== "memberActive" &&
          customer.globalStatus !== "memberInactive" ? (
            <div className="mt-4">
              <Link
                href={`/sales?add=1&mode=new&customerId=${encodeURIComponent(id)}`}
                className="btn-primary"
              >
                Trial → Member
              </Link>
            </div>
          ) : null}

          <details className="mt-4 rounded-md border border-slate-200 bg-white/50 p-3">
            <summary className="cursor-pointer text-sm font-medium text-slate-800">
              View counseling details
            </summary>
            <div className="mt-3 text-sm text-slate-700">
              {customer.counseling ? (
                <div>
                  <div className="text-xs text-slate-600">Stored payload</div>
                  <pre className="mt-2 max-h-80 overflow-auto rounded-md bg-slate-950/10 p-3 text-xs text-slate-900">
                    {JSON.stringify(customer.counseling.payload, null, 2)}
                  </pre>
                </div>
              ) : (
                "No counseling data saved."
              )}
            </div>
          </details>
        </div>

        {/* 2. ASSESSMENT IMAGES (upload + gallery) */}
        <div className="soft-panel md:col-span-2" id="assessment-images">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium">Assessment Images</div>
              <div className="mt-1 text-xs text-slate-600">
                Upload assessment screenshots/photos (image only).
              </div>
            </div>
          </div>

          {canUploadAssessment ? (
            <form
              action={uploadAssessmentImageAction.bind(null, id)}
              className="mt-4 grid gap-3 md:grid-cols-6"
            >
              <label className="block md:col-span-3">
                <span className="text-sm font-medium text-slate-800">
                  Image *
                </span>
                <input
                  type="file"
                  name="image"
                  accept="image/*"
                  required
                  className="soft-input mt-2 w-full"
                />
              </label>

              <label className="block md:col-span-3">
                <span className="text-sm font-medium text-slate-800">
                  Notes
                </span>
                <input
                  name="notes"
                  className="soft-input mt-2 w-full"
                  placeholder="Optional notes"
                />
              </label>

              <div className="flex justify-end md:col-span-6">
                <button type="submit" className="btn-primary">
                  Upload
                </button>
              </div>
            </form>
          ) : null}

          {customer.assessmentImages.length === 0 ? (
            <div className="mt-4 text-sm text-slate-600">
              No assessment images yet.
            </div>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {customer.assessmentImages.map((img) => (
                <a
                  key={img.id}
                  href={img.imageUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="group overflow-hidden rounded-lg border border-slate-200 bg-white/60"
                  title="Open image"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.imageUrl}
                    alt="Assessment"
                    className="h-44 w-full object-cover transition group-hover:scale-[1.02]"
                    loading="lazy"
                  />
                  <div className="p-3">
                    <div className="text-xs text-slate-500">
                      {new Date(img.createdAt).toLocaleString()}
                      {img.uploadedByRole ? ` • ${img.uploadedByRole}` : ""}
                      {img.uploadedByEmployee?.name
                        ? ` • ${img.uploadedByEmployee.name}`
                        : ""}
                    </div>
                    {img.notes ? (
                      <div className="mt-1 text-sm text-slate-800">
                        {img.notes}
                      </div>
                    ) : null}
                  </div>
                </a>
              ))}
            </div>
          )}

          <details className="mt-6 rounded-md border border-slate-200 bg-white/40 p-3">
            <summary className="cursor-pointer text-sm font-medium text-slate-800">
              Legacy assessment table
            </summary>
            {customer.assessments.length === 0 ? (
              <div className="mt-3 text-sm text-slate-600">
                No legacy assessments.
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {customer.assessments.map((a) => (
                  <div
                    key={a.id}
                    className="rounded-md border border-slate-200 bg-white/50 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-sm font-medium text-slate-900">
                        {new Date(a.createdAt).toLocaleString()}
                      </div>
                      <div className="text-xs text-slate-500">
                        {a.items.length} item(s)
                      </div>
                    </div>

                    {a.notes ? (
                      <div className="mt-2 text-sm text-slate-700">
                        <span className="text-slate-500">Notes:</span> {a.notes}
                      </div>
                    ) : null}

                    {a.items.length ? (
                      <div className="mt-3 overflow-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="text-left text-xs font-semibold tracking-wide text-slate-500 uppercase">
                              <th className="py-2">Category</th>
                              <th className="py-2">Test</th>
                              <th className="py-2">Side</th>
                              <th className="py-2">Grade</th>
                              <th className="py-2 text-right">Score</th>
                            </tr>
                          </thead>
                          <tbody>
                            {a.items.map((it) => (
                              <tr
                                key={it.id}
                                className="border-t border-slate-200"
                              >
                                <td className="py-2 pr-3">{it.category}</td>
                                <td className="py-2 pr-3">{it.testName}</td>
                                <td className="py-2 pr-3">{it.side ?? "—"}</td>
                                <td className="py-2 pr-3">
                                  {it.gradeRef ?? "—"}
                                </td>
                                <td className="py-2 text-right">
                                  {typeof it.score === "number"
                                    ? it.score
                                    : "—"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </details>
        </div>

        {/* 4. PURCHASE HISTORY (merged with Tickets info) */}
        <div className="soft-panel md:col-span-2">
          <div className="text-sm font-medium">Purchase History</div>
          <div className="mt-1 text-xs text-slate-600">
            Latest 50 purchases with ticket balance info.
          </div>

          <div className="soft-table-wrap mt-3">
            <table className="w-full border-separate border-spacing-0">
              <thead>
                <tr className="soft-thead text-left text-xs font-semibold tracking-wide uppercase">
                  <th className="soft-th">{t(locale, "table.purchaseDate")}</th>
                  <th className="soft-th">{t(locale, "table.package")}</th>
                  <th className="soft-th">{t(locale, "table.branch")}</th>
                  <th className="soft-th">{t(locale, "table.sessionsLeft")}</th>
                  <th className="soft-th">{t(locale, "table.expires")}</th>
                  <th className="soft-th">{t(locale, "table.invoice")}</th>
                  <th className="soft-th">{t(locale, "table.finalPrice")}</th>
                </tr>
              </thead>
              <tbody>
                {customer.sales.map((s) => {
                  const passExpired = s.pass
                    ? isExpired(s.pass.expiresAt)
                    : false;
                  return (
                    <tr key={s.id} className="text-xs text-slate-700">
                      <td className="soft-td">
                        {new Date(s.date).toISOString().slice(0, 10)}
                      </td>
                      <td className="soft-td text-slate-900">
                        {s.package.name}
                      </td>
                      <td className="soft-td">
                        <BranchPill
                          code={s.branch.code ?? s.branch.name}
                          name={s.branch.name}
                          color={s.branch.color}
                          status={s.branch.status}
                        />
                      </td>
                      <td className="soft-td">
                        {s.pass
                          ? `${s.pass.remainingSessions}/${s.pass.totalSessions}`
                          : "—"}
                      </td>
                      <td className="soft-td">
                        <span
                          className={
                            passExpired ? "font-semibold text-rose-700" : ""
                          }
                        >
                          {s.pass?.expiresAt
                            ? new Date(s.pass.expiresAt)
                                .toISOString()
                                .slice(0, 10)
                            : "—"}
                        </span>
                      </td>
                      <td className="soft-td">
                        <Link href={`/sales/${s.id}`} className="soft-link">
                          {s.invoice?.number ?? "—"}
                        </Link>
                      </td>
                      <td className="soft-td">
                        {s.finalPrice.toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {customer.sales.length === 0 ? (
            <div className="mt-2 text-xs text-slate-600">No purchases yet.</div>
          ) : null}
        </div>

        {/* 5. TRIAL RESERVATION HISTORY */}
        <div className="soft-panel md:col-span-2">
          <div className="text-sm font-medium">Trial Reservation History</div>
          <div className="mt-1 text-xs text-slate-600">
            Latest 20 trial reservations.
          </div>

          <div className="soft-table-wrap mt-3">
            <table className="w-full border-separate border-spacing-0">
              <thead>
                <tr className="soft-thead text-left text-xs font-semibold tracking-wide uppercase">
                  <th className="soft-th">{t(locale, "table.date")}</th>
                  <th className="soft-th">{t(locale, "table.trial")}</th>
                  <th className="soft-th">{t(locale, "table.time")}</th>
                  <th className="soft-th">{t(locale, "table.trainer")}</th>
                  <th className="soft-th">{t(locale, "table.location")}</th>
                  <th className="soft-th">{t(locale, "common.notes")}</th>
                  <th className="soft-th">F/P</th>
                  <th className="soft-th">{t(locale, "common.status")}</th>
                </tr>
              </thead>
              <tbody>
                {customer.trialReservations.map((tr) => (
                  <tr key={tr.id} className="text-xs text-slate-700">
                    <td className="soft-td">
                      {new Date(tr.bookingDate).toISOString().slice(0, 10)}
                    </td>
                    <td className="soft-td">
                      {tr.trialAt
                        ? new Date(tr.trialAt).toISOString().slice(0, 10)
                        : "—"}
                    </td>
                    <td className="soft-td">
                      {tr.trialAt ? fmtTime(tr.trialAt) : "—"}
                    </td>
                    <td className="soft-td">{tr.trainer?.name ?? "—"}</td>
                    <td className="soft-td">
                      {tr.branch ? (
                        <BranchPill
                          code={tr.branch.code ?? tr.branch.name}
                          name={tr.branch.name}
                          color={tr.branch.color}
                          status={tr.branch.status}
                        />
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="soft-td">{tr.whyBooking ?? "—"}</td>
                    <td className="soft-td">{tr.trialType}</td>
                    <td className="soft-td">{tr.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {customer.trialReservations.length === 0 ? (
            <div className="mt-2 text-xs text-slate-600">No trials yet.</div>
          ) : null}
        </div>

        <div className="soft-panel md:col-span-2">
          <div className="text-sm font-medium">Member Reservation History</div>
          <div className="mt-1 text-xs text-slate-600">
            Latest 20 member reservations.
          </div>

          <div className="soft-table-wrap mt-3">
            <table className="w-full border-separate border-spacing-0">
              <thead>
                <tr className="soft-thead text-left text-xs font-semibold tracking-wide uppercase">
                  <th className="soft-th">{t(locale, "table.date")}</th>
                  <th className="soft-th">{t(locale, "table.start")}</th>
                  <th className="soft-th">{t(locale, "table.end")}</th>
                  <th className="soft-th">{t(locale, "table.trainer")}</th>
                  <th className="soft-th">{t(locale, "table.location")}</th>
                  <th className="soft-th">{t(locale, "common.status")}</th>
                  <th className="soft-th">{t(locale, "common.notes")}</th>
                </tr>
              </thead>
              <tbody>
                {customer.memberReservations.map((mr) => (
                  <tr key={mr.id} className="text-xs text-slate-700">
                    <td className="soft-td">
                      {new Date(mr.date).toISOString().slice(0, 10)}
                    </td>
                    <td className="soft-td">
                      {mr.startTime ? fmtTime(mr.startTime) : "—"}
                    </td>
                    <td className="soft-td">
                      {mr.endTime ? fmtTime(mr.endTime) : "—"}
                    </td>
                    <td className="soft-td">{mr.trainer?.name ?? "—"}</td>
                    <td className="soft-td">
                      {mr.branch ? (
                        <BranchPill
                          code={mr.branch.code ?? mr.branch.name}
                          name={mr.branch.name}
                          color={mr.branch.color}
                          status={mr.branch.status}
                        />
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="soft-td">{mr.status}</td>
                    <td className="soft-td">{mr.notes ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {customer.memberReservations.length === 0 ? (
            <div className="mt-2 text-xs text-slate-600">
              No member reservations yet.
            </div>
          ) : null}
        </div>

        <div className="soft-panel md:col-span-2">
          <div className="text-sm font-medium">Group Class History</div>
          <div className="mt-1 text-xs text-slate-600">
            Latest 20 group class reservations.
          </div>

          <div className="soft-table-wrap mt-3">
            <table className="w-full border-separate border-spacing-0">
              <thead>
                <tr className="soft-thead text-left text-xs font-semibold tracking-wide uppercase">
                  <th className="soft-th">{t(locale, "table.date")}</th>
                  <th className="soft-th">{t(locale, "table.start")}</th>
                  <th className="soft-th">{t(locale, "table.end")}</th>
                  <th className="soft-th">Class</th>
                  <th className="soft-th">{t(locale, "table.trainer")}</th>
                  <th className="soft-th">{t(locale, "table.location")}</th>
                  <th className="soft-th">{t(locale, "common.status")}</th>
                </tr>
              </thead>
              <tbody>
                {customer.bookings.map((bk) => (
                  <tr key={bk.id} className="text-xs text-slate-700">
                    <td className="soft-td">
                      {bk.session?.date
                        ? new Date(bk.session.date).toISOString().slice(0, 10)
                        : "—"}
                    </td>
                    <td className="soft-td">
                      {bk.session?.startTime ? fmtTime(bk.session.startTime) : "—"}
                    </td>
                    <td className="soft-td">
                      {bk.session?.endTime ? fmtTime(bk.session.endTime) : "—"}
                    </td>
                    <td className="soft-td">
                      {bk.session?.groupName ?? bk.session?.title ?? "—"}
                    </td>
                    <td className="soft-td">{bk.session?.trainer?.name ?? "—"}</td>
                    <td className="soft-td">
                      {bk.session?.branch ? (
                        <BranchPill
                          code={bk.session.branch.code ?? bk.session.branch.name}
                          name={bk.session.branch.name}
                          color={bk.session.branch.color}
                          status={bk.session.branch.status}
                        />
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="soft-td">
                      {effectiveSessionBookingStatus(bk.status, bk.session?.status)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {customer.bookings.length === 0 ? (
            <div className="mt-2 text-xs text-slate-600">
              No group class reservations yet.
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
