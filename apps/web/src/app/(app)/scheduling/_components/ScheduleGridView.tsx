"use client";

import { Fragment, useCallback, useMemo, useState } from "react";
import type { BookingSlot, ScheduleManagerDay } from "./types";
import {
  createMemberFromGridAction,
  createTrialFromGridAction,
  updateMemberStatusFromGridAction,
  updateTrialStatusFromGridAction,
} from "../actions";

/**
 * Branch color mapping for Done status slots
 * Colors from Color Branch Mapping.xlsx:
 * - PIK: #EA9999 (pastel red)
 * - KG: #FFD966 (pastel yellow)
 * - PI: #9FC5E8 (pastel blue)
 * - DM: #B6D7A8 (pastel green)
 */
const BRANCH_DONE_COLORS: Record<string, string> = {
  PIK: "#EA9999",
  KG: "#FFD966",
  PI: "#9FC5E8",
  DM: "#B6D7A8",
};

/** Operating hours 07:00 - 20:00 */
const START_HOUR = 7;
const END_HOUR = 20;

function generateTimeSlots(): string[] {
  const slots: string[] = [];
  for (let hour = START_HOUR; hour < END_HOUR; hour++) {
    slots.push(`${String(hour).padStart(2, "0")}:00`);
    slots.push(`${String(hour).padStart(2, "0")}:30`);
  }
  slots.push(`${String(END_HOUR).padStart(2, "0")}:00`);
  return slots;
}

const TIME_SLOTS = generateTimeSlots();

type ProcessedSlot = {
  slot: BookingSlot;
  startIndex: number;
  span: number;
  memberNames: string[];
  isDone: boolean;
};

type TrainerRow = {
  trainerName: string;
  trainerId: string | null;
  branchId: string | null;
  branch: string;
  date: string;
  slots: Map<number, ProcessedSlot>;
};

type ScheduleGridViewProps = {
  days: ScheduleManagerDay[];
  activeBranchLabel?: string | null;
  branches: Array<{ id: string; name: string; code: string | null }>;
  trainers: Array<{ id: string; name: string; branchId: string }>;
  members: Array<{ id: string; fullName: string; branchId: string | null }>;
  lockedBranchId?: string | null;
  canEditStatus?: boolean;
};

type DraftReservation = {
  date: string;
  startTime: string;
  endTime: string;
  branchId: string;
  trainerId: string;
};

function addMinutesToHHMM(value: string, minutesToAdd: number): string {
  const [hh, mm] = value.split(":").map(Number);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return value;
  const total = hh * 60 + mm + minutesToAdd;
  const nextH = Math.floor(total / 60);
  const nextM = total % 60;
  return `${String(nextH).padStart(2, "0")}:${String(nextM).padStart(2, "0")}`;
}

function timeToIndex(timeStr: string): number {
  const [hours, minutes] = timeStr.split(":").map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return -1;
  if (hours < START_HOUR || hours > END_HOUR) return -1;
  const index = (hours - START_HOUR) * 2 + (minutes >= 30 ? 1 : 0);
  return Math.min(index, TIME_SLOTS.length - 1);
}

function calculateSpan(startTime: string, endTime?: string | null): number {
  if (!endTime) return 1;
  const startIndex = timeToIndex(startTime);
  const endIndex = timeToIndex(endTime);
  if (startIndex < 0 || endIndex < 0) return 1;
  return Math.max(1, endIndex - startIndex);
}

function getSlotBgColor(slot: BookingSlot, isDone: boolean): string {
  if (!isDone) return "#FFFFFF";
  const branchCode = slot.branchCode ?? slot.branchLabel ?? "";
  return BRANCH_DONE_COLORS[branchCode] ?? BRANCH_DONE_COLORS.PIK ?? "#FFFFFF";
}

