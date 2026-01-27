export const BRANCH_COLOR_MAP = {
  PIK: "#EA9999",
  KG: "#FFD966",
  PI: "#9FC5E8",
} as const;

export type BranchCode = keyof typeof BRANCH_COLOR_MAP;

export const BRANCH_COLOR_FALLBACK: BranchCode = "PIK";

export const BRANCH_ARGB_MAP: Record<string, BranchCode> = {
  FFEA9999: "PIK",
  FFFFD966: "KG",
  FF9FC5E8: "PI",
};

const BRANCH_ALIASES: Record<string, BranchCode> = {
  "PANTAI INDAH KAPUK": "PIK",
  "KELAPA GADING": "KG",
  "PONDOK INDAH": "PI",
  "BE MORE PIK": "PIK",
  "BE MORE KG": "KG",
  "BE MORE PI": "PI",
};

const normalizeValue = (value?: string | null) =>
  (value ?? "").toString().trim().toUpperCase();

export function tryNormalizeBranchCode(
  value?: string | null,
): BranchCode | null {
  const raw = normalizeValue(value);
  if (!raw) return null;

  if (raw in BRANCH_ALIASES) {
    return BRANCH_ALIASES[raw] ?? null;
  }
  if (raw in BRANCH_COLOR_MAP) {
    return raw as BranchCode;
  }

  const compact = raw.split(/[\s-]/)[0];
  if (compact in BRANCH_COLOR_MAP) {
    return compact as BranchCode;
  }

  const parts = raw.split(/[\s-]+/).filter(Boolean);
  const last = parts[parts.length - 1] ?? "";
  if (last in BRANCH_COLOR_MAP) {
    return last as BranchCode;
  }

  // Detect embedded codes in labels like "SEP - KG" or "Be More PIK".
  // Order matters: PIK contains PI.
  const hasToken = (token: BranchCode) =>
    new RegExp(`(^|[^A-Z0-9])${token}([^A-Z0-9]|$)`).test(raw);
  if (hasToken("PIK")) return "PIK";
  if (hasToken("KG")) return "KG";
  if (hasToken("PI")) return "PI";

  return null;
}

export function normalizeBranchCode(value?: string | null): BranchCode {
  return tryNormalizeBranchCode(value) ?? BRANCH_COLOR_FALLBACK;
}

export function getBranchColorHex(
  value?: string | null,
  fallback: BranchCode = BRANCH_COLOR_FALLBACK,
): string {
  const code = normalizeBranchCode(value);
  return BRANCH_COLOR_MAP[code] ?? BRANCH_COLOR_MAP[fallback];
}

export function getBranchCodeFromArgb(argb?: string | null): BranchCode | null {
  const key = normalizeValue(argb);
  return key ? (BRANCH_ARGB_MAP[key] ?? null) : null;
}
