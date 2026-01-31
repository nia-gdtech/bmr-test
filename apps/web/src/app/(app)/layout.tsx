import { getBranchId, getRole } from "@/lib/auth";
import { roleLabels } from "@/lib/roles";
import { NavLink } from "@/components/NavLink";
import { logoutAction } from "@/app/(auth)/login/actions";
import { isAllowed } from "@/lib/routeAccess";
import { getLocale, t } from "@/lib/i18n";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import Image from "next/image";
import Link from "next/link";

export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const role = await getRole();
  const branchId = await getBranchId();
  const locale = await getLocale();

  const navItems: Array<{ href: string; label: string }> = [
    { href: "/customers", label: t(locale, "nav.customers") },
    { href: "/scheduling", label: t(locale, "nav.scheduling") },
    { href: "/sales", label: t(locale, "nav.sales") },
    { href: "/kpi", label: t(locale, "nav.kpi") },
    { href: "/reports", label: t(locale, "nav.reports") },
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
          <div className="flex items-center gap-4">
            <Link
              href="/customers"
              className="flex items-center gap-2 text-sm font-semibold tracking-wide text-white"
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
              Be more
            </Link>
            <nav className="hidden items-center gap-1 md:flex">
              {primaryNavItems.map((item) => (
                <NavLink key={item.href} href={item.href}>
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <LanguageSwitcher
              locale={locale}
              label={t(locale, "ui.language")}
            />
            <span className="text-xs text-slate-200">
              {t(locale, "ui.role")}: {role ? roleLabels[role] : "(none)"}
            </span>
            {role === "cs" || role === "trainer" ? (
              <span className="text-xs text-slate-200">
                Branch: {branchId ? branchId.slice(0, 8) : "(not set)"}
              </span>
            ) : null}
            <form action={logoutAction}>
              <button
                type="submit"
                className="rounded-md border border-white/20 bg-white/10 px-3 py-2 text-sm text-white hover:bg-white/15"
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
