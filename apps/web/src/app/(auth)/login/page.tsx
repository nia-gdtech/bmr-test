import { roleLabels, roles } from "@/lib/roles";
import { loginAction } from "./actions";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const nextPath = typeof sp.next === "string" ? sp.next : "/dashboard";

  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6">
      <h1 className="text-2xl font-semibold">BeMore Management</h1>
      <p className="mt-2 text-zinc-600">
        Temporary login (role selection). This will be replaced by real auth.
      </p>

      <form action={loginAction} className="mt-8 space-y-4">
        <input type="hidden" name="next" value={nextPath} />

        <label className="block">
          <span className="text-sm font-medium">Role</span>
          <select
            name="role"
            className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            defaultValue="admin"
          >
            {roles.map((r) => (
              <option key={r} value={r}>
                {roleLabels[r]}
              </option>
            ))}
          </select>
        </label>

        <button
          type="submit"
          className="inline-flex w-full items-center justify-center rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
        >
          Sign in
        </button>
      </form>

      <div className="mt-8 rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        Note: This is a scaffold for RBAC and navigation only.
      </div>
    </div>
  );
}
