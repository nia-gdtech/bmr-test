const DEFAULT_BG = "#E2E8F0";

// Branch color mapping for consistency
const BRANCH_COLORS: Record<string, string> = {
  KG: "#FEF3C7",   // amber-100
  PI: "#FCE7F3",   // pink-100
  PIK: "#FEE2E2",  // red-100
};

export function BranchPill(props: {
  code?: string | null;
  name?: string | null;
  color?: string | null;
  status?: "active" | "inactive" | null;
  className?: string;
}) {
  if (props.status === "inactive") return null;

  const display = String(props.code ?? props.name ?? "—").trim().toUpperCase() || "—";
  
  // Use consistent color based on branch code, or color from props if valid hex
  const colorFromCode = BRANCH_COLORS[display];
  const colorFromDb =
    typeof props.color === "string" && /^#[0-9A-Fa-f]{6}$/.test(props.color)
      ? props.color.toUpperCase()
      : null;
  const bg = colorFromCode ?? (colorFromDb && colorFromDb !== "#E5E7EB" ? colorFromDb : DEFAULT_BG);

  return (
    <span
      className={
        "inline-flex items-center rounded px-2 py-0.5 text-xs font-semibold text-[#390002] " +
        (props.className ?? "")
      }
      style={{ backgroundColor: bg }}
      title={display}
    >
      {display}
    </span>
  );
}
