"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

type Toast = { kind: "success" | "error"; message: string };

export function ConfirmingYearTargetForm({
  action,
  cancelHref,
  confirmMessage,
  successMessage,
  children,
}: {
  action: (formData: FormData) => Promise<void>;
  cancelHref: string;
  confirmMessage: string;
  successMessage: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [toast, setToast] = useState<Toast | null>(null);

  useEffect(() => {
    if (!toast) return;
    if (toast.kind !== "success") return;

    const id = window.setTimeout(() => setToast(null), 2500);
    return () => window.clearTimeout(id);
  }, [toast]);

  return (
    <>
      {toast ? (
        <div
          className={`fixed bottom-4 right-4 z-[100] max-w-sm rounded-lg border px-4 py-3 text-sm shadow-lg ${
            toast.kind === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
          role="status"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="font-medium leading-snug">{toast.message}</div>
            <button
              type="button"
              className="text-xs opacity-70 hover:opacity-100"
              onClick={() => setToast(null)}
              aria-label="Dismiss"
            >
              ✕
            </button>
          </div>
        </div>
      ) : null}

      <form
        action={(formData) => {
          if (!window.confirm(confirmMessage)) return;
          setToast(null);
          startTransition(async () => {
            try {
              await action(formData);
              setToast({ kind: "success", message: successMessage });
              window.setTimeout(() => {
                router.replace(cancelHref);
                router.refresh();
              }, 900);
            } catch (err) {
              const message = err instanceof Error ? err.message : String(err);
              setToast({ kind: "error", message: message || "Failed to save" });
            }
          });
        }}
      >
        <fieldset
          disabled={isPending}
          className={isPending ? "opacity-70" : ""}
        >
          {children}
        </fieldset>
      </form>
    </>
  );
}
