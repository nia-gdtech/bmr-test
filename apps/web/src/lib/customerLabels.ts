/**
 * Shared customer status labels used across the application.
 * Centralized here to ensure consistency.
 */

export const GLOBAL_STATUS_LABELS = {
  trialFree: "Trial Free",
  trialPaid: "Trial Paid",
  memberActive: "Member Active",
  memberInactive: "Member Inactive",
} as const;

export type GlobalStatusKey = keyof typeof GLOBAL_STATUS_LABELS;

export function getGlobalStatusLabel(status: string | null | undefined): string {
  if (!status) return "—";
  return GLOBAL_STATUS_LABELS[status as GlobalStatusKey] ?? status;
}

/**
 * Reservation/booking status labels
 */
export const RESERVATION_STATUS_LABELS = {
  scheduled: "Scheduled",
  done: "Done",
  noShow: "No Show",
  canceled: "Canceled",
  rescheduled: "Rescheduled",
} as const;

export type ReservationStatusKey = keyof typeof RESERVATION_STATUS_LABELS;

export function getReservationStatusLabel(status: string | null | undefined): string {
  if (!status) return "—";
  return RESERVATION_STATUS_LABELS[status as ReservationStatusKey] ?? status;
}

/**
 * Attendance status labels
 */
export const ATTENDANCE_STATUS_LABELS = {
  registered: "Registered",
  attended: "Attended",
  noShow: "No Show",
  late: "Late",
  canceled: "Canceled",
} as const;

export type AttendanceStatusKey = keyof typeof ATTENDANCE_STATUS_LABELS;

export function getAttendanceStatusLabel(status: string | null | undefined): string {
  if (!status) return "—";
  return ATTENDANCE_STATUS_LABELS[status as AttendanceStatusKey] ?? status;
}

/**
 * Membership status labels
 */
export const MEMBERSHIP_STATUS_LABELS = {
  active: "Active",
  inactive: "Inactive",
  withdrawn: "Withdrawn",
  notRenewed: "Not Renewed",
} as const;

export type MembershipStatusKey = keyof typeof MEMBERSHIP_STATUS_LABELS;

export function getMembershipStatusLabel(status: string | null | undefined): string {
  if (!status) return "—";
  return MEMBERSHIP_STATUS_LABELS[status as MembershipStatusKey] ?? status;
}

/**
 * Pass status labels
 */
export const PASS_STATUS_LABELS = {
  active: "Active",
  exhausted: "Exhausted",
  expired: "Expired",
} as const;

export type PassStatusKey = keyof typeof PASS_STATUS_LABELS;

export function getPassStatusLabel(status: string | null | undefined): string {
  if (!status) return "—";
  return PASS_STATUS_LABELS[status as PassStatusKey] ?? status;
}
