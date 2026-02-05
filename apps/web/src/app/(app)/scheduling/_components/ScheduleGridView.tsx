"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useState, useTransition } from "react";
import type { BookingSlot, ScheduleManagerDay } from "./types";
import {
  createMemberFromGridAction,
  createTrialFromGridAction,
  createSessionWithOptionalBookingAction,
  deleteMemberFromGridAction,
  deleteTrialFromGridAction,
  addBookingToSessionAction,
  deleteSessionAction,
  deleteSessionBookingAction,
  updateSessionStatusAction,
  updateSessionBookingStatusAction,
  updateMemberFromGridAction,
  updateMemberStatusFromGridAction,
  updateTrialFromGridAction,
  updateTrialStatusFromGridAction,
} from "../actions";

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

/** Grid columns: 07:00 to 19:30 (last column before closing at 20:00) */
const DISPLAY_TIME_SLOTS = TIME_SLOTS.slice(0, -1);

function displayBranchCode(value: string | null | undefined): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "—";
  return raw.toUpperCase();
}

type ToastState = {
  id: number;
  kind: "success" | "error";
  message: string;
};

function humanizeScheduleError(error: unknown): string {
  const raw =
    typeof error === "string"
      ? error
      : error instanceof Error
        ? error.message
        : "An unexpected error occurred";

  const key = raw.trim();

  if (key === "trainer_unavailable") {
    return "Trainer/jadwal pada waktu tersebut tidak tersedia. Silakan pilih time range lain.";
  }
  if (key === "room_unavailable") {
    return "Room pada waktu tersebut tidak tersedia. Silakan pilih time range lain.";
  }
  if (key === "capacity_full") {
    return "Kapasitas kelas sudah penuh.";
  }
  if (key === "invalid_group_package") {
    return "Member tidak punya paket yang sesuai untuk group class ini.";
  }
  if (key === "forbidden" || key === "branch_forbidden") {
    return "Kamu tidak punya akses untuk melakukan aksi ini.";
  }

  return raw;
}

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
  locale: string;
  days: ScheduleManagerDay[];
  activeBranchLabel?: string | null;
  activeTrainerId?: string | null;
  branches: Array<{ id: string; name: string; code: string | null; color: string }>;
  trainers: Array<{ id: string; name: string; branchId: string }>;
  members: Array<{ id: string; fullName: string; branchId: string | null }>;
  lockedBranchId?: string | null;
  canEditStatus?: boolean;
  canEditTrialMember?: boolean; // CS can edit trial/member, admin cannot
  canManageSessions?: boolean;
  canCreateGroupSession?: boolean;
  groupSessionOnly?: boolean; // Admin mode: only allow group session creation
  groupClassOptions?: string[];
  groupClassDefaultCapacityByName?: Record<string, number>;
  groupEligibilityByCustomer?: Record<string, string[]>;
  defaultBranchId?: string | null;
  defaultTrainerId?: string | null;
  createRequested: boolean;
  defaultDraftDateIso: string;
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

function isGroupSession(slot: BookingSlot): boolean {
  if (slot.recordType !== "session") return false;
  if (slot.sessionKind === "groupSession") return true;
  const raw = String(slot.slotType ?? "").toLowerCase();
  return raw.includes("group") || raw.includes("posture") || raw.includes("back") || raw.includes("knee") || raw.includes("pospartum") || raw.includes("senior");
}

function normalizeSessionStatusForUi(value: string | null | undefined):
  | "scheduled"
  | "done"
  | "canceled" {
  const raw = String(value ?? "").trim().toLowerCase();
  if (raw === "attended" || raw === "done") return "done";
  if (raw === "canceled" || raw === "cancelled" || raw === "noshow" || raw === "late")
    return "canceled";
  return "scheduled";
}

function effectiveSessionBookingStatus(
  bookingStatus: string | null | undefined,
  sessionStatus: string | null | undefined,
): "scheduled" | "done" | "canceled" {
  const normalized = normalizeSessionStatusForUi(bookingStatus);
  if (bookingStatus && bookingStatus !== "registered") {
    return normalized;
  }
  return normalizeSessionStatusForUi(sessionStatus);
}

function getSlotBgColor(
  slot: BookingSlot,
  isDone: boolean,
  branchColorById: Map<string, string>,
): string {
  if (isGroupSession(slot)) return "#E9D5FF"; // light purple
  if (!isDone) return "#FFFFFF";

  // Use color from branch settings (by ID)
  if (slot.branchId && branchColorById.has(slot.branchId)) {
    return branchColorById.get(slot.branchId) ?? "#E2E8F0";
  }

  return "#E2E8F0";
}

function parseIsoDateToUtc(dateStr: string): Date | null {
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return null;
  }
  return new Date(Date.UTC(y, m - 1, d));
}

/** Format date for display like "SAT, 25 JAN" */
function formatDateDisplay(locale: string, dateStr: string): string {
  const date = parseIsoDateToUtc(dateStr);
  if (!date) return dateStr;

  const dayName = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    timeZone: "UTC",
  })
    .format(date)
    .toUpperCase();
  const monthName = new Intl.DateTimeFormat(locale, {
    month: "short",
    timeZone: "UTC",
  })
    .format(date)
    .toUpperCase();
  const dayNum = date.getUTCDate();

  return `${dayName}, ${dayNum} ${monthName}`;
}

type CreateReservationModalProps = {
  open: boolean;
  draft: DraftReservation;
  onClose: () => void;
  onToast?: (kind: "success" | "error", message: string) => void;
  branches: Array<{ id: string; name: string; code: string | null; color: string }>;
  trainers: Array<{ id: string; name: string; branchId: string }>;
  members: Array<{ id: string; fullName: string; branchId: string | null }>;
  lockedBranchId?: string | null;
  canCreateGroupSession?: boolean;
  groupSessionOnly?: boolean; // Admin mode: only allow group session creation
  groupClassOptions: string[];
  groupClassDefaultCapacityByName?: Record<string, number>;
};

