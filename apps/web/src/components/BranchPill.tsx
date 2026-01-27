import { getBranchColorHex, normalizeBranchCode } from "@/lib/branchColors";

export function BranchPill(props: {
  code?: string | null;
  name?: string | null;
  className?: string;
}) {
  const raw = props.code ?? props.name ?? "";
  const display = props.code ?? props.name ?? "—";
  const normalized = normalizeBranchCode(raw);
  const bg = getBranchColorHex(normalized);

  return (
    <span
      className={
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold text-slate-900 " +
        (props.className ?? "")
      }
      style={{ backgroundColor: bg }}
      title={display}
    >
      {normalized}
    </span>
  );
}
