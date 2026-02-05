import type { Role } from "@/lib/roles";

export const publicPaths = ["/login", "/forbidden"] as const;

export function isPublicPath(pathname: string): boolean {
  return publicPaths.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

// Prefix-based access control. Keep this small and explicit.
const accessRules: Array<{ prefix: string; roles: Role[] }> = [
  {
    prefix: "/dashboard",
    roles: ["admin", "cs", "trainer", "marketing", "management"],
  },
  {
    prefix: "/members",
    roles: ["admin", "cs", "trainer", "marketing", "management"],
  },

  {
    prefix: "/trial-reservations",
    roles: ["admin", "cs", "trainer", "marketing", "management"],
  },
  {
    prefix: "/member-reservations",
    roles: ["admin", "cs", "trainer", "marketing", "management"],
  },
  {
    prefix: "/memberships",
    roles: ["admin", "cs", "trainer", "marketing", "management"],
  },

  // Customers
  { prefix: "/customers/new", roles: ["admin", "cs"] },
  {
    prefix: "/customers",
    roles: ["admin", "cs", "trainer", "marketing", "management"],
  },

  // Employees
  { prefix: "/employees/new", roles: ["admin"] },
  { prefix: "/employees", roles: ["admin", "management", "cs", "trainer"] },

  // Sales: creation is restricted, but tracking is visible to more roles.
  { prefix: "/sales", roles: ["admin", "cs", "marketing", "management"] },

  { prefix: "/reports", roles: ["admin", "marketing", "management"] },

  // Business Assessment - read-only for management
  { prefix: "/business-assessment", roles: ["admin", "management"] },

  // Management focus pages
  {
    prefix: "/kpi/conduct",
    roles: ["admin", "cs", "trainer", "marketing", "management"],
  },
  {
    prefix: "/kpi",
    roles: ["marketing", "management", "cs"],
  },
  {
    prefix: "/scheduling",
    roles: ["admin", "cs", "trainer", "marketing", "management"],
  },

  // Settings (admin-only) with a management exception for branch list.
  // Keep this rule before the generic /settings rule.
  { prefix: "/settings/branches", roles: ["admin", "management"] },

  { prefix: "/settings", roles: ["admin"] },
];

export function isAllowed(pathname: string, role: Role): boolean {
  // Sales creation should be limited to Admin/CS.
  if (pathname === "/sales/new" || pathname.startsWith("/sales/new/")) {
    return role === "admin" || role === "cs";
  }

  // Special-case dynamic routes that can't be expressed via prefix-only rules.
  // Example: /customers/:id/edit should be restricted to Admin/CS.
  if (pathname.startsWith("/customers/") && pathname.endsWith("/edit")) {
    return role === "admin" || role === "cs";
  }

  // Example: /employees/:id/edit should be restricted to Admin.
  if (pathname.startsWith("/employees/") && pathname.endsWith("/edit")) {
    return role === "admin";
  }

  const rule = accessRules.find(
    (r) => pathname === r.prefix || pathname.startsWith(`${r.prefix}/`),
  );
  if (!rule) {
    // default allow for unknown app routes (can be tightened later)
    return true;
  }
  return rule.roles.includes(role);
}
