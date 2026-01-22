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

      <div className="rounded-lg border border-zinc-200 bg-white p-4">
        <div className="flex flex-wrap gap-3">
          <a
            href="/settings/branches"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
          >
            {t(locale, "settings.branches")}
          </a>
          <a
            href="/settings/packages"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
          >
            {t(locale, "settings.packages")}
          </a>
          <a
            href="/settings/promos"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
          >
            Promo / Discount
          </a>
          <a
            href="/settings/users"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
          >
            {t(locale, "settings.users")}
          </a>
        </div>
        <div className="mt-4 text-sm text-zinc-600">Placeholder forms.</div>
      </div>
    </div>
  );
}
