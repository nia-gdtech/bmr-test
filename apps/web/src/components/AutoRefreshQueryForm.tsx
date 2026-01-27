"use client";

import { useCallback, useEffect, useMemo, useRef, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";

type Props = {
  action: string;
  className?: string;
  debounceMs?: number;
  scroll?: boolean;
  children: React.ReactNode;
};

function buildParamsFromForm(form: HTMLFormElement): {
  fieldNames: Set<string>;
  values: Array<[string, string]>;
} {
  const fd = new FormData(form);
  const fieldNames = new Set<string>();
  const values: Array<[string, string]> = [];

  for (const [key, value] of fd.entries()) {
    fieldNames.add(key);
    if (typeof value !== "string") continue;
    const trimmed = value.trim();
    if (!trimmed) continue;
    values.push([key, trimmed]);
  }

  return { fieldNames, values };
}

export function AutoRefreshQueryForm({
  action,
  className,
  debounceMs = 0,
  scroll = false,
  children,
}: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement | null>(null);

  const baseParams = useMemo(
    () => new URLSearchParams(searchParams?.toString() ?? ""),
    [searchParams],
  );

  const navigate = useCallback(
    (form: HTMLFormElement) => {
      const { fieldNames, values } = buildParamsFromForm(form);

      const next = new URLSearchParams(baseParams);
      for (const key of fieldNames) next.delete(key);
      for (const [key, value] of values) next.append(key, value);

      const qs = next.toString();
      const href = qs ? `${action}?${qs}` : action;

      startTransition(() => {
        router.replace(href, { scroll });
      });
    },
    [action, baseParams, router, scroll, startTransition],
  );

  useEffect(() => {
    if (!debounceMs) return;
    return () => {};
  }, [debounceMs]);

  const debounceTimer = useRef<number | null>(null);

  const scheduleNavigate = (form: HTMLFormElement) => {
    if (!debounceMs) {
      navigate(form);
      return;
    }

    if (debounceTimer.current) {
      window.clearTimeout(debounceTimer.current);
    }

    debounceTimer.current = window.setTimeout(() => {
      debounceTimer.current = null;
      navigate(form);
    }, debounceMs);
  };

  return (
    <form
      ref={formRef}
      action={action}
      method="get"
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        navigate(form);
      }}
      onChange={(e) => {
        const form = e.currentTarget;
        if (!(e.target instanceof HTMLElement)) return;
        if (e.target.getAttribute("name") == null) return;
        scheduleNavigate(form);
      }}
    >
      <fieldset disabled={isPending} className="contents">
        {children}
      </fieldset>
    </form>
  );
}
