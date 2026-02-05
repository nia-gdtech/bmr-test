import type { Role } from "@/lib/roles";

export type Permission =
  | "customers.create"
  | "customers.update"
  | "customers.delete"
  | "sales.create"
  | "trialReservations.manage"
  | "memberReservations.manage"
  | "memberships.manage"
  | "scheduling.manage"
  | "employees.manage"
  | "settings.branches.manage";

const rolePermissions: Record<Role, ReadonlySet<Permission>> = {
  admin: new Set<Permission>([
    "customers.create",
    "customers.update",
    "customers.delete",
    "sales.create",
    "trialReservations.manage",
    "memberReservations.manage",
    "memberships.manage",
    "scheduling.manage",
    "employees.manage",
    "settings.branches.manage",
  ]),
  cs: new Set<Permission>([
    "customers.create",
    "customers.update",
    "customers.delete",
    "sales.create",
    "trialReservations.manage",
    "memberReservations.manage",
    "memberships.manage",
    "scheduling.manage",
  ]),
  trainer: new Set<Permission>([
    "trialReservations.manage",
    "memberReservations.manage",
  ]),
  marketing: new Set<Permission>([]),
  management: new Set<Permission>(["settings.branches.manage"]),
};

export function can(role: Role | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return rolePermissions[role].has(permission);
}

export function isReadOnlyRole(role: Role | null | undefined): boolean {
  return role === "marketing" || role === "management";
}
