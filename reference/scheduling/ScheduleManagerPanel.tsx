import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { SectionCard } from '../../components/SectionCard';
import { LoadingState } from '../../components/LoadingState';
import { EmptyState } from '../../components/EmptyState';
import { api, extractApiError } from '../../lib/api';
import { compareBranchLabels } from '../../lib/branch';
import { useResponsiveGridColumns } from '../../lib/gridColumns';
import type { ScheduleManagerSnapshot } from '../../types/api';
import {
  computeStaffTotalsSummary,
  computeTrainerTotalsSummary,
  formatDate,
  formatDateTime,
  formatInputDate,
} from './utils';
import { usePrimarySchoolId } from '../../store/organization';
import { ScheduleGridView } from './ScheduleGridView';

const STALE_TIME_MS = 60_000;

type ScheduleManagerFilters = {
  schoolId?: string;
  branch?: string;
  weekStart?: string;
  month?: string;
  perspective?: 'trainer' | 'staff';
};

type ScheduleManagerPanelVariant = 'default' | 'customer-service' | 'staff';

type ScheduleManagerPanelProps = {
  translationBase: string;
  title?: string;
  description?: string;
  queryKeyPrefix?: (string | number)[];
  variant?: ScheduleManagerPanelVariant;
  showTrainerSummaries?: boolean;
  actions?: ReactNode;
};

type MonthBounds = {
  start: Date;
  end: Date;
  fallback: Date;
};

const sanitizeFilters = (filters: ScheduleManagerFilters) =>
  Object.fromEntries(
    Object.entries(filters).filter(([, value]) => value !== undefined && value !== null && value !== ''),
  );

const fetchScheduleManagerSnapshot = async (filters: ScheduleManagerFilters): Promise<ScheduleManagerSnapshot> => {
  const params = sanitizeFilters(filters);
  return api.get<ScheduleManagerSnapshot>('/scheduling/schedule-manager', { params });
};

