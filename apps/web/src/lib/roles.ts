export const roles = [
  "admin",
  "cs",
  "trainer",
  "marketing",
  "management",
] as const;

export type Role = (typeof roles)[number];

export const roleLabels: Record<Role, string> = {
  admin: "Admin",
  cs: "CS",
  trainer: "Trainer",
  marketing: "Marketing",
  management: "Management",
};
