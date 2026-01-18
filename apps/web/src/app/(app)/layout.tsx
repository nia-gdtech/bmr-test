import { getRole } from "@/lib/auth";
import { roleLabels } from "@/lib/roles";
import { NavLink } from "@/components/NavLink";
import { logoutAction } from "@/app/(auth)/login/actions";

export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const role = await getRole();

  return (
    <div className="min-h-screen bg-zinc-50">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-4">
            <a href="/dashboard" className="text-sm font-semibold">
              BeMore
            </a>
            <nav className="hidden items-center gap-1 md:flex">
              <NavLink href="/dashboard">Dashboard</NavLink>
              <NavLink href="/customers">Customers</NavLink>
              <NavLink href="/employees">Employees</NavLink>
              <NavLink href="/sales">Sales</NavLink>
              <NavLink href="/reports">Reports</NavLink>
              <NavLink href="/settings">Settings</NavLink>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs text-zinc-600">
              Role: {role ? roleLabels[role] : "(none)"}
            </span>
            <form action={logoutAction}>
              <button
                type="submit"
                className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm hover:bg-zinc-50"
              >
                Sign out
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
