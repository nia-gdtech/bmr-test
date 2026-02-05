import Link from "next/link";
import { PageTitle } from "@/components/PageTitle";
import { AutoRefreshQueryForm } from "@/components/AutoRefreshQueryForm";
import { BranchPill } from "@/components/BranchPill";
import { prisma } from "@/lib/db";
import { createSaleAction } from "@/app/(app)/sales/actions";
import { isoDateToInput } from "@/app/(app)/customers/_shared/counseling";
import { getBranchId, getRole } from "@/lib/auth";
import { isAllowed } from "@/lib/routeAccess";
import { getLocale, t } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { redirect } from "next/navigation";

export default async function SalesPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const role = await getRole();
  const branchId = await getBranchId();
  const scopedBranchId = role === "cs" && branchId ? branchId : null;

  const sp = searchParams ? await searchParams : {};
  const add =
    typeof sp.add === "string" &&
    ["1", "true", "yes"].includes(sp.add.toLowerCase());
  const mode =
    typeof sp.mode === "string" && sp.mode === "renewal" ? "renewal" : "new";
  const error = typeof sp.error === "string" ? sp.error : null;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";

  const saleTypeParam =
    typeof sp.saleType === "string" &&
    (sp.saleType === "new" || sp.saleType === "renewal")
      ? sp.saleType
      : "all";
  const packageIdParam = typeof sp.packageId === "string" ? sp.packageId : "";
  const branchIdParam = typeof sp.branchId === "string" ? sp.branchId : "";
  const from = typeof sp.from === "string" ? sp.from : "";
  const to = typeof sp.to === "string" ? sp.to : "";
  const preselectCustomerId =
    typeof sp.customerId === "string" ? sp.customerId.trim() : "";

  const canCreate = can(role, "sales.create");
  if (add && !canCreate) {
    redirect("/sales?error=forbidden");
  }

  const branchesForFilter = await prisma.branch.findMany({
    where: {
      status: "active",
      ...(scopedBranchId ? { id: scopedBranchId } : {}),
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true, code: true },
    take: 200,
  });

  const packagesForFilter = await prisma.package.findMany({
    where: { status: "active" },
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, type: true, basePrice: true },
    take: 200,
  });

  const selectedBranchIdForList = scopedBranchId
    ? scopedBranchId
    : branchIdParam && branchesForFilter.some((b) => b.id === branchIdParam)
      ? branchIdParam
      : "";

  const sales = await prisma.sale.findMany({
    where: {
      branch: { is: { status: "active" } },
      ...(selectedBranchIdForList ? { branchId: selectedBranchIdForList } : {}),
      ...(saleTypeParam !== "all" ? { saleType: saleTypeParam } : {}),
      ...(packageIdParam ? { packageId: packageIdParam } : {}),
      ...((from || to) && {
        date: {
          ...(from ? { gte: new Date(`${from}T00:00:00`) } : {}),
          ...(to ? { lte: new Date(`${to}T23:59:59.999`) } : {}),
        },
      }),
      ...(q
        ? {
            OR: [
              {
                customer: {
                  fullName: { contains: q, mode: "insensitive" },
                },
              },
              {
                invoice: {
                  is: {
                    number: { contains: q, mode: "insensitive" },
                  },
                },
              },
            ],
          }
        : {}),
    },
    orderBy: { date: "desc" },
    take: 100,
    include: {
      customer: { select: { fullName: true } },
      branch: { select: { name: true, code: true, color: true, status: true } },
      package: { select: { name: true } },
      invoice: { select: { number: true } },
    },
  });

  const [branches, packages, customers, promos, trialCustomers, preselectedCustomer] = add
    ? await Promise.all([
        Promise.resolve(branchesForFilter),
        Promise.resolve(packagesForFilter),
        prisma.customer.findMany({
          where: {
            status: "active",
            ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
            globalStatus: { in: ["memberActive", "memberInactive"] },
          },
          orderBy: { createdAt: "desc" },
          select: { id: true, fullName: true },
          take: 300,
        }),
        prisma.promo.findMany({
          where: { status: "active" },
          orderBy: { createdAt: "desc" },
          select: { id: true, name: true, type: true, value: true },
          take: 200,
        }),
        prisma.customer.findMany({
          where: {
            status: "active",
            ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
            globalStatus: { in: ["trialFree", "trialPaid"] },
            counseling: { isNot: null },
          },
          orderBy: { updatedAt: "desc" },
          select: { id: true, fullName: true, globalStatus: true, branchId: true },
          take: 300,
        }),
        // Fetch preselected customer if provided (for auto-filling branch, phone, email)
        preselectCustomerId
          ? prisma.customer.findUnique({
              where: { id: preselectCustomerId },
              select: { id: true, fullName: true, globalStatus: true, branchId: true, phone: true, email: true },
            })
          : Promise.resolve(null),
      ])
    : [[], [], [], [], [], null];

  // Ensure preselected customer is in the dropdown list
  const effectiveTrialCustomers = (() => {
    if (!preselectedCustomer) return trialCustomers;
    const exists = trialCustomers.some((c) => c.id === preselectedCustomer.id);
    if (exists) return trialCustomers;
    // Add preselected customer at the top if not in list
    return [preselectedCustomer, ...trialCustomers];
  })();

  // Auto-select branch from preselected customer
  const prefillBranchId = preselectedCustomer?.branchId ?? null;
  const prefillPhone = preselectedCustomer?.phone ?? "";
  const prefillEmail = preselectedCustomer?.email ?? "";

  const today = isoDateToInput(new Date());
  // (computed earlier)
  const nf = new Intl.NumberFormat(locale);
  const salesSummary = {
    count: sales.length,
  };

  const listQuery = new URLSearchParams();
  if (q) listQuery.set("q", q);
  if (saleTypeParam !== "all") listQuery.set("saleType", saleTypeParam);
  if (packageIdParam) listQuery.set("packageId", packageIdParam);
  if (selectedBranchIdForList)
    listQuery.set("branchId", selectedBranchIdForList);
  if (from) listQuery.set("from", from);
  if (to) listQuery.set("to", to);
  const listQueryString = listQuery.toString();
  const listQuerySuffix = listQueryString ? `?${listQueryString}` : "";

  return (
    <div>
      <PageTitle
        title={t(locale, "page.sales.title")}
        description={t(locale, "page.sales.desc")}
        className="mb-2"
      />

      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          Failed to save: {error}
        </div>
      ) : null}

      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col">
          <div className="mb-2 flex flex-wrap gap-2">
            {add ? (
              <Link href={`/sales${listQuerySuffix}`} className="soft-button">
                {t(locale, "common.cancel")}
              </Link>
            ) : canCreate ? (
              <Link
                href={`/sales?add=1&mode=new${listQueryString ? `&${listQueryString}` : ""}`}
                className="btn-add"
              >
                + {t(locale, "sales.new")}
              </Link>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
            <span className="whitespace-nowrap">
              {t(locale, "nav.sales")}: {" "}
              <span className="font-semibold text-slate-700">
                {nf.format(salesSummary.count)}
              </span>
            </span>
          </div>
        </div>

        <AutoRefreshQueryForm
          action="/sales"
          className="flex flex-wrap items-end gap-2"
          debounceMs={600}
        >
          {add ? (
            <>
              <input type="hidden" name="add" value="1" />
              <input type="hidden" name="mode" value={mode} />
            </>
          ) : null}

          <label className="block">
            <div className="text-xs text-slate-600">{t(locale, "common.search")}</div>
            <input
              name="q"
              defaultValue={q}
              placeholder={t(locale, "sales.searchPlaceholder")}
              className="soft-input mt-1 w-64"
            />
          </label>

          {!scopedBranchId ? (
            <label className="block">
              <div className="text-xs text-slate-600">Branch</div>
              <select
                name="branchId"
                defaultValue={selectedBranchIdForList}
                className="soft-input mt-1"
              >
                <option value="">All</option>
                {branchesForFilter.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code ?? b.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <label className="block">
            <div className="text-xs text-slate-600">Type</div>
            <select
              name="saleType"
              defaultValue={saleTypeParam}
              className="soft-input mt-1"
            >
              <option value="all">All</option>
              <option value="new">New</option>
              <option value="renewal">Renewal</option>
            </select>
          </label>

          <label className="block">
            <div className="text-xs text-slate-600">Package</div>
            <select
              name="packageId"
              defaultValue={packageIdParam}
              className="soft-input mt-1"
            >
              <option value="">All</option>
              {packagesForFilter.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <div className="text-xs text-slate-600">From</div>
            <input
              type="date"
              name="from"
              defaultValue={from}
              className="soft-input mt-1 w-40"
            />
          </label>

          <label className="block">
            <div className="text-xs text-slate-600">To</div>
            <input
              type="date"
              name="to"
              defaultValue={to}
              className="soft-input mt-1 w-40"
            />
          </label>
        </AutoRefreshQueryForm>
      </div>

      {add ? (
        <div className="soft-panel-muted mb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm font-medium text-slate-900">
              {t(locale, "sales.new")}
            </div>

            <div className="flex gap-2">
              <Link
                href={`/sales?add=1&mode=new${listQueryString ? `&${listQueryString}` : ""}`}
                className={`soft-button ${
                  mode === "new"
                    ? "border-blue-950 bg-blue-950 text-white hover:bg-blue-900"
                    : ""
                }`}
              >
                New
              </Link>
              <Link
                href={`/sales?add=1&mode=renewal${listQueryString ? `&${listQueryString}` : ""}`}
                className={`soft-button ${
                  mode === "renewal"
                    ? "border-blue-950 bg-blue-950 text-white hover:bg-blue-900"
                    : ""
                }`}
              >
                Renewal
              </Link>
            </div>
          </div>

          {branches.length === 0 ||
          packages.length === 0 ||
          (mode === "renewal" && customers.length === 0) ? (
            <div className="mt-4 text-sm text-slate-700">
              <div className="font-medium text-slate-900">
                Missing prerequisites
              </div>
              <p className="mt-2 text-sm text-slate-600">
                Sales require at least one Branch and Package.
                {mode === "renewal"
                  ? " Renewal also requires at least one Member."
                  : ""}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {role && isAllowed("/settings/branches", role) ? (
                  <Link href="/settings/branches" className="soft-button">
                    Manage Branches
                  </Link>
                ) : null}
                {role && isAllowed("/settings/packages", role) ? (
                  <Link href="/settings/packages" className="soft-button">
                    Manage Packages
                  </Link>
                ) : null}
                {can(role, "customers.create") ? (
                  <Link href="/customers/new" className="soft-button">
                    Add Member
                  </Link>
                ) : null}
              </div>
            </div>
          ) : (
            <form action={createSaleAction} className="mt-4">
              <input type="hidden" name="saleType" value={mode} />
              <div className="grid gap-4 md:grid-cols-2">
                <label className="block">
                  <span className="text-sm font-medium">Date</span>
                  <input
                    name="date"
                    type="date"
                    defaultValue={today}
                    className="soft-input mt-2 w-full"
                    disabled={!canCreate}
                  />
                </label>

                <div />

                {mode === "renewal" ? (
                  <label className="block">
                    <span className="text-sm font-medium">Member *</span>
                    <select
                      name="customerId"
                      required
                      className="soft-select mt-2 w-full"
                      defaultValue={customers[0]?.id}
                      disabled={!canCreate}
                    >
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.fullName}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <div className="grid gap-4">
                    <label className="block">
                      <span className="text-sm font-medium">
                        Trial Customer (optional)
                      </span>
                      <select
                        name="customerId"
                        className="soft-select mt-2 w-full"
                        defaultValue={preselectCustomerId || ""}
                        disabled={!canCreate}
                      >
                        <option value="">—</option>
                        {effectiveTrialCustomers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.fullName}
                            {c.globalStatus === "trialFree" ||
                            c.globalStatus === "trialPaid"
                              ? ""
                              : ` (${c.globalStatus})`}
                          </option>
                        ))}
                      </select>
                      <div className="mt-1 text-xs text-slate-600">
                        If the person already did a trial, pick them here.
                      </div>
                    </label>

                    <label className="block">
                      <span className="text-sm font-medium">
                        New Member Name
                      </span>
                      <input
                        name="customerName"
                        type="text"
                        placeholder="If not in list, type name"
                        className="soft-input mt-2 w-full"
                        disabled={!canCreate}
                      />
                    </label>
                  </div>
                )}

                <label className="block">
                  <span className="text-sm font-medium">Branch *</span>
                  <select
                    name="branchId"
                    required
                    className="soft-select mt-2 w-full"
                    defaultValue={prefillBranchId ?? branches[0]?.id}
                    disabled={!canCreate}
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </label>

                {mode === "new" ? (
                  <>
                    <label className="block">
                      <span className="text-sm font-medium">Phone</span>
                      <input
                        name="customerPhone"
                        type="text"
                        placeholder="Optional"
                        defaultValue={prefillPhone}
                        className="soft-input mt-2 w-full"
                        disabled={!canCreate}
                      />
                    </label>

                    <label className="block">
                      <span className="text-sm font-medium">Email</span>
                      <input
                        name="customerEmail"
                        type="email"
                        placeholder="Optional"
                        defaultValue={prefillEmail}
                        className="soft-input mt-2 w-full"
                        disabled={!canCreate}
                      />
                    </label>
                  </>
                ) : null}

                <label className="block md:col-span-2">
                  <span className="text-sm font-medium">Package *</span>
                  <select
                    name="packageId"
                    required
                    className="soft-select mt-2 w-full"
                    defaultValue={packages[0]?.id}
                    disabled={!canCreate}
                  >
                    {packages.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.type}) — {p.basePrice.toLocaleString()}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-sm font-medium">Promo</span>
                  <select
                    name="promoId"
                    defaultValue=""
                    className="soft-select mt-2 w-full"
                    disabled={!canCreate}
                  >
                    <option value="">—</option>
                    {promos.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.type} {p.value})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-sm font-medium">Discount (amount)</span>
                  <input
                    name="discount"
                    inputMode="numeric"
                    placeholder="0"
                    className="soft-input mt-2 w-full"
                    disabled={!canCreate}
                  />
                </label>

                <label className="block">
                  <span className="text-sm font-medium">Payment Method</span>
                  <input
                    name="paymentMethod"
                    placeholder="Cash / Transfer / etc"
                    className="soft-input mt-2 w-full"
                    disabled={!canCreate}
                  />
                </label>

                <label className="block md:col-span-2">
                  <span className="text-sm font-medium">Notes</span>
                  <textarea
                    name="notes"
                    className="soft-input mt-2 w-full"
                    rows={3}
                    disabled={!canCreate}
                  />
                </label>
              </div>

              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="submit"
                  disabled={!canCreate}
                  className={`soft-button px-4 py-2 text-sm font-medium ${
                    canCreate
                      ? "border-blue-950 bg-blue-950 text-white hover:bg-blue-900"
                      : "border-slate-200 bg-slate-200 text-slate-500"
                  }`}
                >
                  Create Sale
                </button>
              </div>
            </form>
          )}
        </div>
      ) : null}

      <div className="soft-table-wrap">
        <div>
          <table className="w-full border-separate border-spacing-0">
            <thead className="soft-thead">
              <tr>
                <th className="soft-th">{t(locale, "table.invoice")}</th>
                <th className="soft-th">{t(locale, "table.date")}</th>
                <th className="soft-th">{t(locale, "table.member")}</th>
                <th className="soft-th">{t(locale, "table.branch")}</th>
                <th className="soft-th">{t(locale, "table.package")}</th>
                <th className="soft-th">{t(locale, "table.finalPrice")}</th>
              </tr>
            </thead>
            <tbody>
              {sales.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-sm text-slate-600">
                    {t(locale, "sales.empty")}
                  </td>
                </tr>
              ) : (
                sales.map((s) => (
                  <tr key={s.id}>
                    <td className="soft-td">
                      <Link href={`/sales/${s.id}`} className="soft-link">
                        {s.invoice?.number ?? "—"}
                      </Link>
                    </td>
                    <td className="soft-td">
                      {new Date(s.date).toLocaleDateString()}
                    </td>
                    <td className="soft-td">{s.customer.fullName}</td>
                    <td className="soft-td">
                      <BranchPill
                        code={s.branch.code}
                        name={s.branch.name}
                        color={s.branch.color}
                        status={s.branch.status}
                      />
                    </td>
                    <td className="soft-td">{s.package.name}</td>
                    <td className="soft-td">{s.finalPrice.toLocaleString()}</td>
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
