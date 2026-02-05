const DEFAULT_BG = "#E5E7EB";

export function BranchPill(props: {
  code?: string | null;
  name?: string | null;
  color?: string | null;
  status?: "active" | "inactive" | null;
  className?: string;
}) {
  if (props.status === "inactive") return null;

  const display = String(props.code ?? props.name ?? "—").trim().toUpperCase() || "—";
  
  // Use ONLY color from database settings
  const colorFromDb =
    typeof props.color === "string" && /^#[0-9A-Fa-f]{6}$/.test(props.color)
      ? props.color.toUpperCase()
      : null;
  const bg = colorFromDb ?? DEFAULT_BG;

  return (
    <span
      className={
        "inline-flex items-center rounded-[10px] px-2.5 py-0.5 text-xs font-medium text-[#333] " +
        (props.className ?? "")
      }
      style={{ backgroundColor: bg }}
      title={display}
    >
      {display}
    </span>
  );
}
