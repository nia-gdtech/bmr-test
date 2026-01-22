import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import Link from "next/link";
import { getLocale, t } from "@/lib/i18n";

export default async function SaleDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const locale = await getLocale();
  const { id } = await params;

  const sale = await prisma.sale.findUnique({
    where: { id },
    include: {
      branch: true,
      customer: true,
      package: true,
      invoice: true,
    },
  });

  if (!sale) {
    return (
      <div>
        <PageTitle title={t(locale, "page.sale.title")} description="Not found." />
        <Link
          href="/sales/list"
          className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm"
        >
          Back to Sales List
        </Link>
      </div>
    );
  }

  return (
    <div>
      <PageTitle
        title={sale.invoice?.number ?? "Sale"}
        description={t(locale, "page.sale.desc")}
      />

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-zinc-200 bg-white p-4">
          <div className="text-sm font-medium">Sale</div>
          <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2 text-sm">
            <dt className="col-span-1 text-zinc-600">Date</dt>
            <dd className="col-span-2 text-zinc-900">
              {new Date(sale.date).toLocaleDateString()}
            </dd>

            <dt className="col-span-1 text-zinc-600">Member</dt>
            <dd className="col-span-2 text-zinc-900">
              <Link
                href={`/customers/${sale.customerId}`}
                className="hover:underline"
              >
                {sale.customer.fullName}
              </Link>
            </dd>

            <dt className="col-span-1 text-zinc-600">Branch</dt>
            <dd className="col-span-2 text-zinc-900">{sale.branch.name}</dd>

            <dt className="col-span-1 text-zinc-600">Package</dt>
            <dd className="col-span-2 text-zinc-900">{sale.package.name}</dd>

            <dt className="col-span-1 text-zinc-600">Base Price</dt>
            <dd className="col-span-2 text-zinc-900">
              {sale.basePrice.toLocaleString()}
            </dd>

            <dt className="col-span-1 text-zinc-600">Discount</dt>
            <dd className="col-span-2 text-zinc-900">
              {(sale.discount ?? 0).toLocaleString()}
            </dd>

            <dt className="col-span-1 text-zinc-600">Final Price</dt>
            <dd className="col-span-2 text-zinc-900">
              {sale.finalPrice.toLocaleString()}
            </dd>

            <dt className="col-span-1 text-zinc-600">Payment</dt>
            <dd className="col-span-2 text-zinc-900">
              {sale.paymentStatus}
              {sale.paymentMethod ? ` (${sale.paymentMethod})` : ""}
            </dd>

            <dt className="col-span-1 text-zinc-600">Notes</dt>
            <dd className="col-span-2 text-zinc-900">{sale.notes ?? "—"}</dd>
          </dl>
        </div>

        <div className="rounded-lg border border-zinc-200 bg-white p-4">
          <div className="text-sm font-medium">Invoice</div>
          <div className="mt-2 text-sm text-zinc-600">
            {sale.invoice ? (
              <div>
                <div className="text-zinc-900">
                  Number:{" "}
                  <span className="font-medium">{sale.invoice.number}</span>
                </div>
                <div className="mt-1">
                  Issued: {new Date(sale.invoice.issuedAt).toLocaleString()}
                </div>
              </div>
            ) : (
              "No invoice."
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/sales/list"
              className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
            >
              Back
            </Link>
            <Link
              href="/sales/invoices"
              className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
            >
              Invoice List
            </Link>
            <a
              href={`/api/sales/${sale.id}/invoice/pdf`}
              target="_blank"
              rel="noreferrer"
              className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
            >
              Print PDF
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
