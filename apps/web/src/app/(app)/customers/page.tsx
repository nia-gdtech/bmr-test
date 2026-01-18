import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import Link from "next/link";
import { getLocale, t } from "@/lib/i18n";

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";

  const customers = await prisma.customer.findMany({
    where: q
      ? {
          fullName: {
            contains: q,
            mode: "insensitive",
          },
        }
      : undefined,
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      fullName: true,
      phone: true,
      email: true,
      createdAt: true,
    },
  });

  return (
    <div>
      <PageTitle
        title={t(locale, "page.members.title")}
        description={t(locale, "page.members.desc")}
      />

      <div className="rounded-lg border border-zinc-200 bg-white p-4">
        <div className="flex flex-wrap gap-3">
          <Link
            href="/customers/new"
            className="rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white"
          >
            {t(locale, "members.new")}
          </Link>
          <Link
            href="/customers/assessments"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
          >
            {t(locale, "members.assessments")}
          </Link>
        </div>

        <form className="mt-4 flex gap-2" action="/customers" method="get">
          <input
            name="q"
            defaultValue={q}
            placeholder={t(locale, "members.searchPlaceholder")}
            className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm"
          >
            {t(locale, "common.search")}
          </button>
        </form>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr className="text-left text-xs text-zinc-600">
                <th className="border-b border-zinc-200 pb-2">Name</th>
                <th className="border-b border-zinc-200 pb-2">Phone</th>
                <th className="border-b border-zinc-200 pb-2">Email</th>
                <th className="border-b border-zinc-200 pb-2">Created</th>
              </tr>
            </thead>
            <tbody>
              {customers.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-sm text-zinc-600">
                    {t(locale, "members.empty")}
                  </td>
                </tr>
              ) : (
                customers.map((c) => (
                  <tr key={c.id} className="text-sm">
                    <td className="border-b border-zinc-100 py-3">
                      <Link
                        href={`/customers/${c.id}`}
                        className="font-medium text-zinc-900 hover:underline"
                      >
                        {c.fullName}
                      </Link>
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {c.phone ?? "—"}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {c.email ?? "—"}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {new Date(c.createdAt).toLocaleDateString()}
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
