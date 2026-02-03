"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  createBranchAction,
  deleteBranchAction,
  updateBranchAction,
} from "@/app/(app)/settings/branches/actions";

type BranchRow = {
  id: string;
  name: string;
  code: string | null;
  color: string;
  status: "active" | "inactive";
  createdAt: string;
};

type Labels = {
  add: string;
  empty: string;
  name: string;
  code: string;
  color: string;
  status: string;
  created: string;
  actions: string;
  save: string;
  edit: string;
  delete: string;
  cancel: string;
};

const DEFAULT_COLOR = "#E5E7EB";

type Toast = { kind: "success" | "error"; message: string };

function toastFromFlashParams(
  success: string | null,
  error: string | null,
): Toast | null {
  if (success) {
    const msg =
      success === "created"
        ? "Branch created."
        : success === "updated"
          ? "Branch updated."
          : success === "deleted"
            ? "Branch deleted."
            : "Saved.";
    return { kind: "success", message: msg };
  }
  if (error) return { kind: "error", message: `Failed: ${error}` };
  return null;
}

export function BranchesManagerClient(props: {
  branches: BranchRow[];
  canManage: boolean;
  labels: Labels;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const flashSuccess = searchParams.get("success");
  const flashError = searchParams.get("error");

  const [mode, setMode] = useState<"create" | "edit">("create");
  const [editing, setEditing] = useState<BranchRow | null>(null);
  const [toast, setToast] = useState<Toast | null>(() =>
    toastFromFlashParams(flashSuccess, flashError),
  );

  const openCreate = () => {
    setMode("create");
    setEditing(null);
    resetDraft();
    dialogRef.current?.showModal();
  };

  const openEdit = (b: BranchRow) => {
    setMode("edit");
    setEditing(b);
    setDraftColor(b.color ?? DEFAULT_COLOR);
    dialogRef.current?.showModal();
  };

  const close = () => {
    dialogRef.current?.close();
  };

  // Local state for color picker.
  const [draftColor, setDraftColor] = useState<string>(DEFAULT_COLOR);

  const resetDraft = () => {
    setDraftColor(DEFAULT_COLOR);
  };

  const formKey = `${mode}:${editing?.id ?? "new"}`;

  useEffect(() => {
    if (!flashSuccess && !flashError) return;

    // Clear flash params so toast doesn't reappear on refresh.
    router.replace("/settings/branches", { scroll: false });
  }, [router, flashSuccess, flashError]);

  return (
    <div className="soft-panel">
      {toast ? (
        <div
          className={`fixed right-4 top-4 z-[100] max-w-sm rounded-lg border px-4 py-3 text-sm shadow-lg ${
            toast.kind === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
          role="status"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="font-medium">{toast.message}</div>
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

      {props.canManage ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button type="button" className="btn-primary" onClick={openCreate}>
            {props.labels.add}
          </button>
        </div>
      ) : null}

      <div className="soft-table-wrap mt-4">
        <table className="w-full border-separate border-spacing-0">
          <thead className="soft-thead">
            <tr>
              <th className="soft-th">{props.labels.name}</th>
              <th className="soft-th">{props.labels.code}</th>
              <th className="soft-th">{props.labels.color}</th>
              <th className="soft-th">{props.labels.status}</th>
              <th className="soft-th">{props.labels.created}</th>
              <th className="soft-th text-center">{props.labels.actions}</th>
            </tr>
          </thead>
          <tbody>
            {props.branches.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-6 text-sm text-slate-600">
                  {props.labels.empty}
                </td>
              </tr>
            ) : (
              props.branches.map((b) => (
                <tr key={b.id}>
                  <td className="soft-td font-medium text-slate-900">{b.name}</td>
                  <td className="soft-td">{b.code ?? "-"}</td>
                  <td className="soft-td">
                    <span className="inline-flex items-center gap-2" title={b.color}>
                      <span
                        className="inline-block h-4 w-4 rounded"
                        style={{ backgroundColor: b.color }}
                      />
                    </span>
                  </td>
                  <td className="soft-td">{b.status}</td>
                  <td className="soft-td">{b.createdAt}</td>
                  <td className="soft-td text-center">
                    {props.canManage ? (
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          className="soft-button-compact"
                          onClick={() => openEdit(b)}
                        >
                          {props.labels.edit}
                        </button>
                        <form
                          action={deleteBranchAction.bind(null, b.id)}
                          onSubmit={(e) => {
                            if (!window.confirm(`Delete branch "${b.name}"?`)) {
                              e.preventDefault();
                            }
                          }}
                        >
                          <button type="submit" className="soft-button-compact">
                            {props.labels.delete}
                          </button>
                        </form>
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <dialog
        ref={dialogRef}
        className="fixed left-1/2 top-1/2 w-full max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-xl border border-slate-200 p-0 shadow-xl"
        onClick={(e) => {
          // Close when clicking backdrop.
          if (e.target === dialogRef.current) close();
        }}
      >
        <div className="max-h-[90vh] overflow-auto p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-base font-semibold text-slate-900">
                {mode === "create" ? props.labels.add : props.labels.edit}
              </div>
              <div className="mt-1 text-xs text-slate-600">
                {mode === "create"
                  ? "Create a new branch."
                  : "Update branch details."}
              </div>
            </div>
            <button
              type="button"
              className="soft-button-compact"
              onClick={close}
              aria-label="Close"
              title={props.labels.cancel}
            >
              ✕
            </button>
          </div>

          <form
            key={formKey}
            action={
              mode === "create"
                ? createBranchAction
                : updateBranchAction.bind(null, editing?.id ?? "")
            }
            className="mt-4 grid gap-4"
            onSubmit={() => {
              // Let server action run; dialog will close on navigation.
            }}
          >
            <label className="block">
              <div className="text-sm font-medium text-slate-800">{props.labels.name} *</div>
              <input
                name="name"
                required
                defaultValue={editing?.name ?? ""}
                className="soft-input mt-2 w-full"
                placeholder="Branch name"
              />
            </label>

            <div className="grid gap-3 md:grid-cols-2">
              <label className="block">
                <div className="text-sm font-medium text-slate-800">{props.labels.code}</div>
                <input
                  name="code"
                  className="soft-input mt-2 w-full"
                  placeholder="e.g. PIK"
                  defaultValue={editing?.code ?? ""}
                />
              </label>

              <label className="block">
                <div className="text-sm font-medium text-slate-800">{props.labels.status}</div>
                <select
                  name="status"
                  className="soft-select mt-2 w-full"
                  defaultValue={editing?.status ?? "active"}
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </label>
            </div>

            <label className="block">
              <div className="text-sm font-medium text-slate-800">{props.labels.color}</div>
              <div className="mt-2 flex items-center gap-2">
                <input
                  name="color"
                  type="color"
                  className="soft-input h-[42px] w-[56px] shrink-0 p-1"
                  value={draftColor}
                  onChange={(e) => setDraftColor(e.currentTarget.value)}
                />
                <input
                  type="text"
                  inputMode="text"
                  className="soft-input h-[42px] min-w-0 flex-1"
                  value={draftColor}
                  onChange={(e) =>
                    setDraftColor(e.currentTarget.value.toUpperCase())
                  }
                  placeholder="#RRGGBB"
                />
              </div>
              <div className="mt-1 text-xs text-slate-600">
                Example: <span className="font-mono">#1E293B</span>
              </div>
            </label>

            <div className="mt-2 flex items-center justify-end gap-2">
              <button type="button" className="soft-button" onClick={close}>
                {props.labels.cancel}
              </button>
              <button type="submit" className="btn-primary">
                {props.labels.save}
              </button>
            </div>
          </form>
        </div>
      </dialog>
    </div>
  );
}
