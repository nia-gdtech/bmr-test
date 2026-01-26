import { useMemo, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import type { ScheduleManagerDay, BookingSlot, BookingSlotParticipant } from '../../types/api';

/**
 * Branch color mapping for Done status slots
 * Colors from Color Branch Mapping.xlsx:
 * - PIK: #EA9999 (pastel red)
 * - KG: #FFD966 (pastel yellow)  
 * - PI: #9FC5E8 (pastel blue)
 * - DM: #B6D7A8 (pastel green)
 */
const BRANCH_DONE_COLORS: Record<string, string> = {
  PIK: '#EA9999',
  KG: '#FFD966',
  PI: '#9FC5E8',
  DM: '#B6D7A8',
};

/** Operating hours 07:00 - 20:00 */
const START_HOUR = 7;
const END_HOUR = 20;

/** Generate 30-minute time slots from START_HOUR to END_HOUR */
const generateTimeSlots = (): string[] => {
  const slots: string[] = [];
  for (let hour = START_HOUR; hour < END_HOUR; hour++) {
    slots.push(`${hour.toString().padStart(2, '0')}:00`);
    slots.push(`${hour.toString().padStart(2, '0')}:30`);
  }
  slots.push(`${END_HOUR.toString().padStart(2, '0')}:00`);
  return slots;
};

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
  branch: string;
  date: string;
  slots: Map<number, ProcessedSlot>;
};

type SlotDetailModalProps = {
  slot: BookingSlot | null;
  onClose: () => void;
  translationBase: string;
};

