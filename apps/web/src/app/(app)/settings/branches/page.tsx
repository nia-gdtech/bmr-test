import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import { createBranchAction } from "@/app/(app)/settings/branches/actions";

export default async function BranchSettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;

  const branches = await prisma.branch.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { id: true, name: true, status: true, createdAt: true },
  });

  return (
    <div>
      <PageTitle title="Branch" description="Branch master data." />

      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          Failed to save: {error}
        </div>
      ) : null}

      <div className="rounded-lg border border-zinc-200 bg-white p-4">
        <form action={createBranchAction} className="flex flex-wrap gap-2">
          <input
            name="name"
            placeholder="Branch name"
            className="w-full max-w-md rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
          >
            Add Branch
          </button>
        </form>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr className="text-left text-xs text-zinc-600">
                <th className="border-b border-zinc-200 pb-2">Name</th>
                <th className="border-b border-zinc-200 pb-2">Status</th>
                <th className="border-b border-zinc-200 pb-2">Created</th>
              </tr>
            </thead>
            <tbody>
              {branches.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-6 text-sm text-zinc-600">
                    No branches yet.
                  </td>
                </tr>
              ) : (
                branches.map((b) => (
                  <tr key={b.id} className="text-sm">
                    <td className="border-b border-zinc-100 py-3 font-medium text-zinc-900">
                      {b.name}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {b.status}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {new Date(b.createdAt).toLocaleDateString()}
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
