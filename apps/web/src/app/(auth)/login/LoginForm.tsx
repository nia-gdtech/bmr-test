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

  const showBranch = role === "cs" || role === "trainer";
  const defaultBranchId = useMemo(() => branches[0]?.id ?? "", [branches]);

  return (
    <form action={action} className="mt-8 space-y-4">
      <input type="hidden" name="next" value={nextPath} />

      <label className="block">
        <span className="text-sm font-medium">Role</span>
        <select
          name="role"
          className="soft-select mt-2 w-full"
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
          <span className="text-sm font-medium">Branch</span>
          <select
            name="branchId"
            className="soft-select mt-2 w-full"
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

      <button type="submit" className="btn-primary w-full">
        Sign in
      </button>
    </form>
  );
}