const SlotDetailModal = ({ slot, onClose, translationBase }: SlotDetailModalProps) => {
  const { t } = useTranslation();

  if (!slot) return null;

  const memberParticipants = slot.participants.filter((p) => p.role === 'MEMBER');
  const noteParticipants = slot.participants.filter((p) => p.role === 'NOTE');
  const staffParticipants = slot.participants.filter((p) => p.role === 'STAFF');
  const trainerNames = Array.from(
    new Set(
      slot.participants
        .filter((p) => p.role === 'TRAINER' && p.name)
        .map((p) => p.name as string)
    )
  );

  const formatSlotTime = (start: string, end?: string | null) => {
    if (!end) return start;
    return `${start} - ${end}`;
  };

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
          <h3 className="text-lg font-semibold text-slate-800">
            {t(`${translationBase}.slotDetail.title`, { defaultValue: 'Slot Detail' })}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="space-y-4 text-sm">
          {/* Time and Branch */}
          <div className="flex items-center justify-between rounded bg-slate-50 px-3 py-2">
            <span className="font-semibold text-slate-700">
              {formatSlotTime(slot.startTime, slot.endTime)}
            </span>
            <span className="text-slate-600">
              {slot.branchLabel ?? slot.branchId}
            </span>
          </div>

          {/* Trainer */}
          <div>
            <div className="text-xs font-semibold uppercase text-slate-500">
              {t(`${translationBase}.slotDetail.trainer`, { defaultValue: 'Trainer' })}
            </div>
            <div className="mt-1 text-slate-700">
              {slot.trainerName ?? trainerNames.join(', ') ?? 
                t(`${translationBase}.unassignedTrainer`, { defaultValue: 'Unassigned' })}
            </div>
          </div>

          {/* Slot Type */}
          <div>
            <div className="text-xs font-semibold uppercase text-slate-500">
              {t(`${translationBase}.slotDetail.type`, { defaultValue: 'Type' })}
            </div>
            <div className="mt-1 text-slate-700">
              {slot.slotType ?? t(`${translationBase}.unknownSlotType`, { defaultValue: 'Unknown' })}
            </div>
          </div>

          {/* Status */}
          {slot.slotStatus && (
            <div>
              <div className="text-xs font-semibold uppercase text-slate-500">
                {t(`${translationBase}.slotDetail.status`, { defaultValue: 'Status' })}
              </div>
              <div className="mt-1 text-slate-700">{slot.slotStatus}</div>
            </div>
          )}

          {/* Members */}
          {memberParticipants.length > 0 && (
            <div>
              <div className="text-xs font-semibold uppercase text-slate-500">
                {t(`${translationBase}.slotDetail.members`, { defaultValue: 'Members' })} ({memberParticipants.length})
              </div>
              <ul className="mt-2 space-y-1">
                {memberParticipants.map((p) => (
                  <li 
                    key={p.id} 
                    className="flex items-baseline justify-between rounded bg-slate-50 px-2 py-1"
                  >
                    <span className="text-slate-700">{p.name}</span>
                    {p.outcome && (
                      <span className="text-xs text-slate-400">({p.outcome})</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Staff Support */}
          {staffParticipants.length > 0 && (
            <div>
              <div className="text-xs font-semibold uppercase text-slate-500">
                {t(`${translationBase}.slotDetail.staff`, { defaultValue: 'Staff Support' })}
              </div>
              <ul className="mt-2 space-y-1">
                {staffParticipants.map((p) => (
                  <li 
                    key={p.id} 
                    className="flex flex-col rounded bg-slate-50 px-2 py-1"
                  >
                    <div className="flex items-baseline gap-2">
                      <span className="font-medium text-slate-700">
                        {p.staffDisplayName ?? p.name}
                      </span>
                      {p.staffRole && (
                        <span className="text-xs uppercase text-slate-400">{p.staffRole}</span>
                      )}
                    </div>
                    {p.email && (
                      <span className="text-xs text-slate-400">{p.email}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Notes */}
          {slot.notes && (
            <div>
              <div className="text-xs font-semibold uppercase text-slate-500">
                {t(`${translationBase}.slotDetail.notes`, { defaultValue: 'Notes' })}
              </div>
              <div className="mt-1 whitespace-pre-wrap rounded bg-slate-50 px-2 py-1 text-slate-600">
                {slot.notes}
              </div>
            </div>
          )}

          {/* Highlights */}
          {noteParticipants.length > 0 && (
            <div>
              <div className="text-xs font-semibold uppercase text-slate-500">
                {t(`${translationBase}.slotDetail.highlights`, { defaultValue: 'Highlights' })}
              </div>
              <ul className="mt-2 space-y-1">
                {noteParticipants.map((p) => (
                  <li 
                    key={p.id} 
                    className="rounded bg-slate-50 px-2 py-1 text-slate-600"
                  >
                    {p.rawText ?? p.name}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="mt-6">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded bg-slate-100 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200"
          >
            {t(`${translationBase}.slotDetail.close`, { defaultValue: 'Close' })}
          </button>
        </div>
      </div>
    </div>
  );
};

type ScheduleGridViewProps = {
  days: ScheduleManagerDay[];
  translationBase: string;
  activeBranch?: string | null;
};

/**
 * Parse time string "HH:MM" to index in TIME_SLOTS array
 */
const timeToIndex = (timeStr: string): number => {
  const [hours, minutes] = timeStr.split(':').map(Number);
  if (hours < START_HOUR || hours > END_HOUR) return -1;
  const index = (hours - START_HOUR) * 2 + (minutes >= 30 ? 1 : 0);
  return Math.min(index, TIME_SLOTS.length - 1);
};

/**
 * Calculate span (number of 30-min slots) for a booking
 */
const calculateSpan = (startTime: string, endTime?: string | null): number => {
  if (!endTime) return 1;
  
  const startIndex = timeToIndex(startTime);
  const endIndex = timeToIndex(endTime);
  
  if (startIndex < 0 || endIndex < 0) return 1;
  
  const span = endIndex - startIndex;
  return Math.max(1, span);
};

export const ScheduleGridView = ({ 
  days, 
  translationBase,
  activeBranch 
}: ScheduleGridViewProps) => {
  const { t, i18n } = useTranslation();
  const [selectedSlot, setSelectedSlot] = useState<BookingSlot | null>(null);

  /** Group slots by branch -> date -> trainer */
  const groupedData = useMemo(() => {
    const result: Map<string, Map<string, Map<string, ProcessedSlot[]>>> = new Map();

    for (const day of days) {
      for (const slot of day.slots) {
        const branch = slot.branchLabel ?? slot.branchId ?? 'Unknown';
        
        // Filter by active branch if specified
        if (activeBranch && activeBranch !== branch) continue;
        
        const trainerName = slot.trainerName ?? 'Unassigned';
        const date = day.date;
        const startIndex = timeToIndex(slot.startTime);
        
        if (startIndex < 0) continue;

        const memberNames = slot.participants
          .filter((p) => p.role === 'MEMBER')
          .map((p) => p.name);

        // Check if slot is done (slotStatus contains 'Done' or 'done')
        const isDone = slot.slotStatus?.toLowerCase().includes('done') ?? false;

        const processedSlot: ProcessedSlot = {
          slot,
          startIndex,
          span: calculateSpan(slot.startTime, slot.endTime),
          memberNames,
          isDone,
        };

        if (!result.has(branch)) {
          result.set(branch, new Map());
        }
        const branchMap = result.get(branch)!;

        if (!branchMap.has(date)) {
          branchMap.set(date, new Map());
        }
        const dateMap = branchMap.get(date)!;

        if (!dateMap.has(trainerName)) {
          dateMap.set(trainerName, []);
        }
        dateMap.get(trainerName)!.push(processedSlot);
      }
    }

    return result;
  }, [days, activeBranch]);

  /** Convert grouped data to flat trainer rows */
  const trainerRows = useMemo((): TrainerRow[] => {
    const rows: TrainerRow[] = [];

    for (const [branch, branchMap] of groupedData) {
      for (const [date, dateMap] of branchMap) {
        for (const [trainerName, slots] of dateMap) {
          const slotsMap = new Map<number, ProcessedSlot>();
          for (const processedSlot of slots) {
            // Use the start index as key; if overlap, later slot wins
            slotsMap.set(processedSlot.startIndex, processedSlot);
          }
          rows.push({
            trainerName,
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
  }, [groupedData]);

  const handleSlotClick = useCallback((slot: BookingSlot) => {
    setSelectedSlot(slot);
  }, []);

  const handleCloseModal = useCallback(() => {
    setSelectedSlot(null);
  }, []);

  /** Format date for display */
  const formatDateDisplay = (dateStr: string) => {
    const date = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(date.getTime())) return dateStr;
    
    const dayName = date.toLocaleDateString(i18n.language, { weekday: 'short' }).toUpperCase();
    const dayNum = date.getDate();
    const monthName = date.toLocaleDateString(i18n.language, { month: 'short' }).toUpperCase();
    
    return `${dayName}, ${dayNum} ${monthName}`;
  };

  /** Get background color for slot */
  const getSlotBgColor = (processedSlot: ProcessedSlot): string => {
    if (processedSlot.isDone) {
      const branch = processedSlot.slot.branchLabel ?? processedSlot.slot.branchId ?? '';
      return BRANCH_DONE_COLORS[branch] ?? BRANCH_DONE_COLORS.PIK;
    }
    return '#FFFFFF';
  };

  /** Track which columns to skip due to colspan */
  const getRenderedCells = (row: TrainerRow) => {
    const cells: (ProcessedSlot | 'skip' | null)[] = [];
    let skipUntil = -1;

    for (let i = 0; i < TIME_SLOTS.length; i++) {
      if (i < skipUntil) {
        cells.push('skip');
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
  };

  // Group rows by date for visual separation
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

  if (trainerRows.length === 0) {
    return (
      <div className="rounded border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-500">
        {t(`${translationBase}.noSlots`, { defaultValue: 'No slots scheduled.' })}
      </div>
    );
  }

  return (
    <>
      <div className="overflow-x-auto rounded border border-slate-200 bg-white">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100">
              <th className="sticky left-0 z-10 min-w-[120px] border-b border-r border-slate-200 bg-slate-100 px-2 py-2 text-left font-semibold text-slate-600">
                {t(`${translationBase}.grid.trainer`, { defaultValue: 'Trainer' })}
              </th>
              {TIME_SLOTS.map((time) => (
                <th 
                  key={time}
                  className="min-w-[60px] border-b border-r border-slate-200 px-1 py-2 text-center font-medium text-slate-500"
                >
                  {time}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from(rowsByDate.entries()).map(([dateKey, rows], groupIndex) => {
              const firstRow = rows[0];
              const dateDisplay = formatDateDisplay(firstRow.date);
              
              return (
                <tbody key={dateKey}>
                  {/* Date header row */}
                  <tr className="bg-slate-50">
                    <td 
                      colSpan={TIME_SLOTS.length + 1}
                      className="border-b border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600"
                    >
                      {dateDisplay}
                    </td>
                  </tr>
                  
                  {/* Trainer rows for this date */}
                  {rows.map((row, rowIndex) => {
                    const cells = getRenderedCells(row);
                    
                    return (
                      <tr 
                        key={`${row.branch}-${row.date}-${row.trainerName}`}
                        className={rowIndex % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'}
                      >
                        <td className="sticky left-0 z-10 border-b border-r border-slate-200 bg-inherit px-2 py-1.5 font-medium text-slate-700">
                          <div className="truncate" title={row.trainerName}>
                            {row.trainerName}
                          </div>
                        </td>
                        
                        {cells.map((cell, cellIndex) => {
                          if (cell === 'skip') return null;
                          
                          if (cell === null) {
                            // Empty slot - white if within working hours, gray otherwise
                            return (
                              <td 
                                key={cellIndex}
                                className="border-b border-r border-slate-200 bg-white"
                              />
                            );
                          }

                          // Slot with data
                          const bgColor = getSlotBgColor(cell);
                          const memberText = cell.memberNames.length > 0 
                            ? cell.memberNames.join(', ')
                            : '—';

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
                                className="h-full w-full px-1 py-1 text-left hover:brightness-95 focus:outline-none focus:ring-1 focus:ring-inset focus:ring-blue-400"
                                title={memberText}
                              >
                                <div 
                                  className="overflow-hidden text-ellipsis whitespace-nowrap text-[10px] leading-tight text-slate-700"
                                  style={{
                                    fontSize: cell.memberNames.length > 2 ? '9px' : '10px',
                                  }}
                                >
                                  {memberText}
                                </div>
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              );
            })}
          </tbody>
        </table>
      </div>

      <SlotDetailModal
        slot={selectedSlot}
        onClose={handleCloseModal}
        translationBase={translationBase}
      />
    </>
  );
};
