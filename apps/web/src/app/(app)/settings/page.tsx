import { PageTitle } from "@/components/PageTitle";

export default function SettingsPage() {
  return (
    <div>
      <PageTitle
        title="Settings"
        description="Admin-only master data: branch, package & price, user & role."
      />

      <div className="rounded-lg border border-zinc-200 bg-white p-4">
        <div className="flex flex-wrap gap-3">
          <a
            href="/settings/branches"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
          >
            Branch
          </a>
          <a
            href="/settings/packages"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
          >
            Package & Price
          </a>
          <a
            href="/settings/users"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
          >
            User & Role
          </a>
        </div>
        <div className="mt-4 text-sm text-zinc-600">Placeholder forms.</div>
      </div>
    </div>
  );
}