export const ScheduleManagerPanel = ({
  translationBase,
  title,
  description,
  queryKeyPrefix = ['schedule-manager', 'panel'],
  variant = 'default',
  showTrainerSummaries,
  actions,
}: ScheduleManagerPanelProps) => {
  const { t, i18n } = useTranslation();
  const { gridColumnsClass } = useResponsiveGridColumns();
  const selectedSchoolId = usePrimarySchoolId();
  const [branchFilter, setBranchFilter] = useState<'all' | string>('all');
  const [weekStart, setWeekStart] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [slotTypeFilter, setSlotTypeFilter] = useState<'all' | string>('all');
  const schoolFilterKey = selectedSchoolId ?? '__all-schools__';

  const filters = useMemo<ScheduleManagerFilters>(
    () => ({
      schoolId: selectedSchoolId ?? undefined,
      branch: branchFilter === 'all' ? undefined : branchFilter,
      weekStart: weekStart ?? undefined,
      month: month ?? undefined,
      perspective: variant === 'staff' ? 'staff' : undefined,
    }),
    [selectedSchoolId, branchFilter, weekStart, month, variant],
  );

  const scheduleManagerQuery = useQuery<ScheduleManagerSnapshot>({
    queryKey: [...queryKeyPrefix, schoolFilterKey, filters],
    queryFn: () => fetchScheduleManagerSnapshot(filters),
    staleTime: STALE_TIME_MS,
  });

  const scheduleSnapshot = scheduleManagerQuery.data;
  const isRefetching = scheduleManagerQuery.isFetching && !scheduleManagerQuery.isLoading;
  const scheduleErrorMessage = scheduleManagerQuery.isError ? extractApiError(scheduleManagerQuery.error) : null;

  const scheduleWeekLabel = useMemo(() => {
    if (!scheduleSnapshot) {
      return '—';
    }

    const startLabel = formatDate(scheduleSnapshot.week.start, i18n.language);
    const endLabel = formatDate(scheduleSnapshot.week.end, i18n.language);
    return `${startLabel} - ${endLabel}`;
  }, [scheduleSnapshot, i18n.language]);

  const scheduleMonthOptions = scheduleSnapshot?.monthOptions ?? [];
  const scheduleBranchOptions = useMemo(
    () => [...(scheduleSnapshot?.availableBranches ?? [])].sort(compareBranchLabels),
    [scheduleSnapshot?.availableBranches],
  );
  const scheduleMonthValue = month ?? scheduleSnapshot?.selectedMonth ?? '';
  const monthBounds = useMemo<MonthBounds | null>(() => {
    if (!scheduleMonthValue) {
      return null;
    }

    const base = new Date(`${scheduleMonthValue}-01T00:00:00`);
    if (Number.isNaN(base.getTime())) {
      return null;
    }

    const start = new Date(base);
    start.setHours(0, 0, 0, 0);

    const end = new Date(start);
    end.setMonth(end.getMonth() + 1);
    end.setDate(0);
    end.setHours(0, 0, 0, 0);

    const fallback = new Date(end);
    fallback.setDate(fallback.getDate() - 6);
    fallback.setHours(0, 0, 0, 0);

    const fallbackStart = fallback.getTime() < start.getTime() ? new Date(start) : fallback;

    return { start, end, fallback: fallbackStart };
  }, [scheduleMonthValue]);
  const clampWeekStartToMonth = useCallback(
    (candidate: Date) => {
      const normalized = new Date(candidate);
      normalized.setHours(0, 0, 0, 0);

      if (!monthBounds) {
        return normalized;
      }

      const dayMilliseconds = 24 * 60 * 60 * 1000;

      let clampedStart = normalized;
      if (clampedStart.getTime() < monthBounds.start.getTime()) {
        clampedStart = new Date(monthBounds.start);
      } else if (clampedStart.getTime() > monthBounds.end.getTime()) {
        clampedStart = new Date(monthBounds.end);
      }

      const candidateEnd = new Date(clampedStart);
      candidateEnd.setDate(candidateEnd.getDate() + 6);

      if (candidateEnd.getTime() > monthBounds.end.getTime()) {
        const overflowMilliseconds = candidateEnd.getTime() - monthBounds.end.getTime();
        const overflowDays = Math.ceil(overflowMilliseconds / dayMilliseconds);
        clampedStart.setDate(clampedStart.getDate() - overflowDays);
        if (clampedStart.getTime() < monthBounds.start.getTime()) {
          clampedStart = new Date(monthBounds.start);
        }
      }

      return clampedStart;
    },
    [monthBounds],
  );
  const scheduleNumberFormatter = useMemo(
    () => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 0 }),
    [i18n.language],
  );
  const scheduleHourFormatter = useMemo(
    () => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }),
    [i18n.language],
  );

  const scheduleSummaries = useMemo(
    () => ({
      weekly: scheduleSnapshot ? computeTrainerTotalsSummary(scheduleSnapshot.weeklyTrainerTotals) : null,
      month: scheduleSnapshot ? computeTrainerTotalsSummary(scheduleSnapshot.monthToDateTotals) : null,
      midCycle: scheduleSnapshot ? computeTrainerTotalsSummary(scheduleSnapshot.midCycleTotals) : null,
    }),
    [scheduleSnapshot],
  );

  const staffSupportTotals = scheduleSnapshot?.staffSupportTotals;
  const staffSummaries = useMemo(() => {
    if (!staffSupportTotals) {
      return null;
    }

    return {
      weekly: computeStaffTotalsSummary(staffSupportTotals.weekly),
      monthToDate: computeStaffTotalsSummary(staffSupportTotals.monthToDate),
      midCycle: computeStaffTotalsSummary(staffSupportTotals.midCycle),
    } as const;
  }, [staffSupportTotals]);

  const slotTypeOptions = useMemo(() => {
    if (variant !== 'customer-service' || !scheduleSnapshot) {
      return [] as string[];
    }

    const options = new Set<string>();
    for (const day of scheduleSnapshot.week.days) {
      for (const slot of day.slots) {
        const type = slot.slotType?.trim();
        if (type) {
          options.add(type);
        }
      }
    }

    return Array.from(options).sort((a, b) => a.localeCompare(b));
  }, [scheduleSnapshot, variant]);

  const shouldShowTrainerSummaries = showTrainerSummaries ?? (variant !== 'customer-service' && variant !== 'staff');

  useEffect(() => {
    setBranchFilter('all');
    setWeekStart(null);
    setMonth(null);
    setSlotTypeFilter('all');
  }, [selectedSchoolId]);

  useEffect(() => {
    if (variant !== 'customer-service') {
      return;
    }

    if (slotTypeFilter === 'all') {
      return;
    }

    if (!slotTypeOptions.includes(slotTypeFilter)) {
      setSlotTypeFilter('all');
    }
  }, [slotTypeFilter, slotTypeOptions, variant]);

  const handlePreviousWeek = useCallback(() => {
    if (!scheduleSnapshot) {
      return;
    }

    const currentStart = new Date(`${scheduleSnapshot.week.start}T00:00:00`);
    if (Number.isNaN(currentStart.getTime())) {
      return;
    }

    currentStart.setHours(0, 0, 0, 0);

    const candidate = new Date(currentStart);
    candidate.setDate(candidate.getDate() - 7);
    const nextStart = clampWeekStartToMonth(candidate);
    if (nextStart.getTime() === currentStart.getTime()) {
      return;
    }

    setWeekStart(formatInputDate(nextStart));
  }, [clampWeekStartToMonth, scheduleSnapshot]);

  const handleNextWeek = useCallback(() => {
    if (!scheduleSnapshot) {
      return;
    }

    const currentStart = new Date(`${scheduleSnapshot.week.start}T00:00:00`);
    if (Number.isNaN(currentStart.getTime())) {
      return;
    }

    currentStart.setHours(0, 0, 0, 0);

    const candidate = new Date(currentStart);
    candidate.setDate(candidate.getDate() + 7);
    const nextStart = clampWeekStartToMonth(candidate);
    if (nextStart.getTime() === currentStart.getTime()) {
      return;
    }

    setWeekStart(formatInputDate(nextStart));
  }, [clampWeekStartToMonth, scheduleSnapshot]);

  const handleResetWeek = useCallback(() => {
    setWeekStart(null);
  }, []);

  const effectiveTitle = title ?? t(`${translationBase}.title`, { defaultValue: 'Schedule manager' });
  const effectiveDescription =
    description ??
    t(`${translationBase}.description`, {
      defaultValue: 'Review weekly slots and trainer totals without leaving this workspace.',
    });

  const loadingMessage = t(`${translationBase}.loading`, { defaultValue: 'Loading schedule snapshot...' });
  const errorMessage = t(`${translationBase}.error`, {
    defaultValue: 'Unable to load schedule snapshot: {{message}}',
    message: scheduleErrorMessage ?? t(`${translationBase}.unknownError`, { defaultValue: 'Unexpected error' }),
  });
  const emptyTitle = t(`${translationBase}.emptyTitle`, { defaultValue: 'No schedule data yet' });
  const emptyDescription = t(`${translationBase}.emptyDescription`, {
    defaultValue: 'Sync booking slots and summaries to populate the schedule manager.',
  });

  return (
  <SectionCard title={effectiveTitle} description={effectiveDescription} actions={actions}>
      {scheduleManagerQuery.isLoading ? (
        <LoadingState message={loadingMessage} />
      ) : scheduleManagerQuery.isError ? (
        <div className="rounded border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{errorMessage}</div>
      ) : scheduleSnapshot ? (
        <div className="space-y-4">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex flex-col text-xs">
                <span className="font-semibold uppercase text-slate-500">
                  {t(`${translationBase}.filters.branch`, { defaultValue: 'Branch filter' })}
                </span>
                <select
                  className="mt-1 rounded border border-slate-200 bg-white px-2 py-1 text-sm text-slate-700 focus:border-primary focus:outline-none"
                  value={branchFilter}
                  onChange={(event) => setBranchFilter(event.target.value)}
                  disabled={isRefetching}
                >
                  <option value="all">
                    {t(`${translationBase}.filters.branchAll`, { defaultValue: 'All branches' })}
                  </option>
                  {scheduleBranchOptions.map((branch) => (
                    <option key={branch} value={branch}>
                      {branch}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col text-xs">
                <span className="font-semibold uppercase text-slate-500">
                  {t(`${translationBase}.filters.month`, { defaultValue: 'Month' })}
                </span>
                <select
                  className="mt-1 rounded border border-slate-200 bg-white px-2 py-1 text-sm text-slate-700 focus:border-primary focus:outline-none"
                  value={scheduleMonthValue}
                  onChange={(event) => {
                    const value = event.target.value;
                    setMonth(value);

                    if (!value) {
                      setWeekStart(null);
                      return;
                    }

                    const candidate = new Date(`${value}-01T00:00:00`);
                    if (Number.isNaN(candidate.getTime())) {
                      setWeekStart(null);
                      return;
                    }

                    candidate.setHours(0, 0, 0, 0);
                    setWeekStart(formatInputDate(candidate));
                  }}
                  disabled={isRefetching}
                >
                  {scheduleMonthOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
              {variant === 'customer-service' && slotTypeOptions.length > 0 ? (
                <div className="flex flex-col text-xs">
                  <span className="font-semibold uppercase text-slate-500">
                    {t(`${translationBase}.filters.slotType`, { defaultValue: 'Slot type' })}
                  </span>
                  <select
                    className="mt-1 rounded border border-slate-200 bg-white px-2 py-1 text-sm text-slate-700 focus:border-primary focus:outline-none"
                    value={slotTypeFilter}
                    onChange={(event) => setSlotTypeFilter(event.target.value)}
                    disabled={isRefetching}
                  >
                    <option value="all">
                      {t(`${translationBase}.filters.slotTypeAll`, { defaultValue: 'All slot types' })}
                    </option>
                    {slotTypeOptions.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              {variant === 'staff' ? (
                <div className={gridColumnsClass}>
                  {([
                    {
                      key: 'weekly',
                      title: t(`${translationBase}.staffTotals.weeklyTitle`),
                      description: t(`${translationBase}.staffTotals.weeklyDescription`),
                      rows: staffSupportTotals?.weekly ?? [],
                      summary: staffSummaries?.weekly ?? null,
                    },
                    {
                      key: 'monthToDate',
                      title: t(`${translationBase}.staffTotals.monthTitle`),
                      description: t(`${translationBase}.staffTotals.monthDescription`),
                      rows: staffSupportTotals?.monthToDate ?? [],
                      summary: staffSummaries?.monthToDate ?? null,
                    },
                    {
                      key: 'midCycle',
                      title: t(`${translationBase}.staffTotals.midCycleTitle`),
                      description: t(`${translationBase}.staffTotals.midCycleDescription`),
                      rows: staffSupportTotals?.midCycle ?? [],
                      summary: staffSummaries?.midCycle ?? null,
                    },
                  ] as const).map((section) => (
                    <div
                      key={section.key}
                      className="flex h-full flex-col overflow-hidden rounded border border-slate-200 bg-white shadow-sm"
                    >
                      <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
                        <div className="text-sm font-semibold text-slate-700">{section.title}</div>
                        <div className="text-xs text-slate-500">{section.description}</div>
                        {section.summary ? (
                          <div
                            className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-600"
                            data-testid={`schedule-staff-summary-${section.key}`}
                          >
                            {[
                              {
                                key: 'staff',
                                label: t(`${translationBase}.staffTotals.summary.staff`, {
                                  count: section.summary.staffCount,
                                  formatted: scheduleNumberFormatter.format(section.summary.staffCount),
                                }),
                              },
                              {
                                key: 'slots',
                                label: t(`${translationBase}.staffTotals.summary.slots`, {
                                  count: section.summary.slotsSupported,
                                  formatted: scheduleNumberFormatter.format(section.summary.slotsSupported),
                                }),
                              },
                              {
                                key: 'coverage',
                                label: t(`${translationBase}.staffTotals.summary.coverage`, {
                                  formatted: scheduleHourFormatter.format(section.summary.coverageHours),
                                }),
                              },
                              {
                                key: 'trials',
                                label: t(`${translationBase}.staffTotals.summary.trials`, {
                                  count: section.summary.trialTouchpoints,
                                  formatted: scheduleNumberFormatter.format(section.summary.trialTouchpoints),
                                }),
                              },
                              {
                                key: 'members',
                                label: t(`${translationBase}.staffTotals.summary.members`, {
                                  count: section.summary.memberTouchpoints,
                                  formatted: scheduleNumberFormatter.format(section.summary.memberTouchpoints),
                                }),
                              },
                            ].map((chip) => (
                              <span key={chip.key} className="inline-flex items-center rounded bg-slate-100 px-2 py-1 font-medium">
                                {chip.label}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                      {(section.rows?.length ?? 0) === 0 ? (
                        <div className="px-4 py-3 text-xs text-slate-500">
                          {t(`${translationBase}.staffTotals.empty`)}
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full table-fixed divide-y divide-slate-200 text-xs">
                            <thead className="bg-slate-50 text-left font-semibold uppercase text-slate-500">
                              <tr>
                                <th className="px-4 py-2">
                                  {t(`${translationBase}.staffTotals.headers.staff`)}
                                </th>
                                <th className="px-4 py-2">
                                  {t(`${translationBase}.staffTotals.headers.email`)}
                                </th>
                                <th className="px-4 py-2">
                                  {t(`${translationBase}.staffTotals.headers.role`)}
                                </th>
                                <th className="px-4 py-2 text-right">
                                  {t(`${translationBase}.staffTotals.headers.slots`)}
                                </th>
                                <th className="px-4 py-2 text-right">
                                  {t(`${translationBase}.staffTotals.headers.coverage`)}
                                </th>
                                <th className="px-4 py-2 text-right">
                                  {t(`${translationBase}.staffTotals.headers.trials`)}
                                </th>
                                <th className="px-4 py-2 text-right">
                                  {t(`${translationBase}.staffTotals.headers.members`)}
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {(section.rows ?? []).map((row, index) => {
                                const rowKey = row.staffProfileId ?? row.email ?? `${row.displayName ?? 'staff'}-${index}`;
                                return (
                                  <tr key={`${section.key}-${rowKey}`} className="text-slate-600">
                                    <td className="px-4 py-2 text-slate-700">
                                      {row.displayName ?? row.email ?? t(`${translationBase}.staffTotals.unknownStaff`)}
                                    </td>
                                    <td className="px-4 py-2 text-slate-700">{row.email ?? '—'}</td>
                                    <td className="px-4 py-2 text-slate-700">{row.role ?? '—'}</td>
                                    <td className="px-4 py-2 text-right text-slate-700">
                                      {scheduleNumberFormatter.format(row.slotsSupported)}
                                    </td>
                                    <td className="px-4 py-2 text-right text-slate-700">
                                      {scheduleHourFormatter.format(row.coverageHours)}
                                    </td>
                                    <td className="px-4 py-2 text-right text-slate-700">
                                      {scheduleNumberFormatter.format(row.trialTouchpoints)}
                                    </td>
                                    <td className="px-4 py-2 text-right text-slate-700">
                                      {scheduleNumberFormatter.format(row.memberTouchpoints)}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : null}
              <div className="flex flex-col text-xs">
                <span className="font-semibold uppercase text-slate-500">
                  {t(`${translationBase}.filters.week`, { defaultValue: 'Week range' })}
                </span>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span className="rounded bg-slate-100 px-2 py-1 text-sm text-slate-600">{scheduleWeekLabel}</span>
                  <button
                    type="button"
                    className="rounded border border-slate-300 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-60"
                    onClick={handlePreviousWeek}
                    disabled={isRefetching}
                  >
                    {t(`${translationBase}.filters.previousWeek`, { defaultValue: 'Previous' })}
                  </button>
                  <button
                    type="button"
                    className="rounded border border-slate-300 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-60"
                    onClick={handleNextWeek}
                    disabled={isRefetching}
                  >
                    {t(`${translationBase}.filters.nextWeek`, { defaultValue: 'Next' })}
                  </button>
                  <button
                    type="button"
                    className="rounded border border-slate-300 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-60"
                    onClick={handleResetWeek}
                    disabled={isRefetching}
                  >
                    {t(`${translationBase}.filters.resetWeek`, { defaultValue: 'Reset' })}
                  </button>
                </div>
              </div>
            </div>
            <div className="text-xs text-slate-500">
              {t(`${translationBase}.generatedAt`, {
                defaultValue: 'Generated at {{timestamp}}',
                timestamp: formatDateTime(scheduleSnapshot.generatedAt, i18n.language),
              })}
              {isRefetching
                ? ` · ${t(`${translationBase}.refreshing`, { defaultValue: 'Refreshing...' })}`
                : null}
            </div>
          </div>

          <ScheduleGridView
            days={scheduleSnapshot.week.days}
            translationBase={translationBase}
            activeBranch={branchFilter === 'all' ? null : branchFilter}
          />

            {shouldShowTrainerSummaries ? (
              <div className={gridColumnsClass}>
                {([
                  {
                    key: 'weekly',
                    title: t(`${translationBase}.weeklyTotals.title`, { defaultValue: 'Weekly totals' }),
                    description: t(`${translationBase}.weeklyTotals.description`, {
                      defaultValue: 'Trainer totals for the selected week.',
                    }),
                    rows: scheduleSnapshot.weeklyTrainerTotals,
                  },
                  {
                    key: 'month',
                    title: t(`${translationBase}.monthToDate.title`, { defaultValue: 'Month to date' }),
                    description: t(`${translationBase}.monthToDate.description`, {
                      defaultValue: 'Aggregates from day 1 through the selected date.',
                    }),
                    rows: scheduleSnapshot.monthToDateTotals,
                  },
                  {
                    key: 'midCycle',
                    title: t(`${translationBase}.midCycle.title`, { defaultValue: 'Mid-cycle totals' }),
                    description: t(`${translationBase}.midCycle.description`, {
                      defaultValue: 'Previous month 16th through current 15th.',
                    }),
                    rows: scheduleSnapshot.midCycleTotals,
                  },
                ] as const).map((section) => {
                  const summary = scheduleSummaries[section.key];

                  return (
                    <div
                      key={section.key}
                      className="flex h-full flex-col overflow-hidden rounded border border-slate-200 bg-white shadow-sm"
                    >
                      <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
                        <div className="text-sm font-semibold text-slate-700">{section.title}</div>
                        <div className="text-xs text-slate-500">{section.description}</div>
                        {summary ? (
                          <div
                            className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-600"
                            data-testid={`schedule-summary-${section.key}`}
                          >
                            {[
                              {
                                key: 'trainers',
                                label: t(`${translationBase}.summary.trainers`, {
                                  defaultValue: '{{formatted}} trainers',
                                  count: summary.trainerCount,
                                  formatted: scheduleNumberFormatter.format(summary.trainerCount),
                                }),
                              },
                              {
                                key: 'freeTrials',
                                label: t(`${translationBase}.summary.freeTrials`, {
                                  defaultValue: '{{formatted}} free trials',
                                  count: summary.freeTrialCount,
                                  formatted: scheduleNumberFormatter.format(summary.freeTrialCount),
                                }),
                              },
                              {
                                key: 'paidTrials',
                                label: t(`${translationBase}.summary.paidTrials`, {
                                  defaultValue: '{{formatted}} paid trials',
                                  count: summary.paidTrialCount,
                                  formatted: scheduleNumberFormatter.format(summary.paidTrialCount),
                                }),
                              },
                              {
                                key: 'paidSessions',
                                label: t(`${translationBase}.summary.paidSessions`, {
                                  defaultValue: '{{formatted}} paid sessions',
                                  count: summary.paidSessionCount,
                                  formatted: scheduleNumberFormatter.format(summary.paidSessionCount),
                                }),
                              },
                              {
                                key: 'groupClasses',
                                label: t(`${translationBase}.summary.groupClasses`, {
                                  defaultValue: '{{formatted}} group classes',
                                  count: summary.groupClassCount,
                                  formatted: scheduleNumberFormatter.format(summary.groupClassCount),
                                }),
                              },
                              {
                                key: 'totalSessions',
                                label: t(`${translationBase}.summary.totalSessions`, {
                                  defaultValue: '{{formatted}} total sessions',
                                  count: summary.totalSessions,
                                  formatted: scheduleNumberFormatter.format(summary.totalSessions),
                                }),
                              },
                            ].map((chip) => (
                              <span key={chip.key} className="inline-flex items-center rounded bg-slate-100 px-2 py-1 font-medium">
                                {chip.label}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                      {section.rows.length === 0 ? (
                        <div className="px-4 py-3 text-xs text-slate-500">
                          {t(`${translationBase}.noTotals`, {
                            defaultValue: 'No trainer totals recorded yet.',
                          })}
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full table-fixed divide-y divide-slate-200 text-xs">
                            <thead className="bg-slate-50 text-left font-semibold uppercase text-slate-500">
                              <tr>
                                <th className="px-4 py-2">
                                  {t(`${translationBase}.totals.headers.branch`, { defaultValue: 'Branch' })}
                                </th>
                                <th className="px-4 py-2">
                                  {t(`${translationBase}.totals.headers.trainer`, { defaultValue: 'Trainer' })}
                                </th>
                                <th className="px-4 py-2 text-right">
                                  {t(`${translationBase}.totals.headers.freeTrials`, { defaultValue: 'Free trials' })}
                                </th>
                                <th className="px-4 py-2 text-right">
                                  {t(`${translationBase}.totals.headers.paidTrials`, { defaultValue: 'Paid trials' })}
                                </th>
                                <th className="px-4 py-2 text-right">
                                  {t(`${translationBase}.totals.headers.paidSessions`, { defaultValue: 'Paid sessions' })}
                                </th>
                                <th className="px-4 py-2 text-right">
                                  {t(`${translationBase}.totals.headers.groupClasses`, { defaultValue: 'Group classes' })}
                                </th>
                                <th className="px-4 py-2 text-right">
                                  {t(`${translationBase}.totals.headers.totalSessions`, { defaultValue: 'Total' })}
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 bg-white text-slate-600">
                              {section.rows.map((row, index) => (
                                <tr key={`${section.key}-${index}-${row.trainerName ?? 'unassigned'}`}>
                                  <td className="px-4 py-2">
                                    {row.branch ??
                                      t(`${translationBase}.unknownBranch`, {
                                        defaultValue: 'No branch',
                                      })}
                                  </td>
                                  <td className="px-4 py-2">
                                    {row.trainerName ??
                                      t(`${translationBase}.unassignedTrainer`, {
                                        defaultValue: 'Unassigned trainer',
                                      })}
                                  </td>
                                  <td className="px-4 py-2 text-right">
                                    {scheduleNumberFormatter.format(row.freeTrialCount)}
                                  </td>
                                  <td className="px-4 py-2 text-right">
                                    {scheduleNumberFormatter.format(row.paidTrialCount)}
                                  </td>
                                  <td className="px-4 py-2 text-right">
                                    {scheduleNumberFormatter.format(row.paidSessionCount)}
                                  </td>
                                  <td className="px-4 py-2 text-right">
                                    {scheduleNumberFormatter.format(row.groupClassCount)}
                                  </td>
                                  <td className="px-4 py-2 text-right font-semibold text-slate-700">
                                    {scheduleNumberFormatter.format(row.totalSessions)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : null}
        </div>
      ) : (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      )}
    </SectionCard>
  );
};
