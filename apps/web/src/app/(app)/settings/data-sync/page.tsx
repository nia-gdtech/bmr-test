import { PageTitle } from "@/components/PageTitle";
import { getLocale, t } from "@/lib/i18n";
import { DataSyncImportPanel } from "./DataSyncImportPanel";

export default async function DataSyncPage() {
  const locale = await getLocale();

  return (
    <div>
      <PageTitle
        title={t(locale, "page.dataSync.title")}
        description={t(locale, "page.dataSync.desc")}
      />

      <div className="grid gap-4">
        <div className="text-sm text-slate-700">
          <div className="font-medium">Important</div>
          <ul className="mt-1 list-disc pl-5">
            <li>This is admin-only.</li>
            <li>
              If “wipe existing” is enabled, this will delete current
              operational data (customers, trials, memberships, scheduling, KPI
              snapshots) before importing.
            </li>
          </ul>
        </div>

        <DataSyncImportPanel />

        <div className="text-xs text-slate-600">Locale: {locale}</div>
      </div>
    </div>
  );
}
