import { getBranchId, getRole } from "@/lib/auth";
import { roleLabels } from "@/lib/roles";
import { NavLink } from "@/components/NavLink";
import { logoutAction } from "@/app/(auth)/login/actions";
import { isAllowed } from "@/lib/routeAccess";
import { getLocale, t } from "@/lib/i18n";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";

export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const role = await getRole();
  const branchId = await getBranchId();
  const locale = await getLocale();

  const navItems: Array<{ href: string; label: string }> = [
    { href: "/customers", label: t(locale, "nav.members") },
    { href: "/trial-reservations", label: t(locale, "nav.trials") },
    { href: "/member-reservations", label: t(locale, "nav.memberReservations") },
    { href: "/memberships", label: t(locale, "nav.memberships") },
    { href: "/employees", label: t(locale, "nav.staff") },
    { href: "/sales", label: t(locale, "nav.sales") },
    { href: "/scheduling", label: t(locale, "nav.scheduling") },
    { href: "/kpi", label: t(locale, "nav.kpi") },
    { href: "/reports", label: t(locale, "nav.reports") },
    { href: "/settings", label: t(locale, "nav.settings") },
  ];

  const visibleNavItems = role
    ? navItems.filter((item) => isAllowed(item.href, role))
    : navItems;

  const primaryHrefs = new Set([
    "/customers",
    "/employees",
    "/sales",
    "/scheduling",
    "/kpi",
  ]);

  const primaryNavItems = visibleNavItems.filter((item) =>
    primaryHrefs.has(item.href),
  );
  const secondaryNavItems = visibleNavItems.filter(
    (item) => !primaryHrefs.has(item.href),
  );

  return (
    <div className="min-h-screen bg-zinc-50">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-4">
            <a href="/kpi" className="text-sm font-semibold">
              BeMore
            </a>
            <nav className="hidden items-center gap-1 md:flex">
              {primaryNavItems.map((item) => (
                <NavLink key={item.href} href={item.href}>
                  {item.label}
                </NavLink>
              ))}
              {secondaryNavItems.length > 0 ? (
                <div className="relative">
                  <details className="group">
                    <summary className="list-none flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900 group-open:bg-zinc-100 group-open:text-zinc-900 [&::-webkit-details-marker]:hidden">
                      {t(locale, "nav.more")}
                      <span className="text-[10px] text-zinc-500">▾</span>
                    </summary>
                    <div className="absolute left-0 top-full z-20 mt-2 min-w-[200px] rounded-lg border border-zinc-200 bg-white p-2 shadow-lg">
                      <div className="flex flex-col gap-1">
                        {secondaryNavItems.map((item) => (
                          <NavLink
                            key={item.href}
                            href={item.href}
                            className="block w-full text-left"
                          >
                            {item.label}
                          </NavLink>
                        ))}
                      </div>
                    </div>
                  </details>
                </div>
              ) : null}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <LanguageSwitcher locale={locale} label={t(locale, "ui.language")} />
            <span className="text-xs text-zinc-600">
              {t(locale, "ui.role")}: {role ? roleLabels[role] : "(none)"}
            </span>
            {role === "cs" || role === "trainer" ? (
              <span className="text-xs text-zinc-600">
                Branch: {branchId ? branchId.slice(0, 8) : "(not set)"}
              </span>
            ) : null}
            <form action={logoutAction}>
              <button
                type="submit"
                className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm hover:bg-zinc-50"
              >
                {t(locale, "ui.signOut")}
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>

      <footer className="mx-auto max-w-6xl px-6 pb-10 text-xs text-zinc-600">
        Internal app scaffold. Data and auth to be implemented.
      </footer>
    </div>
  );
}
