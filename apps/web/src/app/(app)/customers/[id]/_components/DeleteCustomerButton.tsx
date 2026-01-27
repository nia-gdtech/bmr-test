"use client";

import type { ReactNode } from "react";

export function DeleteCustomerButton({
  action,
  children,
}: {
  action: (formData: FormData) => void | Promise<void>;
  children?: ReactNode;
}) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm("Delete this customer permanently?")) {
          e.preventDefault();
        }
      }}
    >
      <button
        type="submit"
        className="inline-flex items-center gap-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-100"
      >
        <span>Delete</span>
        {children}
      </button>
    </form>
  );
}
