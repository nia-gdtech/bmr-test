import type { ScheduleManagerStaffTotals, ScheduleManagerTrainerTotals } from '../../types/api';

export const formatDateTime = (value: string, locale: string) =>
  new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

export const formatDate = (value?: string, locale?: string) => {
  if (!value) {
    return '—';
  }

  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(value));
  } catch {
    return value;
  }
};

export const formatInputDate = (value: Date) => {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const formatSlotTime = (start?: string | null, end?: string | null) => {
  const normalize = (input?: string | null) => {
    if (!input) {
      return '';
    }

    const trimmed = input.trim();
    if (trimmed.length >= 5) {
      return trimmed.slice(0, 5);
    }

    return trimmed;
  };

  const startLabel = normalize(start);
  const endLabel = normalize(end);

  if (startLabel && endLabel) {
    return `${startLabel} - ${endLabel}`;
  }

  if (startLabel) {
    return startLabel;
  }

  return '—';
};

export type ScheduleTotalsSummary = {
  trainerCount: number;
  freeTrialCount: number;
  paidTrialCount: number;
  paidSessionCount: number;
  groupClassCount: number;
  totalSessions: number;
};

export const computeTrainerTotalsSummary = (
  rows: ScheduleManagerTrainerTotals[],
): ScheduleTotalsSummary | null => {
  if (rows.length === 0) {
    return null;
  }

  const summary: ScheduleTotalsSummary = {
    trainerCount: 0,
    freeTrialCount: 0,
    paidTrialCount: 0,
    paidSessionCount: 0,
    groupClassCount: 0,
    totalSessions: 0,
  };

  const trainerKeys = new Set<string>();

  for (const row of rows) {
    const trainerKey = `${row.branch ?? 'no-branch'}::${(row.trainerName ?? 'unassigned').trim()}`.toLowerCase();
    trainerKeys.add(trainerKey);
    summary.freeTrialCount += row.freeTrialCount;
    summary.paidTrialCount += row.paidTrialCount;
    summary.paidSessionCount += row.paidSessionCount;
    summary.groupClassCount += row.groupClassCount;
    summary.totalSessions += row.totalSessions;
  }

  summary.trainerCount = trainerKeys.size;

  return summary;
};

export type ScheduleStaffTotalsSummary = {
  staffCount: number;
  slotsSupported: number;
  coverageHours: number;
  trialTouchpoints: number;
  memberTouchpoints: number;
};

export const computeStaffTotalsSummary = (
  rows: ScheduleManagerStaffTotals[],
): ScheduleStaffTotalsSummary | null => {
  if (!rows || rows.length === 0) {
    return null;
  }

  const summary: ScheduleStaffTotalsSummary = {
    staffCount: 0,
    slotsSupported: 0,
    coverageHours: 0,
    trialTouchpoints: 0,
    memberTouchpoints: 0,
  };

  const staffKeys = new Set<string>();

  for (const row of rows) {
    const normalizedKey = [row.staffProfileId, row.email, row.displayName]
      .filter((segment): segment is string => Boolean(segment && segment.trim().length > 0))
      .map((segment) => segment.trim().toLowerCase())
      .join('::');

    const key = normalizedKey || `staff-${staffKeys.size}`;
    staffKeys.add(key);

    summary.slotsSupported += row.slotsSupported;
    summary.coverageHours += row.coverageHours;
    summary.trialTouchpoints += row.trialTouchpoints;
    summary.memberTouchpoints += row.memberTouchpoints;
  }

  summary.staffCount = staffKeys.size;

  return summary;
};