/** Format date for display like "SAT, 25 JAN" */
function formatDateDisplay(dateStr: string): string {
  const date = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(date.getTime())) return dateStr;

  const dayName = date.toLocaleDateString("en-US", { weekday: "short" }).toUpperCase();
  const dayNum = date.getDate();
  const monthName = date.toLocaleDateString("en-US", { month: "short" }).toUpperCase();

  return `${dayName}, ${dayNum} ${monthName}`;
}

type CreateReservationModalProps = {
  open: boolean;
  draft: DraftReservation;
  onClose: () => void;
  branches: Array<{ id: string; name: string; code: string | null }>;
  trainers: Array<{ id: string; name: string; branchId: string }>;
  members: Array<{ id: string; fullName: string; branchId: string | null }>;
  lockedBranchId?: string | null;
};

function CreateReservationModal({
  open,
  draft,
  onClose,
  branches,
  trainers,
  members,
  lockedBranchId,
}: CreateReservationModalProps) {
  const [mode, setMode] = useState<"trial" | "member">("trial");
  const [branchId, setBranchId] = useState(() => draft.branchId);
  const [trainerId, setTrainerId] = useState(() => draft.trainerId);
  const [endTime, setEndTime] = useState(() => draft.endTime);
  const [bookingDate, setBookingDate] = useState(() => draft.date);

  const [trialType, setTrialType] = useState<"free" | "paid">("free");
  const [trialName, setTrialName] = useState("");
  const [trialWhatsapp, setTrialWhatsapp] = useState("");
  const [customerId, setCustomerId] = useState("");

  const filteredTrainers = useMemo(
    () => trainers.filter((t) => t.branchId === branchId),
    [trainers, branchId],
  );

  const filteredMembers = useMemo(() => {
    const list = members.filter((m) => (m.branchId ?? "") === branchId);
    return list.length > 0 ? list : members;
  }, [members, branchId]);

  const endTimeOptions = useMemo(() => {
    const startIndex = TIME_SLOTS.indexOf(draft.startTime);
    if (startIndex < 0) return [];
    return TIME_SLOTS.slice(startIndex + 1);
  }, [draft.startTime]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-lg bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-800">Create</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close"
          >
            <svg
              className="h-5 w-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        <form
          action={
            mode === "trial"
              ? createTrialFromGridAction
              : createMemberFromGridAction
          }
          onSubmit={() => onClose()}
          className="space-y-4"
        >
          <input type="hidden" name="branchId" value={branchId} />
          <input type="hidden" name="trainerId" value={trainerId} />
          <input type="hidden" name="date" value={draft.date} />
          <input type="hidden" name="startTime" value={draft.startTime} />
          <input type="hidden" name="endTime" value={endTime} />
          <input type="hidden" name="trialDate" value={draft.date} />
          <input type="hidden" name="trialTime" value={draft.startTime} />

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-500 uppercase">
                Date
              </div>
              <div className="mt-1 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                {draft.date}
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-500 uppercase">
                Time
              </div>
              <div className="mt-1 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                {draft.startTime}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-2">
            <span className="text-xs font-semibold text-slate-500 uppercase">
              Type
            </span>
            <button
              type="button"
              onClick={() => setMode("trial")}
              className={
                mode === "trial"
                  ? "rounded bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
                  : "rounded bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              }
            >
              Trial
            </button>
            <button
              type="button"
              onClick={() => setMode("member")}
              className={
                mode === "member"
                  ? "rounded bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
                  : "rounded bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              }
            >
              Member
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <div className="text-xs font-semibold text-slate-500 uppercase">
                Branch
              </div>
              <select
                value={branchId}
                onChange={(e) => {
                  const next = e.target.value;
                  setBranchId(next);
                  if (
                    !trainers.some(
                      (t) => t.id === trainerId && t.branchId === next,
                    )
                  )
                    setTrainerId("");
                  setCustomerId("");
                }}
                disabled={Boolean(lockedBranchId)}
                className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 disabled:bg-slate-50"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {(b.code ? `${b.code} — ` : "") + b.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <div className="text-xs font-semibold text-slate-500 uppercase">
                Trainer
              </div>
              <select
                value={trainerId}
                onChange={(e) => setTrainerId(e.target.value)}
                className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              >
                <option value="">Unassigned</option>
                {filteredTrainers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {mode === "member" ? (
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <div className="text-xs font-semibold text-slate-500 uppercase">
                  End Time
                </div>
                <select
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
                >
                  {endTimeOptions.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <div className="text-xs font-semibold text-slate-500 uppercase">
                  Member
                </div>
                <select
                  name="customerId"
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
                >
                  <option value="">Select member…</option>
                  {filteredMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <div className="text-xs font-semibold text-slate-500 uppercase">
                    DATE (IN)
                  </div>
                  <input
                    name="bookingDate"
                    type="date"
                    value={bookingDate}
                    onChange={(e) => setBookingDate(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
                  />
                </label>
                <label className="block">
                  <div className="text-xs font-semibold text-slate-500 uppercase">
                    PAID / FREE
                  </div>
                  <select
                    name="trialType"
                    value={trialType}
                    onChange={(e) =>
                      setTrialType(e.target.value as "free" | "paid")
                    }
                    className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
                  >
                    <option value="free">Free</option>
                    <option value="paid">Paid</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <div className="text-xs font-semibold text-slate-500 uppercase">
                    WHATSAPP
                  </div>
                  <input
                    name="whatsapp"
                    value={trialWhatsapp}
                    onChange={(e) => setTrialWhatsapp(e.target.value)}
                    placeholder="08xxxx"
                    className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
                  />
                </label>
                <label className="block">
                  <div className="text-xs font-semibold text-slate-500 uppercase">
                    NAME
                  </div>
                  <input
                    name="fullName"
                    value={trialName}
                    onChange={(e) => setTrialName(e.target.value)}
                    placeholder="Nama"
                    className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
                  />
                </label>
              </div>
            </>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Create
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

type SlotDetailModalProps = {
  slot: BookingSlot | null;
  onClose: () => void;
  canEditStatus?: boolean;
};

function SlotDetailModal({
  slot,
  onClose,
  canEditStatus,
}: SlotDetailModalProps) {
  if (!slot) return null;

  const members = slot.participants.filter((p) => p.role === "MEMBER");
  const formatSlotTime = (start: string, end?: string | null) =>
    !end ? start : `${start} - ${end}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={onClose}
    >
      <div
        className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-lg bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-800">Detail</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close"
          >
            <svg
              className="h-5 w-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        <div className="space-y-4 text-sm">
          <div className="flex items-center justify-between rounded bg-slate-50 px-3 py-2">
            <span className="font-semibold text-slate-700">
              {formatSlotTime(slot.startTime, slot.endTime)}
            </span>
            <span className="text-slate-600">
              {slot.branchLabel ?? slot.branchCode ?? slot.branchId ?? "—"}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-500 uppercase">
                Trainer
              </div>
              <div className="mt-1 text-slate-700">
                {slot.trainerName ?? "Unassigned"}
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-500 uppercase">
                Type
              </div>
              <div className="mt-1 text-slate-700">
                {slot.slotType ?? slot.recordType}
              </div>
            </div>
          </div>

          {slot.slotStatus ? (
            <div>
              <div className="text-xs font-semibold text-slate-500 uppercase">
                Status
              </div>
              <div className="mt-1 text-slate-700">{slot.slotStatus}</div>
            </div>
          ) : null}

          {canEditStatus &&
          (slot.recordType === "trial" || slot.recordType === "member") ? (
            <form
              action={
                slot.recordType === "trial"
                  ? updateTrialStatusFromGridAction.bind(null, slot.id)
                  : updateMemberStatusFromGridAction.bind(null, slot.id)
              }
              onSubmit={() => onClose()}
              className="rounded border border-slate-200 bg-slate-50 px-3 py-2"
            >
              <div className="text-xs font-semibold text-slate-500 uppercase">
                Update Status
              </div>
              <div className="mt-2 flex items-center gap-2">
                <select
                  name="status"
                  defaultValue={slot.slotStatus ?? "scheduled"}
                  className="w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
                >
                  {slot.recordType === "trial" ? (
                    <>
                      <option value="done">done</option>
                      <option value="rescheduled">rescheduled</option>
                      <option value="canceled">canceled</option>
                    </>
                  ) : (
                    <>
                      <option value="done">done</option>
                      <option value="canceled">canceled</option>
                    </>
                  )}
                </select>
                <button
                  type="submit"
                  className="rounded bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
                >
                  Save
                </button>
              </div>
            </form>
          ) : null}

          {members.length > 0 ? (
            <div>
              <div className="text-xs font-semibold text-slate-500 uppercase">
                Members ({members.length})
              </div>
              <ul className="mt-2 space-y-1">
                {members.map((p) => (
                  <li
                    key={p.id}
                    className="rounded bg-slate-50 px-2 py-1 text-slate-700"
                  >
                    {p.name}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {slot.notes ? (
            <div>
              <div className="text-xs font-semibold text-slate-500 uppercase">
                Notes
              </div>
              <div className="mt-1 rounded bg-slate-50 px-2 py-1 whitespace-pre-wrap text-slate-600">
                {slot.notes}
              </div>
            </div>
          ) : null}

          <div className="text-xs text-slate-400">Date: {slot.slotDate}</div>
        </div>

        <div className="mt-6">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded bg-slate-100 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export function ScheduleGridView({
  days,
  activeBranchLabel,
  branches,
  trainers,
  members,
  lockedBranchId,
  canEditStatus,
}: ScheduleGridViewProps) {
  const [selectedSlot, setSelectedSlot] = useState<BookingSlot | null>(null);
  const [draft, setDraft] = useState<DraftReservation | null>(null);

  /** Group slots by branch -> date -> trainer into TrainerRow[] */
  const trainerRows = useMemo((): TrainerRow[] => {
    const result: Map<string, Map<string, Map<string, ProcessedSlot[]>>> = new Map();

    for (const day of days) {
      for (const slot of day.slots) {
        const branchCode = slot.branchCode ?? slot.branchLabel ?? "Unknown";

        // Filter by active branch if specified
        if (activeBranchLabel && activeBranchLabel !== branchCode) continue;

        const trainerName = slot.trainerName ?? "Unassigned";
        const trainerId = slot.trainerId ?? null;
        const date = day.date;
        const startIndex = timeToIndex(slot.startTime);

        if (startIndex < 0) continue;

        const memberNames = slot.participants
          .filter((p) => p.role === "MEMBER")
          .map((p) => p.name)
          .filter(Boolean);

        const isDone = (slot.slotStatus ?? "").toLowerCase().includes("done");

        const processedSlot: ProcessedSlot = {
          slot,
          startIndex,
          span: calculateSpan(slot.startTime, slot.endTime),
          memberNames,
          isDone,
        };

        if (!result.has(branchCode)) {
          result.set(branchCode, new Map());
        }
        const branchMap = result.get(branchCode)!;

        if (!branchMap.has(date)) {
          branchMap.set(date, new Map());
        }
        const dateMap = branchMap.get(date)!;

        const trainerKey = `${trainerId ?? "__unassigned__"}::${trainerName}`;
        if (!dateMap.has(trainerKey)) {
          dateMap.set(trainerKey, []);
        }
        dateMap.get(trainerKey)!.push(processedSlot);
      }
    }

    // Convert to flat rows
    const rows: TrainerRow[] = [];
    for (const [branch, branchMap] of result) {
      for (const [date, dateMap] of branchMap) {
        for (const [trainerKey, slots] of dateMap) {
          const [trainerId, trainerName] = trainerKey.split("::");
          const slotsMap = new Map<number, ProcessedSlot>();
          for (const processedSlot of slots) {
            slotsMap.set(processedSlot.startIndex, processedSlot);
          }
          rows.push({
            trainerName: trainerName ?? "Unassigned",
            trainerId: trainerId === "__unassigned__" ? null : trainerId ?? null,
            branchId: slots[0]?.slot.branchId ?? null,
            branch,
            date,
            slots: slotsMap,
          });
        }
      }
    }

    // Sort by branch, then date, then trainer name
    rows.sort((a, b) => {
      const branchCompare = a.branch.localeCompare(b.branch);
      if (branchCompare !== 0) return branchCompare;
      const dateCompare = a.date.localeCompare(b.date);
      if (dateCompare !== 0) return dateCompare;
      return a.trainerName.localeCompare(b.trainerName);
    });

    return rows;
  }, [days, activeBranchLabel]);

  /** Group rows by branch-date for visual separation with date headers */
  const rowsByDate = useMemo(() => {
    const map = new Map<string, TrainerRow[]>();
    for (const row of trainerRows) {
      const key = `${row.branch}-${row.date}`;
      if (!map.has(key)) {
        map.set(key, []);
      }
      map.get(key)!.push(row);
    }
    return map;
  }, [trainerRows]);

  /** Track which columns to skip due to colspan */
  const getRenderedCells = useCallback((row: TrainerRow) => {
    const cells: (ProcessedSlot | "skip" | null)[] = [];
    let skipUntil = -1;

    for (let i = 0; i < TIME_SLOTS.length; i++) {
      if (i < skipUntil) {
        cells.push("skip");
        continue;
      }

      const slot = row.slots.get(i);
      if (slot) {
        cells.push(slot);
        skipUntil = i + slot.span;
      } else {
        cells.push(null);
      }
    }

    return cells;
  }, []);

  const handleSlotClick = useCallback(
    (slot: BookingSlot) => setSelectedSlot(slot),
    [],
  );
  const handleCloseModal = useCallback(() => setSelectedSlot(null), []);
  const handleCloseCreate = useCallback(() => setDraft(null), []);

  const handleEmptyCellClick = useCallback(
    (row: TrainerRow, startTime: string) => {
      const defaultEnd = addMinutesToHHMM(startTime, 60);
      const startIndex = TIME_SLOTS.indexOf(startTime);
      const endOptions = startIndex >= 0 ? TIME_SLOTS.slice(startIndex + 1) : [];
      const endTime = endOptions.includes(defaultEnd)
        ? defaultEnd
        : (endOptions[0] ?? addMinutesToHHMM(startTime, 30));

      const fallbackBranchId = lockedBranchId ?? branches[0]?.id ?? "";
      const nextBranchId = row.branchId ?? fallbackBranchId;

      setDraft({
        date: row.date,
        startTime,
        endTime,
        branchId: nextBranchId,
        trainerId: row.trainerId ?? "",
      });
    },
    [branches, lockedBranchId],
  );

  if (trainerRows.length === 0) {
    return (
      <div className="rounded border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-500">
        No slots scheduled.
      </div>
    );
  }

  return (
    <>
      <div className="overflow-x-auto rounded border border-slate-200 bg-white">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100">
              <th className="sticky left-0 z-10 min-w-[180px] border-b border-r border-slate-200 bg-slate-100 px-2 py-2 text-left font-semibold text-slate-600">
                Trainer
              </th>
              {TIME_SLOTS.map((time) => (
                <th
                  key={time}
                  className="min-w-[80px] border-b border-r border-slate-200 px-1 py-2 text-center font-medium text-slate-500"
                >
                  {time}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from(rowsByDate.entries()).map(([dateKey, rows]) => {
              const firstRow = rows[0];
              const dateDisplay = formatDateDisplay(firstRow.date);

              return (
                <Fragment key={dateKey}>
                  {/* Date header row */}
                  <tr className="bg-slate-100">
                    <td
                      colSpan={TIME_SLOTS.length + 1}
                      className="border-b border-slate-200 px-3 py-2 text-xs font-bold text-slate-700"
                    >
                      {dateDisplay}
                    </td>
                  </tr>

                  {/* Trainer rows for this date */}
                  {rows.map((row, rowIndex) => {
                    const cells = getRenderedCells(row);

                    return (
                      <tr
                        key={`${row.branch}-${row.date}-${row.trainerName}-${row.trainerId}`}
                        className={rowIndex % 2 === 0 ? "bg-white" : "bg-slate-50/50"}
                      >
                        <td className="sticky left-0 z-10 border-b border-r border-slate-200 bg-inherit px-2 py-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-medium text-slate-700" title={row.trainerName}>
                              {row.trainerName}
                            </span>
                            <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[9px] font-semibold text-slate-600">
                              {row.branch}
                            </span>
                          </div>
                        </td>

                        {cells.map((cell, cellIndex) => {
                          if (cell === "skip") return null;

                          if (cell === null) {
                            // Empty slot
                            return (
                              <td
                                key={cellIndex}
                                className="border-b border-r border-slate-200 bg-white p-0"
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleEmptyCellClick(row, TIME_SLOTS[cellIndex])
                                  }
                                  className="h-full w-full px-1 py-2 text-[10px] text-transparent hover:bg-slate-100/60 hover:text-slate-500 focus:outline-none focus:ring-1 focus:ring-inset focus:ring-blue-400"
                                  title="Create"
                                >
                                  +
                                </button>
                              </td>
                            );
                          }

                          // Slot with data
                          const bgColor = getSlotBgColor(cell.slot, cell.isDone);
                          const memberText =
                            cell.memberNames.length > 0
                              ? cell.memberNames.join(", ")
                              : "—";
                          const typeLabel =
                            cell.slot.recordType === "trial" ? "T" : "M";
                          const typeColorClass =
                            cell.slot.recordType === "trial"
                              ? "bg-orange-500"
                              : "bg-blue-500";

                          return (
                            <td
                              key={cellIndex}
                              colSpan={cell.span}
                              className="border-b border-r border-slate-200 p-0"
                              style={{ backgroundColor: bgColor }}
                            >
                              <button
                                type="button"
                                onClick={() => handleSlotClick(cell.slot)}
                                className="h-full w-full px-1 py-0.5 text-left hover:brightness-95 focus:outline-none focus:ring-1 focus:ring-inset focus:ring-blue-400"
                                title={`${cell.slot.recordType.toUpperCase()}: ${memberText}`}
                              >
                                <div className="flex items-start gap-1">
                                  <span
                                    className={`${typeColorClass} mt-0.5 flex h-3 w-3 flex-shrink-0 items-center justify-center rounded text-[8px] font-bold text-white`}
                                  >
                                    {typeLabel}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <div
                                      className="overflow-hidden text-ellipsis whitespace-nowrap text-[10px] font-medium leading-tight text-slate-800"
                                    >
                                      {memberText}
                                    </div>
                                    {cell.slot.slotStatus && (
                                      <div className="text-[9px] text-slate-500">
                                        {cell.slot.slotStatus}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      <SlotDetailModal
        slot={selectedSlot}
        onClose={handleCloseModal}
        canEditStatus={canEditStatus}
      />

      {draft ? (
        <CreateReservationModal
          key={`${draft.branchId}::${draft.date}::${draft.startTime}`}
          open={Boolean(draft)}
          draft={draft}
          onClose={handleCloseCreate}
          branches={branches}
          trainers={trainers}
          members={members}
          lockedBranchId={lockedBranchId}
        />
      ) : null}
    </>
  );
}
