"use client";

import { useMemo, useState } from "react";

type BranchOption = { id: string; name: string; code: string | null };

export function LoginForm({
  nextPath,
  branches,
  roles,
  roleLabels,
  action,
}: {
  nextPath: string;
  branches: BranchOption[];
  roles: string[];
  roleLabels: Record<string, string>;
  action: (formData: FormData) => void;
}) {
  const [role, setRole] = useState<string>("admin");

  const showBranch = role === "cs";
  const defaultBranchId = useMemo(() => branches[0]?.id ?? "", [branches]);

  return (
    <form action={action} className="mt-8 space-y-4">
      <input type="hidden" name="next" value={nextPath} />

      <label className="block">
        <span className="text-sm font-medium">Role</span>
        <select
          name="role"
          className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
          value={role}
          onChange={(e) => setRole(e.target.value)}
        >
          {roles.map((r) => (
            <option key={r} value={r}>
              {roleLabels[r] ?? r}
            </option>
          ))}
        </select>
      </label>

      {showBranch ? (
        <label className="block">
          <span className="text-sm font-medium">Branch (CS only)</span>
          <select
            name="branchId"
            className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            defaultValue={defaultBranchId}
            required
          >
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
                {b.code ? ` (${b.code})` : ""}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <input type="hidden" name="branchId" value="" />
      )}

      <button
        type="submit"
        className="inline-flex w-full items-center justify-center rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
      >
        Sign in
      </button>
    </form>
  );
}
