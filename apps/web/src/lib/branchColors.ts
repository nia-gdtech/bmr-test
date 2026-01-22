export const BRANCH_COLOR_MAP = {
  PIK: "#EA9999",
  KG: "#FFD966",
  PI: "#9FC5E8",
  DM: "#B6D7A8",
} as const;

export type BranchCode = keyof typeof BRANCH_COLOR_MAP;

export const BRANCH_COLOR_FALLBACK: BranchCode = "PIK";

export const BRANCH_ARGB_MAP: Record<string, BranchCode> = {
  FFEA9999: "PIK",
  FFFFD966: "KG",
  FF9FC5E8: "PI",
  FFB6D7A8: "DM",
};

const normalizeValue = (value?: string | null) =>
  (value ?? "").toString().trim().toUpperCase();

export function normalizeBranchCode(value?: string | null): BranchCode {
  const raw = normalizeValue(value);
  if (raw in BRANCH_COLOR_MAP) {
    return raw as BranchCode;
  }

  const compact = raw.split(/[\s-]/)[0];
  if (compact in BRANCH_COLOR_MAP) {
    return compact as BranchCode;
  }

  return BRANCH_COLOR_FALLBACK;
}

export function getBranchColorHex(
  value?: string | null,
  fallback: BranchCode = BRANCH_COLOR_FALLBACK,
): string {
  const code = normalizeBranchCode(value);
  return BRANCH_COLOR_MAP[code] ?? BRANCH_COLOR_MAP[fallback];
}

export function getBranchCodeFromArgb(
  argb?: string | null,
): BranchCode | null {
  const key = normalizeValue(argb);
  return key ? BRANCH_ARGB_MAP[key] ?? null : null;
}
