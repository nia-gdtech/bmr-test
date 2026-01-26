import { roleLabels, roles } from "@/lib/roles";
import { prisma } from "@/lib/db";
import { loginAction } from "./actions";
import { LoginForm } from "./LoginForm";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const nextPath = typeof sp.next === "string" ? sp.next : "/kpi";

  const branches = await prisma.branch.findMany({
    where: { status: "active" },
    orderBy: { name: "asc" },
    select: { id: true, name: true, code: true },
    take: 200,
  });

  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6">
      <h1 className="text-2xl font-semibold">BeMore Management</h1>
      <p className="mt-2 text-slate-600">
        Temporary login (role selection). This will be replaced by real auth.
      </p>

      <LoginForm
        nextPath={nextPath}
        branches={branches}
        roles={[...roles]}
        roleLabels={roleLabels as unknown as Record<string, string>}
        action={loginAction}
      />

      <div className="mt-8 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        Note: This is a scaffold for RBAC. CS actions are branch-scoped.
      </div>
    </div>
  );
}