function CreateReservationModal({
  open,
  draft,
  onClose,
  onToast,
  branches,
  trainers,
  members,
  lockedBranchId,
  canCreateGroupSession,
  groupSessionOnly,
  groupClassOptions,
  groupClassDefaultCapacityByName,
}: CreateReservationModalProps) {
  // If groupSessionOnly, always use "group" mode
  const [mode, setMode] = useState<"trial" | "member" | "group">(groupSessionOnly ? "group" : "trial");
  const [branchId, setBranchId] = useState(() => draft.branchId);
  const [trainerId, setTrainerId] = useState(() => draft.trainerId);
  const [startTime, setStartTime] = useState(() => draft.startTime);
  const [endTime, setEndTime] = useState(() => draft.endTime);
  const [bookingDate, setBookingDate] = useState(() => draft.date);

  const [trialType, setTrialType] = useState<"free" | "paid">("free");
  const [trialName, setTrialName] = useState("");
  const [trialWhatsapp, setTrialWhatsapp] = useState("");
  const [trialAge, setTrialAge] = useState("");
  const [trialGender, setTrialGender] = useState("");
  const [trialWhyBooking, setTrialWhyBooking] = useState("");
  const [trialStatus, setTrialStatus] = useState("scheduled");
  const [customerId, setCustomerId] = useState("");
  const [notes, setNotes] = useState("");
  const initialGroupName = groupClassOptions[0] ?? "";
  const [groupName, setGroupName] = useState(initialGroupName);
  const [groupCapacity, setGroupCapacity] = useState(
    () => String(groupClassDefaultCapacityByName?.[initialGroupName] ?? 10),
  );

  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Use selected branch ID directly for filtering (no normalization)
  const matchingBranchIds = useMemo(() => {
    return new Set([branchId]);
  }, [branchId]);

  const filteredTrainers = useMemo(
    () => trainers.filter((t) => matchingBranchIds.has(t.branchId)),
    [trainers, matchingBranchIds],
  );

  const filteredMembers = useMemo(() => {
    // Filter members by matching branch IDs - show members from selected branch
    // Also include members without branchId (they can be assigned to any branch)
    return members.filter(
      (m) => !m.branchId || matchingBranchIds.has(m.branchId),
    );
  }, [members, matchingBranchIds]);

  const startTimeOptions = useMemo(() => {
    // Ensure endTime can always be after startTime.
    return TIME_SLOTS.slice(0, Math.max(0, TIME_SLOTS.length - 1));
  }, []);

  const endTimeOptions = useMemo(() => {
    const startIndex = TIME_SLOTS.indexOf(startTime);
    return startIndex >= 0 ? TIME_SLOTS.slice(startIndex + 1) : [];
  }, [startTime]);

  // Keep endTime valid when startTime changes.
  const effectiveEndTime = useMemo(() => {
    if (endTimeOptions.length === 0) return addMinutesToHHMM(startTime, 30);
    if (endTimeOptions.includes(endTime)) return endTime;
    const defaultEnd60 = addMinutesToHHMM(startTime, 60);
    if (endTimeOptions.includes(defaultEnd60)) return defaultEnd60;
    return endTimeOptions[0] ?? addMinutesToHHMM(startTime, 30);
  }, [endTime, endTimeOptions, startTime]);

  const branchSelectOptions = useMemo(() => {
    return branches
      .map((b) => ({
        id: b.id,
        label: displayBranchCode(b.code ?? b.name),
      }))
      .filter((b) => b.label && b.label !== "—")
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [branches]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      onClick={onClose}
    >
      <div
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-lg p-6 shadow-xl"
        style={{ background: "var(--background-panel)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold" style={{ color: "var(--foreground)" }}>
            {groupSessionOnly ? "Add Group Session" : "Add Schedule"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 transition-colors"
            style={{ color: "var(--foreground-muted)" }}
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

        {error && (
          <div className="mb-4 rounded border border-red-200 bg-red-50 p-3">
            <div className="flex items-start gap-2">
              <svg
                className="mt-0.5 h-5 w-5 flex-shrink-0 text-red-500"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
              <div>
                <p className="text-sm font-medium text-red-800">
                  Failed to create reservation
                </p>
                <p className="mt-1 text-sm text-red-600">{error}</p>
              </div>
              <button
                type="button"
                onClick={() => setError(null)}
                className="ml-auto text-red-400 hover:text-red-600"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>
        )}

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            const formData = new FormData(e.currentTarget);
            startTransition(async () => {
              try {
                const action =
                  mode === "trial"
                    ? createTrialFromGridAction
                    : mode === "member"
                      ? createMemberFromGridAction
                      : createSessionWithOptionalBookingAction;
                const result = await action(formData);
                if (result && "error" in result && result.error) {
                  const msg = humanizeScheduleError(result.error);
                  setError(msg);
                  onToast?.("error", msg);
                } else {
                  onToast?.(
                    "success",
                    mode === "group"
                      ? "Berhasil menambah group class."
                      : "Berhasil menambah schedule.",
                  );
                  onClose();
                }
              } catch (err) {
                const msg = humanizeScheduleError(err);
                setError(msg);
                onToast?.("error", msg);
              }
            });
          }}
          className="space-y-4"
        >
          <input type="hidden" name="branchId" value={branchId} />
          <input type="hidden" name="trainerId" value={trainerId} />
          <input type="hidden" name="date" value={draft.date} />
          <input type="hidden" name="startTime" value={startTime} />
          <input type="hidden" name="endTime" value={effectiveEndTime} />
          <input type="hidden" name="trialDate" value={draft.date} />
          <input type="hidden" name="trialTime" value={startTime} />
          {mode === "group" ? (
            <>
              <input type="hidden" name="kind" value="groupSession" />
              <input type="hidden" name="title" value={groupName} />
              <input type="hidden" name="capacity" value={groupCapacity} />
            </>
          ) : null}

          <div className="grid grid-cols-3 gap-3">
            <div>
              <div className="text-xs font-semibold text-[#999] uppercase">
                Date
              </div>
              <div className="mt-1 rounded border border-[#eaeaea] bg-[#f5f5f5] px-3 py-2 text-sm text-[#333]">
                {draft.date}
              </div>
            </div>
            <label className="block">
              <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                Start Time
              </div>
              <select
                value={startTime}
                onChange={(e) => {
                  const next = e.target.value;
                  setStartTime(next);
                  // Reset endTime if it no longer fits.
                  if (!TIME_SLOTS.includes(effectiveEndTime)) {
                    setEndTime(addMinutesToHHMM(next, 60));
                  }
                }}
                className="mt-1 w-full rounded border border-[#dfd6d6] bg-white px-3 py-2 text-sm text-[#4a3535]"
              >
                {startTimeOptions.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                End Time
              </div>
              <select
                value={effectiveEndTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="mt-1 w-full rounded border border-[#dfd6d6] bg-white px-3 py-2 text-sm text-[#4a3535]"
              >
                {endTimeOptions.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Type selector: hidden for admin (groupSessionOnly mode) */}
          {!groupSessionOnly ? (
            <div className="flex items-center gap-2 rounded border border-[#dfd6d6] bg-[#f5f0f0] px-3 py-2">
              <span className="text-xs font-semibold text-[#8b6b6b] uppercase">
                Type
              </span>
              <button
                type="button"
                onClick={() => setMode("trial")}
                className={
                  mode === "trial"
                    ? "bg-primary rounded px-3 py-1.5 text-xs font-semibold text-white"
                    : "rounded bg-white px-3 py-1.5 text-xs font-semibold text-[#4a3535] hover:bg-[#ebe4e4]"
                }
              >
                Trial
              </button>
              <button
                type="button"
                onClick={() => setMode("member")}
                className={
                  mode === "member"
                    ? "bg-primary rounded px-3 py-1.5 text-xs font-semibold text-white"
                    : "rounded bg-white px-3 py-1.5 text-xs font-semibold text-[#4a3535] hover:bg-[#ebe4e4]"
                }
              >
                Member
              </button>
              {canCreateGroupSession ? (
                <button
                  type="button"
                  onClick={() => setMode("group")}
                  className={
                    mode === "group"
                      ? "bg-primary rounded px-3 py-1.5 text-xs font-semibold text-white"
                      : "rounded bg-white px-3 py-1.5 text-xs font-semibold text-[#4a3535] hover:bg-[#ebe4e4]"
                  }
                >
                  Group Class
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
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
                className="mt-1 w-full rounded border border-[#dfd6d6] bg-white px-3 py-2 text-sm text-[#4a3535] disabled:bg-[#f5f0f0]"
              >
                {branchSelectOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                Trainer
              </div>
              <select
                value={trainerId}
                onChange={(e) => setTrainerId(e.target.value)}
                className="mt-1 w-full rounded border border-[#dfd6d6] bg-white px-3 py-2 text-sm text-[#4a3535]"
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

          {mode === "group" ? (
            <label className="block">
              <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                Group Class
              </div>
              <select
                name="groupName"
                value={groupName}
                onChange={(e) => {
                  const next = e.target.value;
                  setGroupName(next);
                  setGroupCapacity(
                    String(groupClassDefaultCapacityByName?.[next] ?? 10),
                  );
                }}
                className="mt-1 w-full rounded border border-[#dfd6d6] bg-white px-3 py-2 text-sm text-[#4a3535]"
              >
                {groupClassOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {mode === "group" ? (
            <label className="block">
              <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                Capacity
              </div>
              <input
                name="capacity"
                type="number"
                min={1}
                value={groupCapacity}
                onChange={(e) => setGroupCapacity(e.target.value)}
                className="mt-1 w-full rounded border border-[#dfd6d6] bg-white px-3 py-2 text-sm text-[#4a3535]"
              />
            </label>
          ) : mode === "member" ? (
            <label className="block">
              <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                Member
              </div>
              <select
                name="customerId"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
              >
                <option value="">Select member…</option>
                {filteredMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                    DATE (IN)
                  </div>
                  <input
                    name="bookingDate"
                    type="date"
                    value={bookingDate}
                    onChange={(e) => setBookingDate(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
                  />
                </label>
                <label className="block">
                  <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                    F / P
                  </div>
                  <select
                    name="trialType"
                    value={trialType}
                    onChange={(e) =>
                      setTrialType(e.target.value as "free" | "paid")
                    }
                    className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
                  >
                    <option value="free">Free</option>
                    <option value="paid">Paid</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                    WHATSAPP
                  </div>
                  <input
                    name="whatsapp"
                    value={trialWhatsapp}
                    onChange={(e) => setTrialWhatsapp(e.target.value)}
                    placeholder="08xxxx"
                    className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
                  />
                </label>
                <label className="block">
                  <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                    NAME
                  </div>
                  <input
                    name="fullName"
                    value={trialName}
                    onChange={(e) => setTrialName(e.target.value)}
                    placeholder="Nama"
                    className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                    AGE
                  </div>
                  <input
                    name="age"
                    inputMode="numeric"
                    value={trialAge}
                    onChange={(e) => setTrialAge(e.target.value)}
                    placeholder=""
                    className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
                  />
                </label>
                <label className="block">
                  <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                    GENDER
                  </div>
                  <select
                    name="gender"
                    value={trialGender}
                    onChange={(e) => setTrialGender(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
                  >
                    <option value="">—</option>
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                    Inquiry
                  </div>
                  <select
                    name="whyBooking"
                    value={trialWhyBooking}
                    onChange={(e) => setTrialWhyBooking(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
                  >
                    <option value="">—</option>
                    {trialWhyBooking &&
                    ![
                      "WhatsApp",
                      "Instagram",
                      "Telphone",
                      "Walk In",
                      "Other",
                    ].includes(trialWhyBooking) ? (
                      <option value={trialWhyBooking}>{trialWhyBooking} (legacy)</option>
                    ) : null}
                    <option value="WhatsApp">Whatsapp</option>
                    <option value="Instagram">Instagram</option>
                    <option value="Telphone">Telphone</option>
                    <option value="Walk In">Walk In</option>
                    <option value="Other">Other</option>
                  </select>
                </label>
                <label className="block">
                  <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                    STATUS
                  </div>
                  <select
                    name="status"
                    value={trialStatus}
                    onChange={(e) => setTrialStatus(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
                  >
                    <option value="scheduled">Scheduled</option>
                    <option value="done">Done</option>
                    <option value="noShow">No Show</option>
                    <option value="canceled">Canceled</option>
                    <option value="rescheduled">Rescheduled</option>
                  </select>
                </label>
              </div>
            </>
          )}

          <label className="block">
            <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
              Notes
            </div>
            <textarea
              name="notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
            />
          </label>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isPending}
              className="rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535] hover:bg-[#f5f0f0] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="bg-primary hover:bg-primary-hover rounded px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {isPending ? "Creating..." : "Create"}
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
  onEdit?: (slot: BookingSlot) => void;
  canEditStatus?: boolean;
  canEditTrialMember?: boolean; // CS can edit trial/member, admin cannot
  canManageSessions?: boolean;
  onToast?: (kind: "success" | "error", message: string) => void;
  members: Array<{ id: string; fullName: string; branchId: string | null }>;
  groupEligibilityByCustomer?: Record<string, string[]>;
  branchColorById: Map<string, string>;
};

function SlotDetailModal({
  slot,
  onClose,
  onEdit,
  canEditStatus,
  canEditTrialMember,
  canManageSessions,
  onToast,
  members: allMembers,
  groupEligibilityByCustomer,
  branchColorById,
}: SlotDetailModalProps) {
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const eligibleMembers = useMemo(() => {
    if (!slot) return [];
    const branchId = slot.branchId ?? null;
    const scoped = allMembers.filter((m) => !branchId || !m.branchId || m.branchId === branchId);
    if (!isGroupSession(slot)) return scoped;

    const groupName = String(slot.slotType ?? "").trim();
    if (!groupName) return [];

    return scoped.filter((m) => {
      const allowed = groupEligibilityByCustomer?.[m.id] ?? [];
      return allowed.some((n) => n.toLowerCase() === groupName.toLowerCase());
    });
  }, [allMembers, groupEligibilityByCustomer, slot]);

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
        className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-lg p-6 shadow-xl"
        style={{ background: "var(--background-panel)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold" style={{ color: "var(--foreground)" }}>Detail</h3>
          <div className="flex items-center gap-2">
            {canManageSessions && slot.recordType === "session" ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!window.confirm("Delete this schedule?")) {
                    return;
                  }
                  startTransition(async () => {
                    try {
                      await deleteSessionAction(slot.id);
                      onToast?.("success", "Berhasil menghapus schedule.");
                      onClose();
                    } catch (err) {
                      onToast?.("error", humanizeScheduleError(err));
                    }
                  });
                }}
              >
                <button
                  type="submit"
                  aria-label="Delete schedule"
                  title="Delete"
                  disabled={isPending}
                  className="inline-flex items-center justify-center rounded border border-red-200 bg-red-50 p-2 text-red-700 hover:bg-red-100"
                >
                  <svg
                    className="h-4 w-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M3 6h18" />
                    <path d="M8 6V4h8v2" />
                    <path d="M6 6l1 16h10l1-16" />
                    <path d="M10 11v6" />
                    <path d="M14 11v6" />
                  </svg>
                </button>
              </form>
            ) : null}
            {canEditTrialMember &&
            (slot.recordType === "trial" || slot.recordType === "member") ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!window.confirm("Delete this reservation?")) {
                    return;
                  }
                  startTransition(async () => {
                    try {
                      if (slot.recordType === "trial") {
                        await deleteTrialFromGridAction(slot.id);
                      } else {
                        await deleteMemberFromGridAction(slot.id);
                      }
                      onToast?.("success", "Berhasil menghapus schedule.");
                      onClose();
                    } catch (err) {
                      onToast?.("error", humanizeScheduleError(err));
                    }
                  });
                }}
              >
                <button
                  type="submit"
                  aria-label="Delete reservation"
                  title="Delete"
                  disabled={isPending}
                  className="inline-flex items-center justify-center rounded border border-red-200 bg-red-50 p-2 text-red-700 hover:bg-red-100"
                >
                  <svg
                    className="h-4 w-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M3 6h18" />
                    <path d="M8 6V4h8v2" />
                    <path d="M6 6l1 16h10l1-16" />
                    <path d="M10 11v6" />
                    <path d="M14 11v6" />
                  </svg>
                </button>
              </form>
            ) : null}

            <button
              type="button"
              onClick={onClose}
              className="rounded p-1 text-[#a89090] hover:bg-slate-100 hover:text-[#6b4f4f]"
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
        </div>

        <div className="space-y-4 text-sm">
          {/* Customer/Member name - most important, with link to customer detail */}
          {members.length > 0 ? (
            <div>
              {slot.customerId ? (
                <Link
                  href={`/customers/${slot.customerId}`}
                  className="text-lg font-bold text-primary hover:underline"
                >
                  {members.map((p) => p.name).join(", ")}
                </Link>
              ) : (
                <div className="text-lg font-bold text-[#3a2828]">
                  {members.map((p) => p.name).join(", ")}
                </div>
              )}
            </div>
          ) : null}

          <div className="flex items-center justify-between rounded bg-[#f5f0f0] px-3 py-2">
            <span className="font-semibold text-[#4a3535]">
              {formatSlotTime(slot.startTime, slot.endTime)}
            </span>
            <span
              className="rounded px-2 py-0.5 text-[0.6875rem] font-semibold text-[#222]"
              style={{
                backgroundColor: slot.branchId
                  ? (branchColorById.get(slot.branchId) ?? "#E2E8F0")
                  : "#E2E8F0",
              }}
            >
              {slot.branchLabel ?? slot.branchCode ?? slot.branchId ?? "—"}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                Trainer
              </div>
              <div className="mt-1 text-[#4a3535]">
                {slot.trainerName ?? "Unassigned"}
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                Type
              </div>
              <div className="mt-1 text-[#4a3535]">
                {slot.slotType ?? slot.recordType}
              </div>
            </div>
          </div>

          {slot.recordType === "trial" ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                  Age
                </div>
                <div className="mt-1 text-[#4a3535]">
                  {typeof slot.age === "number" ? slot.age : "—"}
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                  Gender
                </div>
                <div className="mt-1 text-[#4a3535]">{slot.gender ?? "—"}</div>
              </div>
            </div>
          ) : null}

          {/* Quota info for group sessions */}
          {isGroupSession(slot) && slot.capacity != null ? (
            <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                Kuota Kelas
              </div>
              <div className="mt-1 flex items-center gap-2">
                <span className="text-lg font-bold text-[#3a2828]">
                  {members.length}
                </span>
                <span className="text-[#8b6b6b]">/</span>
                <span className="text-lg font-medium text-[#6b4f4f]">
                  {slot.capacity}
                </span>
                <span className="text-sm text-[#8b6b6b]">peserta</span>
                {members.length >= slot.capacity ? (
                  <span className="ml-auto rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700">
                    Penuh
                  </span>
                ) : (
                  <span className="ml-auto text-xs text-[#8b6b6b]">
                    ({slot.capacity - members.length} slot tersisa)
                  </span>
                )}
              </div>
            </div>
          ) : null}

          {slot.slotStatus ? (
            <div>
              <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                Status
              </div>
              <div className="mt-1 text-[#4a3535]">{slot.slotStatus}</div>
            </div>
          ) : null}

          {slot.recordType === "session" && canManageSessions ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                startTransition(async () => {
                  try {
                    await updateSessionStatusAction(slot.id, formData);
                    onToast?.("success", "Status berhasil disimpan.");
                    onClose();
                  } catch (err) {
                    onToast?.("error", humanizeScheduleError(err));
                  }
                });
              }}
              className="rounded border border-slate-200 bg-slate-50 px-3 py-2"
            >
              <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                Update Session Status
              </div>
              <div className="mt-2 flex items-center gap-2">
                <select
                  name="status"
                  defaultValue={normalizeSessionStatusForUi(slot.slotStatus)}
                  className="w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
                >
                  <option value="scheduled">scheduled</option>
                  <option value="done">done</option>
                  <option value="canceled">canceled</option>
                </select>
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded bg-[#390002] px-3 py-2 text-sm font-medium text-white hover:bg-[#550000]"
                >
                  Save
                </button>
              </div>
            </form>
          ) : null}

          {slot.notes ? (
            <div>
              <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                Notes
              </div>
              <div className="mt-1 rounded bg-slate-50 px-2 py-1 whitespace-pre-wrap text-[#6b4f4f]">
                {slot.notes}
              </div>
            </div>
          ) : null}

          {slot.recordType === "session" ? (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                Members ({members.length})
              </div>
              {members.length > 0 ? (
                <ul className="space-y-1">
                  {members.map((m) => (
                    <li key={m.id} className="rounded border border-slate-200 bg-slate-50 px-2 py-2">
                      <div className="flex items-center justify-between gap-2">
                        {m.customerId ? (
                          <Link
                            href={`/customers/${m.customerId}`}
                            className="text-[#4a3535] hover:underline"
                          >
                            {m.name}
                          </Link>
                        ) : (
                          <span className="text-[#4a3535]">{m.name}</span>
                        )}
                        {canManageSessions ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (!window.confirm("Remove this member?")) {
                                return;
                              }
                              startTransition(async () => {
                                try {
                                  await deleteSessionBookingAction(m.id);
                                  onToast?.("success", "Member berhasil dihapus.");
                                  onClose();
                                } catch (err) {
                                  onToast?.("error", humanizeScheduleError(err));
                                }
                              });
                            }}
                          >
                            <button
                              type="submit"
                              disabled={isPending}
                              className="text-xs text-red-600 hover:text-red-700"
                            >
                              Remove
                            </button>
                          </form>
                        ) : null}
                      </div>
                      {canManageSessions ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const formData = new FormData(e.currentTarget);
                            startTransition(async () => {
                              try {
                                await updateSessionBookingStatusAction(m.id, formData);
                                onToast?.("success", "Status member berhasil disimpan.");
                                onClose();
                              } catch (err) {
                                onToast?.("error", humanizeScheduleError(err));
                              }
                            });
                          }}
                          className="mt-2"
                        >
                          <div className="flex items-center gap-2">
                            <select
                              name="status"
                              defaultValue={effectiveSessionBookingStatus(
                                m.outcome,
                                slot.slotStatus,
                              )}
                              className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs text-[#4a3535]"
                            >
                              <option value="scheduled">scheduled</option>
                              <option value="done">done</option>
                              <option value="canceled">canceled</option>
                            </select>
                            <button
                              type="submit"
                              disabled={isPending}
                              className="rounded bg-[#390002] px-2 py-1 text-xs font-medium text-white hover:bg-[#550000]"
                            >
                              Save
                            </button>
                          </div>
                        </form>
                      ) : m.outcome ? (
                        <div className="mt-1 text-[0.6875rem] text-[#8b6b6b]">
                          {effectiveSessionBookingStatus(
                            m.outcome,
                            slot.slotStatus,
                          )}
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="text-sm text-[#8b6b6b]">No members yet.</div>
              )}

              {/* Add Member form - only for CS, not admin */}
              {canEditTrialMember ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setSessionError(null);
                    const formData = new FormData(e.currentTarget);
                    startTransition(async () => {
                      try {
                        await addBookingToSessionAction(slot.id, formData);
                        onToast?.("success", "Member berhasil ditambahkan.");
                        setSelectedMemberId("");
                      } catch (err) {
                        const msg = humanizeScheduleError(err);
                        setSessionError(msg);
                        onToast?.("error", msg);
                      }
                    });
                  }}
                  className="rounded border border-slate-200 bg-slate-50 px-3 py-2"
                >
                  <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                    Add Member
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <select
                      name="customerId"
                      value={selectedMemberId}
                      onChange={(e) => setSelectedMemberId(e.target.value)}
                      className="w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
                    >
                      <option value="">Select member…</option>
                      {eligibleMembers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.fullName}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      disabled={!selectedMemberId}
                      className="bg-primary hover:bg-primary-hover rounded px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
                    >
                      Add
                    </button>
                  </div>
                  {sessionError ? (
                    <div className="mt-2 text-xs text-red-600">
                      {sessionError}
                    </div>
                  ) : null}
                </form>
              ) : null}
            </div>
          ) : null}

          <div className="text-xs text-[#a89090]">Date: {slot.slotDate}</div>

          {/* Update Status - at the end */}
          {canEditTrialMember &&
          (slot.recordType === "trial" || slot.recordType === "member") ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                startTransition(async () => {
                  try {
                    if (slot.recordType === "trial") {
                      await updateTrialStatusFromGridAction(slot.id, formData);
                    } else {
                      await updateMemberStatusFromGridAction(slot.id, formData);
                    }
                    onToast?.("success", "Status berhasil disimpan.");
                    onClose();
                  } catch (err) {
                    onToast?.("error", humanizeScheduleError(err));
                  }
                });
              }}
              className="rounded border border-slate-200 bg-slate-50 px-3 py-2"
            >
              <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                Update Status
              </div>
              <div className="mt-2 flex items-center gap-2">
                <select
                  name="status"
                  defaultValue={slot.slotStatus ?? "scheduled"}
                  className="w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
                >
                  {slot.recordType === "trial" ? (
                    <>
                      <option value="scheduled">scheduled</option>
                      <option value="done">done</option>
                      <option value="rescheduled">rescheduled</option>
                      <option value="noShow">no show</option>
                      <option value="canceled">canceled</option>
                    </>
                  ) : (
                    <>
                      <option value="scheduled">scheduled</option>
                      <option value="done">done</option>
                      <option value="canceled">canceled</option>
                    </>
                  )}
                </select>
                <button
                  type="submit"
                  disabled={isPending}
                  className="bg-primary hover:bg-primary-hover rounded px-3 py-2 text-sm font-medium text-white"
                >
                  Save
                </button>
              </div>
            </form>
          ) : null}
        </div>

        <div className="mt-6">
          <div className="flex flex-col gap-2">
            {/* Add counseling button for trial reservations */}
            {slot.recordType === "trial" && slot.customerId ? (
              <Link
                href={{
                  pathname: `/customers/${slot.customerId}/edit`,
                  query: {
                    counselingDate: slot.slotDate,
                    ...(slot.branchId ? { branchId: slot.branchId } : {}),
                    ...(slot.trainerId ? { trainerId: slot.trainerId } : {}),
                    customerType: "trial",
                    from: "schedule",
                  },
                }}
                className="w-full rounded bg-emerald-600 px-4 py-2 text-center text-sm font-medium text-white hover:bg-emerald-700"
              >
                Fill Counseling Sheet
              </Link>
            ) : null}
            <div className="flex gap-2">
              {canEditTrialMember &&
              (slot.recordType === "trial" || slot.recordType === "member") &&
              onEdit ? (
                <button
                  type="button"
                  onClick={() => onEdit(slot)}
                  className="bg-primary hover:bg-primary-hover w-full rounded px-4 py-2 text-sm font-medium text-white"
                >
                  Edit
                </button>
              ) : null}
              <button
                type="button"
                onClick={onClose}
                className="w-full rounded bg-slate-100 px-4 py-2 text-sm font-medium text-[#4a3535] hover:bg-[#dfd6d6]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

type EditReservationModalProps = {
  open: boolean;
  slot: BookingSlot;
  onClose: () => void;
  onToast?: (kind: "success" | "error", message: string) => void;
  branches: Array<{ id: string; name: string; code: string | null; color: string }>;
  trainers: Array<{ id: string; name: string; branchId: string }>;
  members: Array<{ id: string; fullName: string; branchId: string | null }>;
  lockedBranchId?: string | null;
};

function EditReservationModal({
  open,
  slot,
  onClose,
  onToast,
  branches,
  trainers,
  members,
  lockedBranchId,
}: EditReservationModalProps) {
  const initialBranchId =
    slot.branchId ?? lockedBranchId ?? branches[0]?.id ?? "";
  const [branchId, setBranchId] = useState(initialBranchId);
  const [trainerId, setTrainerId] = useState(slot.trainerId ?? "");
  const [date, setDate] = useState(slot.slotDate);
  const [startTime, setStartTime] = useState(slot.startTime);
  const [endTime, setEndTime] = useState(() =>
    slot.endTime && slot.endTime.trim()
      ? slot.endTime
      : addMinutesToHHMM(slot.startTime, 60),
  );
  const [notes, setNotes] = useState(slot.notes ?? "");

  const [trialType, setTrialType] = useState<"free" | "paid">(
    slot.trialType === "paid" ? "paid" : "free",
  );
  const [trialStatus, setTrialStatus] = useState(
    slot.slotStatus ?? "scheduled",
  );
  const [trialAge, setTrialAge] = useState(
    typeof slot.age === "number" ? String(slot.age) : "",
  );
  const [trialGender, setTrialGender] = useState(slot.gender ?? "");
  const [trialWhyBooking, setTrialWhyBooking] = useState(slot.whyBooking ?? "");
  const [trialName, setTrialName] = useState(() => {
    if (slot.recordType !== "trial") return "";
    return (
      slot.participants.find((p) => p.role === "MEMBER")?.name ?? ""
    ).trim();
  });
  const [trialWhatsapp, setTrialWhatsapp] = useState(slot.whatsapp ?? "");
  const [bookingDate, setBookingDate] = useState(slot.slotDate);

  const [customerId, setCustomerId] = useState(slot.customerId ?? "");

  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Use selected branch ID directly for filtering (no normalization)
  const matchingBranchIds = useMemo(() => {
    return new Set([branchId]);
  }, [branchId]);

  const filteredTrainers = useMemo(
    () => trainers.filter((t) => matchingBranchIds.has(t.branchId)),
    [trainers, matchingBranchIds],
  );

  const filteredMembers = useMemo(() => {
    // Filter members by matching branch IDs - show members from selected branch
    // Also include members without branchId (they can be assigned to any branch)
    return members.filter(
      (m) => !m.branchId || matchingBranchIds.has(m.branchId),
    );
  }, [members, matchingBranchIds]);

  const startTimeOptions = useMemo(() => {
    const base = TIME_SLOTS.slice(0, Math.max(0, TIME_SLOTS.length - 1));
    return base.includes(startTime) ? base : [startTime, ...base];
  }, [startTime]);

  const endTimeOptions = useMemo(() => {
    const startIndex = TIME_SLOTS.indexOf(startTime);
    const base = startIndex >= 0 ? TIME_SLOTS.slice(startIndex + 1) : [];
    return base.includes(endTime) ? base : endTime ? [endTime, ...base] : base;
  }, [endTime, startTime]);

  const effectiveEndTime = useMemo(() => {
    if (slot.recordType !== "member") return addMinutesToHHMM(startTime, 60);
    if (endTimeOptions.includes(endTime)) return endTime;
    const defaultEnd60 = addMinutesToHHMM(startTime, 60);
    if (endTimeOptions.includes(defaultEnd60)) return defaultEnd60;
    return endTimeOptions[0] ?? addMinutesToHHMM(startTime, 30);
  }, [endTime, endTimeOptions, slot.recordType, startTime]);

  const branchSelectOptions = useMemo(() => {
    return branches
      .map((b) => ({
        id: b.id,
        label: displayBranchCode(b.code ?? b.name),
      }))
      .filter((b) => b.label && b.label !== "—")
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [branches]);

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
          <h3 className="text-lg font-semibold text-[#3a2828]">Edit</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#a89090] hover:bg-slate-100 hover:text-[#6b4f4f]"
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
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            const formData = new FormData(e.currentTarget);
            startTransition(async () => {
              try {
                if (slot.recordType === "trial") {
                  await updateTrialFromGridAction(slot.id, formData);
                } else {
                  await updateMemberFromGridAction(slot.id, formData);
                }
                onToast?.("success", "Berhasil menyimpan schedule.");
                onClose();
              } catch (err) {
                const msg = humanizeScheduleError(err);
                setError(msg);
                onToast?.("error", msg);
              }
            });
          }}
          className="space-y-4"
        >
          {error ? (
            <div className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </div>
          ) : null}
          <input type="hidden" name="branchId" value={branchId} />
          <input type="hidden" name="trainerId" value={trainerId} />
          <input
            type="hidden"
            name="endTime"
            value={
              slot.recordType === "member"
                ? effectiveEndTime
                : addMinutesToHHMM(startTime, 60)
            }
          />

          <div className="grid grid-cols-3 gap-3">
            <label className="block">
              <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                Date
              </div>
              <input
                name={slot.recordType === "trial" ? "trialDate" : "date"}
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
              />
            </label>
            <label className="block">
              <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                Start Time
              </div>
              <select
                name={slot.recordType === "trial" ? "trialTime" : "startTime"}
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
              >
                {startTimeOptions.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>

            {slot.recordType === "member" ? (
              <label className="block">
                <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                  End Time
                </div>
                <select
                  value={effectiveEndTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
                >
                  {endTimeOptions.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <div />
            )}
            <div>
              <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                Type
              </div>
              <div className="mt-1 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-[#4a3535]">
                {slot.recordType}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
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
                  if (
                    slot.recordType === "member" &&
                    !members.some(
                      (m) => m.id === customerId && (m.branchId ?? "") === next,
                    )
                  )
                    setCustomerId("");
                }}
                disabled={Boolean(lockedBranchId)}
                className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535] disabled:bg-slate-50"
              >
                {branchSelectOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                Trainer
              </div>
              <select
                value={trainerId}
                onChange={(e) => setTrainerId(e.target.value)}
                className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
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

          {slot.recordType === "member" ? (
            <label className="block">
              <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                Member
              </div>
              <select
                name="customerId"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
              >
                <option value="">Select member…</option>
                {filteredMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                    Booking Date
                  </div>
                  <input
                    name="bookingDate"
                    type="date"
                    value={bookingDate}
                    onChange={(e) => setBookingDate(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
                  />
                </label>
                <label className="block">
                  <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                    F / P
                  </div>
                  <select
                    name="trialType"
                    value={trialType}
                    onChange={(e) =>
                      setTrialType(e.target.value as "free" | "paid")
                    }
                    className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
                  >
                    <option value="free">Free</option>
                    <option value="paid">Paid</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                    Whatsapp
                  </div>
                  <input
                    name="whatsapp"
                    value={trialWhatsapp}
                    onChange={(e) => setTrialWhatsapp(e.target.value)}
                    placeholder="08xxxx"
                    className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
                  />
                </label>
                <label className="block">
                  <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                    Name
                  </div>
                  <input
                    name="fullName"
                    value={trialName}
                    onChange={(e) => setTrialName(e.target.value)}
                    placeholder="Nama"
                    className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                    Age
                  </div>
                  <input
                    name="age"
                    inputMode="numeric"
                    value={trialAge}
                    onChange={(e) => setTrialAge(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
                  />
                </label>
                <label className="block">
                  <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                    Gender
                  </div>
                  <select
                    name="gender"
                    value={trialGender}
                    onChange={(e) => setTrialGender(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
                  >
                    <option value="">—</option>
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                    Inquiry
                  </div>
                  <select
                    name="whyBooking"
                    value={trialWhyBooking}
                    onChange={(e) => setTrialWhyBooking(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
                  >
                    <option value="">—</option>
                    {trialWhyBooking &&
                    ![
                      "WhatsApp",
                      "Instagram",
                      "Telphone",
                      "Walk In",
                      "Other",
                    ].includes(trialWhyBooking) ? (
                      <option value={trialWhyBooking}>{trialWhyBooking} (legacy)</option>
                    ) : null}
                    <option value="WhatsApp">Whatsapp</option>
                    <option value="Instagram">Instagram</option>
                    <option value="Telphone">Telphone</option>
                    <option value="Walk In">Walk In</option>
                    <option value="Other">Other</option>
                  </select>
                </label>
                <label className="block">
                  <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
                    Status
                  </div>
                  <select
                    name="status"
                    value={trialStatus}
                    onChange={(e) => setTrialStatus(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
                  >
                    <option value="scheduled">Scheduled</option>
                    <option value="done">Done</option>
                    <option value="noShow">No Show</option>
                    <option value="canceled">Canceled</option>
                    <option value="rescheduled">Rescheduled</option>
                  </select>
                </label>
              </div>
            </>
          )}

          <label className="block">
            <div className="text-xs font-semibold text-[#8b6b6b] uppercase">
              Notes
            </div>
            <textarea
              name="notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              className="mt-1 w-full rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535]"
            />
          </label>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isPending}
              className="rounded border border-slate-200 bg-white px-3 py-2 text-sm text-[#4a3535] hover:bg-[#f5f0f0]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="bg-primary hover:bg-primary-hover rounded px-3 py-2 text-sm font-medium text-white"
            >
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function ScheduleGridView({
  locale,
  days,
  activeBranchLabel,
  activeTrainerId,
  branches,
  trainers,
  members,
  lockedBranchId,
  canEditStatus,
  canEditTrialMember,
  canManageSessions,
  canCreateGroupSession,
  groupSessionOnly,
  groupClassOptions,
  groupClassDefaultCapacityByName,
  groupEligibilityByCustomer,
  defaultBranchId,
  defaultTrainerId,
  createRequested,
  defaultDraftDateIso,
}: ScheduleGridViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [selectedSlot, setSelectedSlot] = useState<BookingSlot | null>(null);
  const [editingSlot, setEditingSlot] = useState<BookingSlot | null>(null);
  const [collapsedDays, setCollapsedDays] = useState<Set<string>>(new Set());

  const [toast, setToast] = useState<ToastState | null>(null);
  const showToast = useCallback((kind: "success" | "error", message: string) => {
    setToast({ id: Date.now(), kind, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const ttl = toast.kind === "success" ? 2500 : 4500;
    const id = window.setTimeout(() => setToast(null), ttl);
    return () => window.clearTimeout(id);
  }, [toast]);

  const toggleDayCollapse = useCallback((dateKey: string) => {
    setCollapsedDays((prev) => {
      const next = new Set(prev);
      if (next.has(dateKey)) {
        next.delete(dateKey);
      } else {
        next.add(dateKey);
      }
      return next;
    });
  }, []);

  const branchColorById = useMemo(() => {
    const isHex = (value: string) => /^#[0-9A-F]{6}$/i.test(value);
    const DEFAULT_COLOR = "#E2E8F0";

    return new Map(
      branches.map((b) => {
        const stored = String(b.color ?? "").trim();
        const storedHex = stored && isHex(stored) ? stored.toUpperCase() : null;
        // Use stored color if valid and not the default gray
        const effective = storedHex && storedHex !== "#E5E7EB" ? storedHex : DEFAULT_COLOR;
        return [b.id, effective] as const;
      }),
    );
  }, [branches]);

  const computeDefaultDraft = useCallback((): DraftReservation => {
    const date = days[0]?.date ?? defaultDraftDateIso;
    const startTime = TIME_SLOTS.includes("10:00") ? "10:00" : TIME_SLOTS[0];
    const defaultEnd = addMinutesToHHMM(startTime, 60);
    const startIndex = TIME_SLOTS.indexOf(startTime);
    const endOptions = startIndex >= 0 ? TIME_SLOTS.slice(startIndex + 1) : [];
    const endTime = endOptions.includes(defaultEnd)
      ? defaultEnd
      : (endOptions[0] ?? addMinutesToHHMM(startTime, 30));

    const branchId = lockedBranchId ?? defaultBranchId ?? branches[0]?.id ?? "";
    const trainerId =
      defaultTrainerId && trainers.some((t) => t.id === defaultTrainerId)
        ? defaultTrainerId
        : "";

    return {
      date,
      startTime,
      endTime,
      branchId,
      trainerId,
    };
  }, [
    branches,
    days,
    defaultBranchId,
    defaultDraftDateIso,
    defaultTrainerId,
    lockedBranchId,
    trainers,
  ]);

  const [draft, setDraft] = useState<DraftReservation | null>(null);
  const [dismissedAutoCreate, setDismissedAutoCreate] = useState(false);

  const autoDraft = useMemo(
    () =>
      createRequested && !dismissedAutoCreate ? computeDefaultDraft() : null,
    [computeDefaultDraft, createRequested, dismissedAutoCreate],
  );

  const activeDraft = draft ?? autoDraft;

  /** Build rows for every day (even when empty), then place slots into them. */
  const rowsByDate = useMemo(() => {
    const branchById = new Map(branches.map((b) => [b.id, b]));
    const map = new Map<string, TrainerRow[]>();

    const visibleBranchIds = new Set<string>();
    for (const tr of trainers) visibleBranchIds.add(tr.branchId);
    for (const day of days) {
      for (const slot of day.slots) {
        if (slot.branchId) visibleBranchIds.add(slot.branchId);
      }
    }
    if (lockedBranchId) visibleBranchIds.add(lockedBranchId);
    if (defaultBranchId) visibleBranchIds.add(defaultBranchId);

    const visibleBranches = branches.filter((b) => visibleBranchIds.has(b.id));

    const fallbackBranchId =
      lockedBranchId ?? defaultBranchId ?? visibleBranches[0]?.id ?? branches[0]?.id ?? "";
    const fallbackBranch = fallbackBranchId
      ? branchById.get(fallbackBranchId)
      : null;
    const fallbackBranchCode = displayBranchCode(
      fallbackBranch?.code ?? fallbackBranch?.name,
    );

    // Base rows: each day includes all trainers (filtered) + Unassigned
    for (const day of days) {
      const rows: TrainerRow[] = [];

      for (const tr of trainers) {
        if (activeTrainerId && tr.id !== activeTrainerId) continue;
        const b = branchById.get(tr.branchId);
        const branchCode = displayBranchCode(b?.code ?? b?.name);
        if (activeBranchLabel && activeBranchLabel !== branchCode) continue;
        rows.push({
          trainerName: tr.name,
          trainerId: tr.id,
          branchId: tr.branchId,
          branch: branchCode,
          date: day.date,
          slots: new Map<number, ProcessedSlot>(),
        });
      }

      const branchesWithRows = new Set(
        rows.map((r) => r.branchId).filter(Boolean),
      );

      // Ensure visible branches without trainers still show an Unassigned row.
      // When filtering to a specific trainer, don't add extra branch lanes.
      if (!activeTrainerId) {
        for (const branch of visibleBranches) {
          const branchCode = displayBranchCode(branch.code ?? branch.name);
          if (activeBranchLabel && activeBranchLabel !== branchCode) continue;
          if (!branchesWithRows.has(branch.id)) {
            rows.push({
              trainerName: "Unassigned",
              trainerId: null,
              branchId: branch.id,
              branch: branchCode,
              date: day.date,
              slots: new Map<number, ProcessedSlot>(),
            });
          }
        }
      }

      // Keep a single Unassigned lane for the fallback branch when trainers exist.
      const hasTrainers = rows.some((r) => Boolean(r.trainerId));
      const hasFallbackUnassigned = rows.some(
        (r) => r.trainerId === null && r.branchId === fallbackBranchId,
      );
      if (
        !activeTrainerId &&
        hasTrainers &&
        (!activeBranchLabel || activeBranchLabel === fallbackBranchCode) &&
        !hasFallbackUnassigned
      ) {
        rows.unshift({
          trainerName: "Unassigned",
          trainerId: null,
          branchId: fallbackBranchId || null,
          branch: fallbackBranchCode,
          date: day.date,
          slots: new Map<number, ProcessedSlot>(),
        });
      }

      map.set(day.date, rows);
    }

    // Place slots
    for (const day of days) {
      const rows = map.get(day.date) ?? [];
      const byTrainerKey = new Map<string, TrainerRow>();

        const toTrainerKey = (trainerId: string | null, branchId: string | null) =>
          trainerId ? `t:${trainerId}` : `u:${branchId ?? "__none__"}`;

      for (const r of rows) {
          byTrainerKey.set(toTrainerKey(r.trainerId, r.branchId), r);
      }

      for (const slot of day.slots) {
        const branchCode = displayBranchCode(
          slot.branchCode ?? slot.branchLabel ?? "Unknown",
        );
        if (activeBranchLabel && activeBranchLabel !== branchCode) continue;

        const trainerName = slot.trainerName ?? "Unassigned";
        const trainerId = slot.trainerId ?? null;
        const trainerKey = toTrainerKey(trainerId, slot.branchId ?? null);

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

        let row = byTrainerKey.get(trainerKey);
        if (!row) {
          row = {
            trainerName,
            trainerId,
            branchId: slot.branchId ?? null,
            branch: branchCode,
            date: day.date,
            slots: new Map<number, ProcessedSlot>(),
          };
          rows.push(row);
          byTrainerKey.set(trainerKey, row);
        }

        row.slots.set(processedSlot.startIndex, processedSlot);
      }

      rows.sort((a, b) => {
        const branchCompare = a.branch.localeCompare(b.branch);
        if (branchCompare !== 0) return branchCompare;
        if (a.trainerId === null && b.trainerId !== null) return -1;
        if (a.trainerId !== null && b.trainerId === null) return 1;
        return a.trainerName.localeCompare(b.trainerName);
      });

      map.set(day.date, rows);
    }

    return map;
  }, [
    activeBranchLabel,
    activeTrainerId,
    branches,
    days,
    defaultBranchId,
    lockedBranchId,
    trainers,
  ]);

  /** Track which columns to skip due to colspan */
  const getRenderedCells = useCallback((row: TrainerRow) => {
    const cells: (ProcessedSlot | "skip" | null)[] = [];
    let skipUntil = -1;

    // Only render columns up to 19:30 (DISPLAY_TIME_SLOTS)
    for (let i = 0; i < DISPLAY_TIME_SLOTS.length; i++) {
      if (i < skipUntil) {
        cells.push("skip");
        continue;
      }

      const slot = row.slots.get(i);
      if (slot) {
        // Clamp span so it doesn't exceed the display grid
        const clampedSpan = Math.min(slot.span, DISPLAY_TIME_SLOTS.length - i);
        cells.push({ ...slot, span: clampedSpan });
        skipUntil = i + clampedSpan;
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
  const handleEditSlot = useCallback((slot: BookingSlot) => {
    setSelectedSlot(null);
    setEditingSlot(slot);
  }, []);
  const handleCloseEdit = useCallback(() => setEditingSlot(null), []);
  const handleCloseCreate = useCallback(() => {
    if (draft) setDraft(null);
    else setDismissedAutoCreate(true);

    if (!createRequested) return;

    const params = new URLSearchParams(searchParams?.toString() ?? "");
    params.delete("create");
    const qs = params.toString();
    router.replace(qs ? `?${qs}` : "?", { scroll: false });
  }, [createRequested, draft, router, searchParams]);

  const handleEmptyCellClick = useCallback(
    (row: TrainerRow, startTime: string) => {
      const defaultEnd = addMinutesToHHMM(startTime, 60);
      const startIndex = TIME_SLOTS.indexOf(startTime);
      const endOptions =
        startIndex >= 0 ? TIME_SLOTS.slice(startIndex + 1) : [];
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

  if (rowsByDate.size === 0) {
    return (
      <div className="rounded border border-slate-200 bg-slate-50 p-8 text-center text-sm text-[#8b6b6b]">
        No days to display.
      </div>
    );
  }

  return (
    <>
      {toast ? (
        <div className="fixed right-4 top-4 z-[60] w-full max-w-sm">
          <div
            className={
              toast.kind === "success"
                ? "rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-900 shadow"
                : "rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-900 shadow"
            }
          >
            <div className="flex items-start gap-3">
              <div className="text-sm font-medium leading-snug">{toast.message}</div>
              <button
                type="button"
                className="ml-auto text-[#a89090] hover:text-[#6b4f4f]"
                onClick={() => setToast(null)}
                aria-label="Close"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <div className="overflow-hidden rounded-xl border shadow-sm" style={{ background: "var(--background)", borderColor: "var(--color-border)" }}>
        <table className="w-full table-fixed border-collapse text-[0.625rem] sm:text-[0.6875rem]" style={{ color: "var(--foreground)" }}>
          <thead>
            <tr style={{ background: "var(--color-table-header)" }}>
              <th className="sticky left-0 top-0 z-30 w-[96px] min-w-[96px] border-r border-b px-2 py-1.5 text-left font-semibold" style={{ background: "var(--color-table-header)", borderColor: "var(--color-border)", color: "var(--color-table-header-foreground)" }}>
                Trainer
              </th>
              {DISPLAY_TIME_SLOTS.map((time) => (
                <th
                  key={time}
                  className="sticky top-0 z-20 w-[36px] min-w-[36px] border-r border-b px-0.5 py-1.5 text-center font-medium"
                  style={{ background: "var(--color-table-header)", borderColor: "var(--color-border)", color: "var(--color-table-header-foreground)" }}
                >
                  {time}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from(rowsByDate.entries()).map(([dateKey, rows]) => {
              const dateDisplay = formatDateDisplay(locale, dateKey);
              // Collect unique branches with their IDs for coloring
              const branchMap = new Map<string, string | null>();
              for (const r of rows) {
                if (r.branch && r.branch !== "—" && !branchMap.has(r.branch)) {
                  branchMap.set(r.branch, r.branchId);
                }
              }
              const branchEntries = Array.from(branchMap.entries()).sort((a, b) =>
                a[0].localeCompare(b[0]),
              );

              const isCollapsed = collapsedDays.has(dateKey);

              return (
                <Fragment key={dateKey}>
                  {/* Date header row - clickable to collapse/expand */}
                  <tr
                    className="cursor-pointer transition-colors"
                    style={{ background: "var(--color-table-header)" }}
                    onClick={() => toggleDayCollapse(dateKey)}
                  >
                    <td
                      colSpan={DISPLAY_TIME_SLOTS.length + 1}
                      className="border-b px-3 py-2 text-xs font-bold"
                      style={{ borderColor: "var(--color-border)", color: "var(--color-table-header-foreground)" }}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <svg
                          className={`h-3.5 w-3.5 transition-transform ${isCollapsed ? "" : "rotate-90"}`}
                          style={{ color: "var(--color-table-header-foreground)", opacity: 0.7 }}
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth={2}
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                        </svg>
                        <span>{dateDisplay}</span>
                        <span className="text-[0.5625rem] font-normal" style={{ color: "var(--color-table-header-foreground)", opacity: 0.7 }}>
                          ({rows.length} trainer{rows.length === 1 ? "" : "s"})
                        </span>
                        {branchEntries.length ? (
                          <span className="flex flex-wrap items-center gap-1">
                            {branchEntries.map(([code, bId]) => (
                              <span
                                key={code}
                                className="rounded px-1.5 py-0.5 text-[0.5625rem] font-semibold text-[#390002]"
                                style={{
                                  backgroundColor: bId
                                    ? (branchColorById.get(bId) ?? "#E2E8F0")
                                    : "#E2E8F0",
                                }}
                              >
                                {code}
                              </span>
                            ))}
                          </span>
                        ) : null}
                      </div>
                    </td>
                  </tr>

                  {/* Trainer rows for this date (hidden when collapsed) */}
                  {!isCollapsed && rows.map((row, rowIndex) => {
                    const cells = getRenderedCells(row);

                    return (
                      <tr
                        key={`${row.branch}-${row.date}-${row.trainerName}-${row.trainerId}`}
                        style={{ background: rowIndex % 2 === 0 ? "var(--background)" : "var(--background-muted)" }}
                      >
                        <td
                          className="sticky left-0 z-10 w-[96px] min-w-[96px] border-r border-b px-2 py-1"
                          style={{ background: "inherit", borderColor: "var(--color-border)" }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="truncate font-medium"
                              title={row.trainerName}
                              style={{ color: "var(--foreground)" }}
                            >
                              {row.trainerName}
                            </span>
                            <span
                              className="rounded px-1.5 py-0.5 text-[0.5625rem] font-semibold text-[#390002]"
                              style={{
                                backgroundColor: row.branchId
                                  ? (branchColorById.get(row.branchId) ?? "#E2E8F0")
                                  : "#E2E8F0",
                              }}
                            >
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
                                className="border-r border-b p-0"
                                style={{ background: "var(--background)", borderColor: "var(--color-border)" }}
                              >
                                {canManageSessions ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleEmptyCellClick(
                                        row,
                                        DISPLAY_TIME_SLOTS[cellIndex],
                                      )
                                    }
                                    className="h-full w-full px-1 py-2 text-[0.625rem] text-transparent focus:ring-1 focus:ring-blue-400 focus:outline-none focus:ring-inset"
                                    style={{ color: "transparent" }}
                                    onMouseEnter={(e) => {
                                      e.currentTarget.style.background = "var(--background-muted)";
                                      e.currentTarget.style.color = "var(--foreground-muted)";
                                    }}
                                    onMouseLeave={(e) => {
                                      e.currentTarget.style.background = "transparent";
                                      e.currentTarget.style.color = "transparent";
                                    }}
                                    title="Create"
                                  >
                                    +
                                  </button>
                                ) : (
                                  <div className="h-full w-full px-1 py-2" />
                                )}
                              </td>
                            );
                          }

                          // Slot with data
                          const bgColor = getSlotBgColor(
                            cell.slot,
                            cell.isDone,
                            branchColorById,
                          );
                          const memberText = isGroupSession(cell.slot)
                            ? cell.slot.slotType ?? "Group Class"
                            : cell.memberNames.length > 0
                              ? cell.memberNames.join(", ")
                              : "—";
                          const groupSession = isGroupSession(cell.slot);
                          const typeLabel = groupSession
                            ? "G"
                            : cell.slot.recordType === "trial"
                              ? "T"
                              : cell.slot.recordType === "session"
                                ? "S"
                                : "M";
                          const typeColorClass = groupSession
                            ? "bg-purple-500"
                            : cell.slot.recordType === "trial"
                              ? "bg-orange-500"
                              : cell.slot.recordType === "session"
                                ? "bg-slate-500"
                                : "bg-[#B11226]";

                          return (
                            <td
                              key={cellIndex}
                              colSpan={cell.span}
                              className="border-r border-b p-0"
                              style={{ backgroundColor: bgColor, borderColor: "var(--color-border)" }}
                            >
                              <button
                                type="button"
                                onClick={() => handleSlotClick(cell.slot)}
                                className="h-full w-full px-1 py-0.5 text-left hover:brightness-95 focus:ring-1 focus:ring-blue-400 focus:outline-none focus:ring-inset"
                                title={`${cell.slot.recordType.toUpperCase()}: ${memberText}`}
                              >
                                <div className="flex items-start gap-1">
                                  <span
                                    className={`${typeColorClass} mt-0.5 flex h-3 w-3 flex-shrink-0 items-center justify-center rounded text-[0.5rem] font-bold text-white`}
                                  >
                                    {typeLabel}
                                  </span>
                                  <div className="min-w-0 flex-1 overflow-hidden">
                                    <div className="overflow-hidden text-[0.625rem] leading-tight font-medium text-ellipsis whitespace-nowrap text-[#3a2828]">
                                      {memberText}
                                    </div>
                                    {cell.slot.slotStatus && (
                                      <div className="overflow-hidden text-ellipsis whitespace-nowrap text-[0.5625rem] text-[#8b6b6b]">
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
        onEdit={handleEditSlot}
        canEditStatus={canEditStatus}
        canEditTrialMember={canEditTrialMember}
        canManageSessions={canManageSessions}
        onToast={showToast}
        members={members}
        groupEligibilityByCustomer={groupEligibilityByCustomer}
        branchColorById={branchColorById}
      />

      {editingSlot ? (
        <EditReservationModal
          open={Boolean(editingSlot)}
          slot={editingSlot}
          onClose={handleCloseEdit}
          onToast={showToast}
          branches={branches}
          trainers={trainers}
          members={members}
          lockedBranchId={lockedBranchId}
        />
      ) : null}

      {activeDraft ? (
        <CreateReservationModal
          key={`${activeDraft.branchId}::${activeDraft.date}::${activeDraft.startTime}`}
          open={Boolean(activeDraft)}
          draft={activeDraft}
          onClose={handleCloseCreate}
          onToast={showToast}
          branches={branches}
          trainers={trainers}
          members={members}
          lockedBranchId={lockedBranchId}
          canCreateGroupSession={canCreateGroupSession}
          groupSessionOnly={groupSessionOnly}
          groupClassOptions={groupClassOptions ?? []}
          groupClassDefaultCapacityByName={groupClassDefaultCapacityByName}
        />
      ) : null}
    </>
  );
}
