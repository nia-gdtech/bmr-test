import { PageTitle } from "@/components/PageTitle";
import { getLocale, t } from "@/lib/i18n";

export default async function UserSettingsPage() {
  const locale = await getLocale();

  return (
    <div>
      <PageTitle
        title={t(locale, "page.users.title")}
        description={t(locale, "page.users.desc")}
      />
      <div className="rounded-lg border border-zinc-200 bg-white p-4 text-sm text-zinc-600">
        Placeholder: user management and role assignment.
      </div>
    </div>
  );
}
