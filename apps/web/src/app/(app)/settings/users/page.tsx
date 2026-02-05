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
      <div className="soft-panel text-sm text-[#6b4f4f]">
        Placeholder: user management and role assignment.
      </div>
    </div>
  );
}
