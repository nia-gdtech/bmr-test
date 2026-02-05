import { PageTitle } from "@/components/PageTitle";
import { getLocale, t } from "@/lib/i18n";

export default async function SettingsPage() {
  const locale = await getLocale();

  return (
    <div>
      <PageTitle
        title={t(locale, "page.settings.title")}
        description={t(locale, "page.settings.desc")}
      />

      <div className="soft-panel">
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-4">
          <a href="/settings/branches" className="soft-button justify-start">
            {t(locale, "settings.branches")}
          </a>
          <a href="/settings/packages" className="soft-button justify-start">
            {t(locale, "settings.packages")}
          </a>
          <a href="/settings/group-classes" className="soft-button justify-start">
            {t(locale, "settings.groupClasses")}
          </a>
          <a href="/settings/promos" className="soft-button justify-start">
            Promo / Discount
          </a>
          <a href="/settings/users" className="soft-button justify-start">
            {t(locale, "settings.users")}
          </a>
          <a href="/settings/data-sync" className="soft-button justify-start">
            Data Sync
          </a>
        </div>
        <div className="mt-4 text-sm text-[#6b4f4f]">
          Manage your gym settings and configurations.
        </div>
      </div>
    </div>
  );
}
