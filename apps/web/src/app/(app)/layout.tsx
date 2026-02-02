import { getBranchId, getRole } from "@/lib/auth";
import { roleLabels } from "@/lib/roles";
import { logoutAction } from "@/app/(auth)/login/actions";
import { isAllowed } from "@/lib/routeAccess";
import { getLocale, t } from "@/lib/i18n";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { ResponsiveNav } from "@/components/ResponsiveNav";
import { prisma } from "@/lib/db";
import Image from "next/image";
import Link from "next/link";

export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const role = await getRole();
  const branchId = await getBranchId();
  const locale = await getLocale();

  // Fetch branch code if branchId is set
  let branchCode: string | null = null;
  if (branchId) {
    const branch = await prisma.branch.findUnique({
      where: { id: branchId },
      select: { code: true, name: true },
    });
    branchCode = branch?.code || branch?.name || branchId.slice(0, 8);
  }

  const navItems: Array<{ href: string; label: string }> = [
    { href: "/customers", label: t(locale, "nav.customers") },
    { href: "/scheduling", label: t(locale, "nav.scheduling") },
    { href: "/sales", label: t(locale, "nav.sales") },
    { href: "/kpi", label: t(locale, "nav.kpi") },
    { href: "/reports", label: t(locale, "nav.reports") },
    { href: "/business-assessment", label: t(locale, "nav.businessAssessment") },
    { href: "/employees", label: t(locale, "nav.staff") },
    { href: "/settings", label: t(locale, "nav.settings") },
  ];

  const visibleNavItems = role
    ? navItems.filter((item) => isAllowed(item.href, role))
    : navItems;

  const primaryNavItems = visibleNavItems;

  return (
    <div className="min-h-screen bg-transparent">
      <header className="border-b border-white/10 bg-gradient-to-r from-blue-950 via-slate-950 to-blue-950">
        <div className="mx-auto flex max-w-screen-2xl items-center justify-between px-6 py-4">
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <Link
              href="/customers"
              className="flex min-w-0 items-center gap-2 text-xs font-semibold tracking-wide text-white sm:text-sm"
            >
              <Image
                src="/bemore_logo.jpg"
                alt="BeMore"
                width={32}
                height={32}
                priority
                unoptimized
                className="h-8 w-8 rounded-full object-cover"
              />
              <span className="whitespace-nowrap leading-none">Be more</span>
            </Link>
            <ResponsiveNav items={primaryNavItems} />
          </div>

          <div className="flex items-center gap-3">
            <LanguageSwitcher locale={locale} />
            <span className="hidden text-xs text-slate-200 lg:inline">
              {t(locale, "ui.role")}: {role ? roleLabels[role] : "(none)"}
            </span>
            {role === "cs" || role === "trainer" ? (
              <span className="hidden text-xs text-slate-200 lg:inline">
                Branch: {branchCode || "(not set)"}
              </span>
            ) : null}
            <form action={logoutAction}>
              <button
                type="submit"
                className="rounded-md border border-white/20 bg-white/10 px-3 py-2 text-xs text-white hover:bg-white/15 sm:text-sm"
              >
                {t(locale, "ui.signOut")}
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-screen-2xl px-6 py-8">{children}</main>

      <footer className="mx-auto max-w-screen-2xl px-6 pb-10 text-xs text-slate-600" />
    </div>
  );
}
