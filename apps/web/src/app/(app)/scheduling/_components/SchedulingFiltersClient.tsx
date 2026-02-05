"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

type BranchOption = { id: string; code: string };
type TrainerOption = { id: string; name: string };

export function SchedulingFiltersClient(props: {
  selectedDateIso: string;
  prevHref: string;
  nextHref: string;
  branchId: string;
  trainerId: string;
  scopedBranchId?: string | null;
  branchOptions: BranchOption[];
  trainerOptions: TrainerOption[];
  labels: {
    date: string;
    branch: string;
    trainer: string;
    all: string;
  };
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [dateIso, setDateIso] = useState(props.selectedDateIso);
  const [branchId, setBranchId] = useState(props.branchId);
  const [trainerId, setTrainerId] = useState(props.trainerId);

  const preservedParams = useMemo(() => {
    const params = new URLSearchParams(searchParams?.toString() ?? "");

    params.delete("date");
    params.delete("branchId");
    params.delete("trainerId");
    params.delete("create");

    return params;
  }, [searchParams]);

  const navigate = (next: {
    dateIso: string;
    branchId: string;
    trainerId: string;
  }) => {
    if (!next.dateIso) return;

    const params = new URLSearchParams(preservedParams);
    params.set("date", next.dateIso);
    if (next.branchId) params.set("branchId", next.branchId);
    if (next.trainerId) params.set("trainerId", next.trainerId);

    const qs = params.toString();
    router.replace(qs ? `/scheduling?${qs}` : "/scheduling", { scroll: false });
  };

  return (
    <>
      <div className="flex items-end gap-2">
        <a
          href={props.prevHref}
          className="soft-button-compact w-8 text-center"
          aria-label="Previous"
        >
          &lt;
        </a>

        <label className="block">
          <div className="text-xs" style={{ color: "var(--foreground-muted)" }}>{props.labels.date}</div>
          <input
            type="date"
            value={dateIso}
            onChange={(e) => {
              const nextDate = e.target.value;
              setDateIso(nextDate);
              navigate({ dateIso: nextDate, branchId, trainerId });
            }}
            className="soft-input-compact mt-1 w-36"
          />
        </label>

        <a
          href={props.nextHref}
          className="soft-button-compact w-8 text-center"
          aria-label="Next"
        >
          &gt;
        </a>
      </div>

      <label className="block">
        <div className="text-xs" style={{ color: "var(--foreground-muted)" }}>{props.labels.branch}</div>
        <select
          value={branchId}
          onChange={(e) => {
            const nextBranchId = e.target.value;
            setBranchId(nextBranchId);
            navigate({ dateIso, branchId: nextBranchId, trainerId });
          }}
          disabled={Boolean(props.scopedBranchId)}
          className="soft-select-compact mt-1"
        >
          <option value="">{props.labels.all}</option>
          {props.branchOptions.map((b) => (
            <option key={b.id} value={b.id}>
              {b.code}
            </option>
          ))}
        </select>
      </label>

      <label className="block">
        <div className="text-xs" style={{ color: "var(--foreground-muted)" }}>{props.labels.trainer}</div>
        <select
          value={trainerId}
          onChange={(e) => {
            const nextTrainerId = e.target.value;
            setTrainerId(nextTrainerId);
            navigate({ dateIso, branchId, trainerId: nextTrainerId });
          }}
          className="soft-select-compact mt-1"
        >
          <option value="">{props.labels.all}</option>
          {props.trainerOptions.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
