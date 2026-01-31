"use client";

import { useTransition } from "react";

import { setLanguage } from "@/app/(app)/actions";
import type { Locale } from "@/lib/i18n";

const options: Array<{ value: Locale; label: string }> = [
  { value: "id", label: "ID" },
  { value: "en", label: "EN" },
  { value: "jp", label: "JP" },
];

export function LanguageSwitcher({
  locale,
  label,
}: {
  locale: Locale;
  label?: string;
}) {
  const [isPending, startTransition] = useTransition();

  return (
    <label className="flex items-center gap-2 text-sm text-slate-200">
      {label ? <span className="hidden sm:inline">{label}</span> : null}
      <select
        className="rounded-md border border-white/20 bg-slate-900/40 px-2 py-1 text-white ring-1 ring-white/10 outline-none focus:ring-2 focus:ring-white/30 disabled:opacity-60"
        value={locale}
        disabled={isPending}
        onChange={(e) => {
          const next = e.target.value as Locale;
          startTransition(async () => {
            await setLanguage(next);
          });
        }}
      >
        {options.map((opt) => (
          <option
            key={opt.value}
            value={opt.value}
            className="bg-white text-slate-900"
          >
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  );
}
