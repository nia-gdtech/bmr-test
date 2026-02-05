import { getBranchId, getRole } from "@/lib/auth";
import { roleLabels } from "@/lib/roles";
import { logoutAction } from "@/app/(auth)/login/actions";
import { isAllowed } from "@/lib/routeAccess";
import { getLocale, t } from "@/lib/i18n";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { ResponsiveNav } from "@/components/ResponsiveNav";
import { FontSizeSwitcher } from "@/components/FontSizeSwitcher";
import { RefreshButton } from "@/components/RefreshButton";
import { ThemeProvider } from "@/components/ThemeProvider";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { prisma } from "@/lib/db";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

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

  const businessAssessmentLabel = t(locale, "nav.businessAssessment");
  const businessAssessmentLabelNode: ReactNode = (() => {
    const parts = businessAssessmentLabel.split(" ").filter(Boolean);
    if (parts.length < 2) return businessAssessmentLabel;
    const first = parts[0] ?? businessAssessmentLabel;
    const rest = parts.slice(1).join(" ");
    return (
      <span className="leading-[1.1] text-[0.8rem]">
        <span className="block">{first}</span>
        <span className="block">{rest}</span>
      </span>
    );
  })();

  const kpiHref =
    role === "marketing" || role === "management" || role === "cs"
      ? "/kpi"
      : role === "trainer"
        ? "/kpi/conduct/me"
        : "/kpi/conduct";

  const navItems: Array<{ href: string; label: ReactNode; className?: string }> = [
    { href: "/scheduling", label: t(locale, "nav.scheduling") },
    { href: "/customers", label: t(locale, "nav.customers") },
    { href: "/sales", label: t(locale, "nav.sales") },
    { href: kpiHref, label: t(locale, "nav.kpi") },
    { href: "/reports", label: t(locale, "nav.reports") },
    {
      href: "/business-assessment",
      label: businessAssessmentLabelNode,
      className: "w-[6.5rem] text-center whitespace-normal",
    },
    { href: "/employees", label: t(locale, "nav.staff") },
    { href: "/settings", label: t(locale, "nav.settings") },
  ];

  const visibleNavItems = role
    ? navItems.filter((item) => isAllowed(item.href, role))
    : navItems;

  const primaryNavItems = visibleNavItems;

  return (
    <ThemeProvider>
      <div className="min-h-screen" style={{ background: "var(--background)" }}>
        <header className="bg-navbar" style={{ borderBottom: "1px solid var(--color-navbar-border)" }}>
          <div className="mx-auto flex max-w-screen-2xl items-center justify-between gap-3 px-4 py-2 sm:px-6 sm:py-2.5">
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-4">
              <Link
                href="/scheduling"
                className="flex shrink-0 items-center gap-2 text-xs font-semibold tracking-wide text-white sm:text-sm"
              >
                <Image
                  src="/bemore_logo.jpg"
                  alt="BeMore"
                  width={32}
                  height={32}
                  priority
                  unoptimized
                  className="h-8 w-8 rounded-full object-cover ring-2 ring-white/20"
                />
                <span className="hidden whitespace-nowrap leading-none sm:inline">Be more</span>
              </Link>
              <div className="hidden h-5 w-px bg-white/20 sm:block" />
              <ResponsiveNav items={primaryNavItems} />
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <RefreshButton />
              <FontSizeSwitcher />
              <LanguageSwitcher locale={locale} />
              <ThemeSwitcher />
              <span className="hidden whitespace-nowrap text-xs text-white/70 xl:inline">
                {t(locale, "ui.role")}: {role ? roleLabels[role] : "(none)"}
              </span>
              {role === "cs" || role === "trainer" ? (
                <span className="hidden whitespace-nowrap text-xs text-white/70 xl:inline">
                  Branch: {branchCode || "(not set)"}
                </span>
              ) : null}
              <form action={logoutAction}>
                <button
                  type="submit"
                  className="whitespace-nowrap rounded border border-white/20 bg-white/5 px-2.5 py-1.5 text-xs text-white/90 transition-all hover:bg-white/15 hover:text-white sm:px-3 sm:text-sm"
                >
                  {t(locale, "ui.signOut")}
                </button>
              </form>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-screen-2xl px-6 py-8">{children}</main>

        <footer className="mx-auto max-w-screen-2xl px-6 pb-10 text-xs" style={{ color: "var(--foreground-muted)" }} />
      </div>
    </ThemeProvider>
  );
}
