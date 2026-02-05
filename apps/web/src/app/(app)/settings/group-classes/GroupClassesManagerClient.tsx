"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  createGroupClassAction,
  deleteGroupClassAction,
  updateGroupClassAction,
} from "@/app/(app)/settings/group-classes/actions";

type GroupClassRow = {
  id: string;
  name: string;
  status: "active" | "inactive";
  defaultCapacity: number;
  createdAt: string;
};

type Labels = {
  add: string;
  empty: string;
  name: string;
  defaultCapacity: string;
  status: string;
  created: string;
  actions: string;
  save: string;
  edit: string;
  delete: string;
  cancel: string;
};

type Toast = { kind: "success" | "error"; message: string };

function friendlyError(code: string): string {
  const raw = String(code ?? "").trim();
  if (!raw) return "Something went wrong. Please try again.";
  if (raw === "missing_name") return "Name is required.";
  if (raw === "invalid_name") return "Name is too long.";
  if (raw === "invalid_capacity") return "Default quota must be a number (1-999).";
  if (raw === "duplicate") return "Duplicate name. Please choose another.";
  if (raw === "missing_id") return "Missing record id.";
  if (raw === "db_not_ready")
    return "DB not ready for Group Classes yet. Run db sync and restart dev server.";
  if (raw === "unknown") return "Something went wrong. Please try again.";
  return `Failed: ${raw}`;
}

function toastFromFlashParams(
  success: string | null,
  error: string | null,
): Toast | null {
  if (success) {
    const msg =
      success === "created"
        ? "Group class created."
        : success === "updated"
          ? "Group class updated."
          : success === "deleted"
            ? "Group class deleted."
            : "Saved.";
    return { kind: "success", message: msg };
  }
  if (error) return { kind: "error", message: friendlyError(error) };
  return null;
}

export function GroupClassesManagerClient(props: {
  rows: GroupClassRow[];
  canManage: boolean;
  labels: Labels;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const flashSuccess = searchParams.get("success");
  const flashError = searchParams.get("error");

  const [mode, setMode] = useState<"create" | "edit">("create");
  const [editing, setEditing] = useState<GroupClassRow | null>(null);
  const [toast, setToast] = useState<Toast | null>(() =>
    toastFromFlashParams(flashSuccess, flashError),
  );

  useEffect(() => {
    if (!toast) return;
    if (toast.kind !== "success") return;
    const id = window.setTimeout(() => setToast(null), 2500);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    if (!flashSuccess && !flashError) return;
    router.replace("/settings/group-classes", { scroll: false });
  }, [router, flashSuccess, flashError]);

  const openCreate = () => {
    setMode("create");
    setEditing(null);
    dialogRef.current?.showModal();
  };

  const openEdit = (row: GroupClassRow) => {
    setMode("edit");
    setEditing(row);
    dialogRef.current?.showModal();
  };

  const close = () => dialogRef.current?.close();

  const formKey = `${mode}:${editing?.id ?? "new"}`;

  return (
    <div className="soft-panel">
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

      {props.canManage ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button type="button" className="btn-add" onClick={openCreate}>
            + {props.labels.add}
          </button>
        </div>
      ) : null}

      <div className="soft-table-wrap mt-4">
        <table className="w-full border-separate border-spacing-0">
          <thead className="soft-thead">
            <tr>
              <th className="soft-th">{props.labels.name}</th>
              <th className="soft-th">{props.labels.defaultCapacity}</th>
              <th className="soft-th">{props.labels.status}</th>
              <th className="soft-th">{props.labels.created}</th>
              <th className="soft-th text-center">{props.labels.actions}</th>
            </tr>
          </thead>
          <tbody>
            {props.rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-6 text-sm text-[#6b4f4f]">
                  {props.labels.empty}
                </td>
              </tr>
            ) : (
              props.rows.map((row) => (
                <tr key={row.id}>
                  <td className="soft-td font-medium text-[#390002]">
                    {row.name}
                  </td>
                  <td className="soft-td">{row.defaultCapacity}</td>
                  <td className="soft-td">{row.status}</td>
                  <td className="soft-td">{row.createdAt}</td>
                  <td className="soft-td text-center">
                    {props.canManage ? (
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          className="soft-button-compact"
                          onClick={() => openEdit(row)}
                        >
                          {props.labels.edit}
                        </button>
                        <form
                          action={deleteGroupClassAction.bind(null, row.id)}
                          onSubmit={(e) => {
                            if (!window.confirm(`Delete group class "${row.name}"?`)) {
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
        className="fixed left-1/2 top-1/2 w-full max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-xl border border-[#dfd6d6] p-0 shadow-xl"
        onClick={(e) => {
          if (e.target === dialogRef.current) close();
        }}
      >
        <div className="max-h-[90vh] overflow-auto p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-base font-semibold text-[#390002]">
                {mode === "create" ? props.labels.add : props.labels.edit}
              </div>
              <div className="mt-1 text-xs text-[#6b4f4f]">
                {mode === "create" ? "Create a new group class." : "Update group class."}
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
                ? createGroupClassAction
                : updateGroupClassAction.bind(null, editing?.id ?? "")
            }
            className="mt-4 grid gap-4"
          >
            <label className="block">
              <div className="text-sm font-medium text-[#3a2828]">
                {props.labels.name} *
              </div>
              <input
                name="name"
                required
                defaultValue={editing?.name ?? ""}
                className="soft-input mt-2 w-full"
                placeholder="e.g. Posture Correction"
              />
            </label>

            <label className="block">
              <div className="text-sm font-medium text-[#3a2828]">
                {props.labels.defaultCapacity}
              </div>
              <input
                name="defaultCapacity"
                type="number"
                min={1}
                max={999}
                defaultValue={editing?.defaultCapacity ?? 10}
                className="soft-input mt-2 w-full"
                placeholder="10"
              />
            </label>

            <label className="block">
              <div className="text-sm font-medium text-[#3a2828]">
                {props.labels.status}
              </div>
              <select
                name="status"
                className="soft-select mt-2 w-full"
                defaultValue={editing?.status ?? "active"}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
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
