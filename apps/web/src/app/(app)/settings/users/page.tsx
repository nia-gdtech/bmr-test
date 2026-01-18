import { PageTitle } from "@/components/PageTitle";

export default function UserSettingsPage() {
  return (
    <div>
      <PageTitle
        title="User & Role"
        description="Access control administration."
      />
      <div className="rounded-lg border border-zinc-200 bg-white p-4 text-sm text-zinc-600">
        Placeholder: user management and role assignment.
      </div>
    </div>
  );
}
