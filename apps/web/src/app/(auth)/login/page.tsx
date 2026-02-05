import { roleLabels, roles } from "@/lib/roles";
import { prisma } from "@/lib/db";
import { loginAction } from "./actions";
import { LoginForm } from "./LoginForm";
import Image from "next/image";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const nextPath = typeof sp.next === "string" ? sp.next : "/scheduling";

  const branches = await prisma.branch.findMany({
    where: { status: "active" },
    orderBy: { name: "asc" },
    select: { id: true, name: true, code: true },
    take: 200,
  });

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-slate-50 to-slate-100 px-6">
      <div className="w-full max-w-md">
        {/* Logo and Brand */}
        <div className="mb-8 flex flex-col items-center">
          <Image
            src="/bemore_logo.jpg"
            alt="BeMore"
            width={80}
            height={80}
            priority
            unoptimized
            className="h-20 w-20 rounded-full object-cover shadow-lg"
          />
          <h1 className="mt-4 text-2xl font-bold text-slate-900">Be more</h1>
          <p className="mt-1 text-sm text-slate-500">Management System</p>
        </div>

        {/* Login Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-200/50">
          <h2 className="text-lg font-semibold text-slate-800">Sign In</h2>
          <p className="mt-1 text-sm text-slate-500">
            Select your role to continue
          </p>

          <div className="mt-6">
            <LoginForm
              nextPath={nextPath}
              branches={branches}
              roles={[...roles]}
              roleLabels={roleLabels as unknown as Record<string, string>}
              action={loginAction}
            />
          </div>
        </div>

        {/* Note */}
        <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-center text-sm text-amber-800">
          <span className="font-medium">Development Mode:</span> Role-based
          access scaffold. CS actions are branch-scoped.
        </div>

        {/* Footer */}
        <p className="mt-8 text-center text-xs text-slate-400">
          &copy; {new Date().getFullYear()} Be more. All rights reserved.
        </p>
      </div>
    </div>
  );
}
