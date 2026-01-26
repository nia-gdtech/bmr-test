import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { PoolClient } from 'pg';
import { getDbPool } from '../../config/database.js';
import { v4 as uuid } from 'uuid';
import { createHash } from 'node:crypto';
import { HttpError } from '../../middleware/errorHandler.js';
import { loadWorkbookWithFallbackFromBuffer } from './excel-loader.js';
import { TrainersService } from '../trainers/trainers.service.js';
import { SchedulingService, type ScheduleChangeRequestStatus } from '../scheduling/scheduling.service.js';
import {
  FinanceService,
  type FinanceCommissionSeed,
  type FinanceInvoiceSeed,
  type FinancePaymentSeed,
  type InvoiceItem,
  type InvoiceStatus,
} from '../finance/finance.service.js';

const MONTH_LABEL = new Intl.DateTimeFormat('en-US', { month: 'short' });

type ExcelBinary = Parameters<ExcelJS.Workbook['xlsx']['load']>[0];

export class ManagementWorkbookValidationError extends HttpError {
  constructor(message: string) {
    super(422, message);
    this.name = 'ManagementWorkbookValidationError';
  }
}

export type BranchKpiCoverage = {
  branch: string;
  rowCount: number;
  firstPeriod: string | null;
  lastPeriod: string | null;
  missingCustomerUnitPrice: number;
  missingOneSessionUnitPrice: number;
};

export type ManagementImportSummary = {
  storeRecordCount: number;
  phaseRecordCount: number;
  branchCount: number;
  kpiCoverage: BranchKpiCoverage[];
};

const formatMonthLabel = (isoDate: string): string => {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return 'UNKNOWN';
  }
  return `${MONTH_LABEL.format(date).toUpperCase()} ${date.getFullYear()}`;
};

const BOOKING_BRANCH_COLOR_MAP = new Map<string, string>([
  ['FFEA9999', 'PIK'],
  ['FFFFD966', 'KG'],
  ['FF9FC5E8', 'PI'],
  ['FFB6D7A8', 'DM'],
]);

const BOOKING_TYPE_COLOR_MAP = new Map<string, string>([
  ['FFB4A7D6', 'Group Class'],
  ['B4A7D6', 'Group Class'],
]);

const SUMMARY_TRAINER_MARKERS = new Set([
  'TOTAL',
  'TOTALS',
  'TOTALSESSION',
  'TOTALSESSIONS',
  'GRANDTOTAL',
  'PITOTAL',
  'PIKTOTAL',
  'KGTOTAL',
  'DMTOTAL',
  'OTHERS',
]);

const SUMMARY_TABLE_HEADER_MARKERS = new Set([
  'FREE TRIAL',
  'PAID TRIAL',
  'PAID SESSION',
  'GROUP CLASS',
  'TOTAL SESSION',
  'TOTAL SESSIONS',
]);

const extractBranchFromColor = (cell: ExcelJS.Cell | undefined): string | null => {
  if (!cell) {
    return null;
  }

  const fill = cell.fill as unknown as
    | {
        fgColor?: { argb?: string | undefined; rgb?: string | undefined };
        bgColor?: { argb?: string | undefined; rgb?: string | undefined };
        startColor?: { argb?: string | undefined; rgb?: string | undefined };
      }
    | undefined;

  const candidates = [fill?.fgColor?.argb, fill?.bgColor?.argb, fill?.startColor?.argb, fill?.fgColor?.rgb, fill?.bgColor?.rgb]
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
    .map((value) => value.toUpperCase());

  for (const candidate of candidates) {
    const branch = BOOKING_BRANCH_COLOR_MAP.get(candidate);
    if (branch) {
      return branch;
    }
  }

  return null;
};

const hasHighlightFill = (cell: ExcelJS.Cell | undefined): boolean => {
  if (!cell) {
    return false;
  }
  const fill = cell.fill as unknown as
    | {
        fgColor?: { argb?: string | undefined; rgb?: string | undefined };
        bgColor?: { argb?: string | undefined; rgb?: string | undefined };
        startColor?: { argb?: string | undefined; rgb?: string | undefined };
      }
    | undefined;

  if (!fill) {
    return false;
  }

  const NEUTRAL_VALUES = new Set(['FFFFFF', 'FFFFFFFF', '000000', '00000000']);

  const candidates = [fill?.fgColor?.argb, fill?.bgColor?.argb, fill?.startColor?.argb, fill?.fgColor?.rgb, fill?.bgColor?.rgb]
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
    .map((value) => value.toUpperCase());

  for (const candidate of candidates) {
    const trimmed = candidate.length === 8 && candidate.startsWith('FF') ? candidate.slice(2) : candidate;
    if (!NEUTRAL_VALUES.has(candidate) && !NEUTRAL_VALUES.has(trimmed)) {
      return true;
    }
  }

  return false;
};

const extractSlotTypeFromColor = (cell: ExcelJS.Cell | undefined): string | null => {
  if (!cell) {
    return null;
  }

  const fill = cell.fill as unknown as
    | {
        fgColor?: { argb?: string | undefined; rgb?: string | undefined };
        bgColor?: { argb?: string | undefined; rgb?: string | undefined };
        startColor?: { argb?: string | undefined; rgb?: string | undefined };
      }
    | undefined;

  const candidates = [fill?.fgColor?.argb, fill?.bgColor?.argb, fill?.startColor?.argb, fill?.fgColor?.rgb, fill?.bgColor?.rgb]
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
    .map((value) => value.toUpperCase());

  for (const candidate of candidates) {
    const direct = BOOKING_TYPE_COLOR_MAP.get(candidate);
    if (direct) {
      return direct;
    }
    if (candidate.length === 8 && candidate.startsWith('FF')) {
      const trimmed = candidate.slice(2);
      const trimmedMatch = BOOKING_TYPE_COLOR_MAP.get(trimmed);
      if (trimmedMatch) {
        return trimmedMatch;
      }
    }
    if (candidate.length === 6) {
      const prefixed = `FF${candidate}`;
      const prefixedMatch = BOOKING_TYPE_COLOR_MAP.get(prefixed);
      if (prefixedMatch) {
        return prefixedMatch;
      }
    }
  }

  return null;
};

const INVALID_DATE_MARKERS = new Set([
  'TO BE CONFIRM',
  'TO BE CONFIRMED',
  'TO BE CONFIRMED TBD',
  'TO BE CONFIRMED TBC',
  'TO BE CONFIRM TBD',
  'TO BE CONFIRM TBC',
  'TBC',
  'TBD',
]);

const ensureArrayString = (value: unknown): string[] => {
  if (!value) {
    return [];
  }
  if (Array.isArray(value)) {
    return value.map((entry) => String(entry));
  }
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.map((entry) => String(entry)) : [value];
    } catch (_error) {
      return [value];
    }
  }
  return [String(value)];
};

const EXCEL_SERIAL_EPOCH = new Date(Date.UTC(1899, 11, 30));

const excelSerialToDate = (serial: number): Date => {
  const milliseconds = Math.round(serial * 24 * 60 * 60 * 1000);
  return new Date(EXCEL_SERIAL_EPOCH.getTime() + milliseconds);
};

const formatDateOnly = (date: Date): string | null => {
  if (!date || Number.isNaN(date.getTime())) {
    return null;
  }
  const year = date.getFullYear();
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const day = date.getDate().toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const normalizeDateTime = (value: unknown): string | null => {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date) {
    const timestamp = value.getTime();
    if (Number.isNaN(timestamp)) {
      return null;
    }
    try {
      return new Date(timestamp).toISOString();
    } catch (_error) {
      return null;
    }
  }
  if (typeof value === 'number') {
    try {
      return excelSerialToDate(value).toISOString();
    } catch (_error) {
      return null;
    }
  }
  let textValue: string | null = null;
  if (typeof value === 'string') {
    textValue = value;
  } else if (typeof value === 'object' && value !== null) {
    if ('text' in (value as Record<string, unknown>) && typeof (value as { text: unknown }).text === 'string') {
      textValue = (value as { text: string }).text;
    }
  }

  if (textValue !== null) {
    const raw = textValue.trim();
    if (!raw) {
      return null;
    }

    const condensed = raw.replace(/\s+/g, ' ');
    const marker = condensed
      .replace(/[^A-Z0-9/.-]/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toUpperCase();
    if (marker) {
      for (const invalid of INVALID_DATE_MARKERS) {
        if (marker.includes(invalid)) {
          return null;
        }
      }
    }

    const sanitized = condensed
      .replace(/\b(WIB|WITA|WIT)\b/gi, '')
      .replace(/\s*\([^)]*\)\s*$/g, '')
      .trim();
    const normalizedSeparators = sanitized.replace(/\s*([/.-])\s*/g, '$1');
    const separatorUncollapsed = normalizedSeparators.replace(
      /^(\d{1,2})\/(\d{2})(\d{4})$/,
      (_match, day, month, year) => `${day}/${month}/${year}`,
    );
    const candidate = separatorUncollapsed
      .replace(/^(\d{1,2})-(\d{2})(\d{4})$/, (_match, day, month, year) => `${day}-${month}-${year}`)
      .replace(/[.]/g, '/');
    const dayFirstMatch = candidate.match(
      /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:\s+(\d{1,2})[:.](\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?)?$/i,
    );

    if (dayFirstMatch) {
      const [, dayText, monthText, yearText, hourText, minuteText, secondText, meridiem] = dayFirstMatch;
      const day = Number.parseInt(dayText, 10);
      const month = Number.parseInt(monthText, 10);
      let year = Number.parseInt(yearText, 10);
      if (Number.isNaN(day) || Number.isNaN(month) || Number.isNaN(year)) {
        return null;
      }
      if (year < 100) {
        year += year >= 70 ? 1900 : 2000;
      }
      if (month < 1 || month > 12 || day < 1 || day > 31) {
        return null;
      }
      let hour = hourText ? Number.parseInt(hourText, 10) : 0;
      const minute = minuteText ? Number.parseInt(minuteText, 10) : 0;
      const second = secondText ? Number.parseInt(secondText, 10) : 0;
      if (Number.isNaN(hour) || Number.isNaN(minute) || Number.isNaN(second)) {
        return null;
      }
      if (meridiem) {
        const upperMeridiem = meridiem.toUpperCase();
        if (upperMeridiem === 'PM' && hour < 12) {
          hour += 12;
        } else if (upperMeridiem === 'AM' && hour === 12) {
          hour = 0;
        }
      }
      const parsed = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
      if (Number.isNaN(parsed.getTime())) {
        return null;
      }
      return parsed.toISOString();
    }

    const parsed = new Date(sanitized);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
    return null;
  }

  const text = String(value).trim();
  if (!text) {
    return null;
  }
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed.toISOString();
};

const normalizeDateOnly = (value: unknown): string | null => {
  if (value instanceof Date) {
    return formatDateOnly(value);
  }
  if (typeof value === 'number') {
    try {
      return formatDateOnly(excelSerialToDate(value));
    } catch (_error) {
      return null;
    }
  }
  const full = normalizeDateTime(value);
  if (full) {
    return full.slice(0, 10);
  }
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string') {
    const iso = ensureIsoTimestamp(value);
    return iso ? iso.slice(0, 10) : null;
  }
  const asText = normalizeString(value);
  if (!asText) {
    return null;
  }
  const iso = ensureIsoTimestamp(asText);
  return iso ? iso.slice(0, 10) : null;
};

const ensureIsoTimestamp = (value: string | null): string | null => {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  const withoutPlus = trimmed.startsWith('+') ? trimmed.slice(1) : trimmed;
  const yearMatch = withoutPlus.match(/^(\d+)-(.*)$/);
  let candidate = withoutPlus;
  if (yearMatch) {
    let year = yearMatch[1];
    const rest = yearMatch[2];
    if (year.length > 4) {
      year = year.slice(-4);
    }
    if (year.length < 4) {
      year = year.padStart(4, '0');
    }
    candidate = `${year}-${rest}`;
  }
  const timestamp = Date.parse(candidate);
  if (Number.isNaN(timestamp)) {
    return null;
  }
  return new Date(timestamp).toISOString();
};

const normalizeTimeLabel = (value: unknown): string | null => {
  if (value === null || value === undefined) {
    return null;
  }

  const formatUtcTime = (date: Date): string | null => {
    if (!date || Number.isNaN(date.getTime())) {
      return null;
    }
    const totalSeconds =
      date.getUTCHours() * 3600 +
      date.getUTCMinutes() * 60 +
      date.getUTCSeconds() +
      date.getUTCMilliseconds() / 1000;
    const roundedMinutes = Math.round(totalSeconds / 60);
    const normalizedMinutes = ((roundedMinutes % (24 * 60)) + (24 * 60)) % (24 * 60);
    const hours = Math.floor(normalizedMinutes / 60)
      .toString()
      .padStart(2, '0');
    const minutes = (normalizedMinutes % 60).toString().padStart(2, '0');
    return `${hours}:${minutes}`;
  };

  if (value instanceof Date) {
    return formatUtcTime(value);
  }

  if (typeof value === 'number') {
    try {
      return formatUtcTime(excelSerialToDate(value));
    } catch (_error) {
      return null;
    }
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) {
      return null;
    }
    const timeMatch = trimmed.match(/^(\d{1,2})[.:](\d{2})/);
    if (timeMatch) {
      const hours = timeMatch[1].padStart(2, '0');
      const minutes = timeMatch[2];
      return `${hours}:${minutes}`;
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return formatUtcTime(parsed);
    }
  }

  return null;
};

const normalizeNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'object') {
    if (value && 'result' in (value as Record<string, unknown>)) {
      const resultValue = (value as { result: unknown }).result;
      if (resultValue !== undefined && resultValue !== value) {
        return normalizeNumber(resultValue);
      }
    }
    if (value && 'text' in (value as Record<string, unknown>)) {
      const textValue = (value as { text: unknown }).text;
      if (typeof textValue === 'string' || typeof textValue === 'number') {
        return normalizeNumber(textValue);
      }
    }
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) {
      return null;
    }
    if (/^#(?:DIV\/0!|VALUE!|REF!|NAME\?|NULL!|NUM!|N\/A)$/i.test(trimmed)) {
      return null;
    }
  }
  const parsed = Number(String(value).replace(/[^0-9.-]/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
};

const isFormulaValue = (value: unknown): boolean => {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const record = value as Record<string, unknown>;
  return 'formula' in record || 'sharedFormula' in record;
};

const clampInteger = (value: number | null): number | null => {
  if (value === null || value === undefined) {
    return null;
  }
  if (!Number.isFinite(value)) {
    return null;
  }
  const intValue = Math.trunc(value);
  if (!Number.isSafeInteger(intValue)) {
    return null;
  }
  const MAX_INT = 2147483647;
  const MIN_INT = -2147483648;
  if (intValue > MAX_INT || intValue < MIN_INT) {
    return null;
  }
  return intValue;
};

const normalizeString = (value: unknown): string => {
  if (value === null || value === undefined) {
    return '';
  }
  if (typeof value === 'string') {
    return value.trim();
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'object') {
    if ('text' in (value as Record<string, unknown>) && typeof (value as { text: unknown }).text === 'string') {
      return ((value as { text: string }).text).trim();
    }
    if ('richText' in (value as Record<string, unknown>)) {
      const segments = (value as { richText?: Array<{ text: string }> }).richText;
      if (Array.isArray(segments)) {
        return segments.map((segment) => segment.text).join('').trim();
      }
    }
    if ('result' in (value as Record<string, unknown>)) {
      const resultValue = (value as { result: unknown }).result;
      if (resultValue !== undefined && resultValue !== value) {
        return normalizeString(resultValue);
      }
    }
    if ('formula' in (value as Record<string, unknown>)) {
      return '';
    }
  }
  return String(value).trim();
};

const buildBranchToken = (value: string): string =>
  value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, 'AND')
    .replace(/[^A-Z0-9]/gi, '')
    .toUpperCase();

const BRANCH_ALIAS_ENTRIES: Array<{ canonical: string; variants: string[] }> = [
  {
    canonical: 'PIK',
    variants: ['PIK', 'PIK CENTER', 'PIK CAMPUS', 'BE MORE PIK', 'PANTAI INDAH KAPUK', 'PIK HQ', 'PIK STUDIO'],
  },
  {
    canonical: 'KG',
    variants: ['KG', 'KELAPA GADING', 'KELAPA GADING LAB', 'BE MORE KG', 'KELAPA GADING CENTER'],
  },
  {
    canonical: 'PI',
    variants: ['PI', 'PANTAI INDAH', 'PI CENTER', 'PANTAI INDAH CENTER', 'PI CAMPUS'],
  },
  {
    canonical: 'DM',
    variants: ['DM', 'DARMAWANGSA', 'DHARMAWANGSA', 'DARMAWANGSA CENTER'],
  },
  {
    canonical: 'BSD',
    variants: ['BSD', 'BSD CITY', 'BSD MAKERSPACE', 'BE MORE BSD'],
  },
  {
    canonical: 'BEKASI',
    variants: ['BEKASI', 'BEKASI STUDIO', 'BEKASI CENTER'],
  },
  {
    canonical: 'HQ',
    variants: ['HQ', 'HEADQUARTERS', 'HEAD OFFICE', 'JAKARTA HQ'],
  },
];

const BRANCH_TOKEN_MAP = (() => {
  const map = new Map<string, string>();
  BRANCH_ALIAS_ENTRIES.forEach(({ canonical, variants }) => {
    const canonicalToken = buildBranchToken(canonical);
    if (canonicalToken) {
      map.set(canonicalToken, canonical);
    }
    variants.forEach((variant) => {
      const token = buildBranchToken(variant);
      if (token) {
        map.set(token, canonical);
      }
    });
  });
  return map;
})();

const BRANCH_EMPTY_TOKENS = new Set(['', 'NA', 'NAN', 'NONE', 'UNKNOWN', 'UNK', 'TBD', 'TBC']);

const canonicalizeBranchLabel = (value: unknown): string | null => {
  const text = normalizeString(value);
  if (!text) {
    return null;
  }

  const collapsed = text.replace(/\s+/g, ' ').replace(/[–—]/g, '-').trim();
  if (!collapsed) {
    return null;
  }

  const stripped = collapsed.replace(/^BE\s*MORE\s+/i, '').replace(/^CABANG\s+/i, '').trim();
  const token = buildBranchToken(stripped);
  if (!token || BRANCH_EMPTY_TOKENS.has(token)) {
    return null;
  }

  const alias = BRANCH_TOKEN_MAP.get(token);
  if (alias) {
    return alias;
  }

  if (/^[A-Z0-9]+$/u.test(token) && token.length <= 6) {
    return token;
  }

  const segments = stripped.split(/\s+/).map((segment) => {
    if (segment.length <= 2) {
      return segment.toUpperCase();
    }
    const upper = segment.toUpperCase();
    if (upper === segment) {
      return segment;
    }
    return segment.charAt(0).toUpperCase() + segment.slice(1).toLowerCase();
  });

  const formatted = segments.join(' ');
  return formatted || token;
};

const ensureBranchLabel = (value: unknown, fallback = 'UNKNOWN'): string =>
  canonicalizeBranchLabel(value) ?? fallback;

const splitMultiLine = (value: string): string[] =>
  value
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

const normalizeListEntries = (value: unknown): string[] => {
  if (value === null || value === undefined) {
    return [];
  }

  if (Array.isArray(value)) {
    return value
      .flatMap((entry) => normalizeListEntries(entry))
      .map((entry: string) => entry.trim())
      .filter((entry) => entry.length > 0);
  }

  const text = normalizeString(value);
  if (!text) {
    return [];
  }

  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) {
      return parsed.map((entry) => normalizeString(entry)).filter((entry) => entry.length > 0);
    }
  } catch (_error) {
    // fall back to delimiter split
  }

  const tokens = text
    .split(/(?:\r?\n|[\u2022\u2023\u25E6â€¢Â·â—â–ªâ–¹â–¶])+|[,;|/]+|(?:\s+-\s+)/u)
    .map((entry) => entry.replace(/^[-â€¢Â·\u2022\u25cf\u25aa\u2023]+/u, '').trim())
    .map((entry) => entry.replace(/^\d+\.\s*/, '').trim())
    .filter((entry) => entry.length > 0);

  if (tokens.length > 0) {
    return tokens;
  }

  return [text];
};

const normalizeHeaderText = (value: unknown): string => {
  if (!value) {
    return '';
  }
  if (typeof value === 'string') {
    return value
      .replace(/\s+/g, ' ')
      .replace(/ \(/g, '(')
      .replace(/ ï¼ˆ/g, 'ï¼ˆ')
      .trim()
      .toUpperCase();
  }
  if (typeof value === 'number') {
    return value.toString();
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'object' && 'richText' in (value as Record<string, unknown>)) {
    const rich = (value as { richText: Array<{ text: string }> }).richText ?? [];
    return rich
      .map((entry) => entry.text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .replace(/ \(/g, '(')
      .replace(/ ï¼ˆ/g, 'ï¼ˆ')
      .trim()
      .toUpperCase();
  }
  return String(value)
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
};

const buildHeaderLookup = (row: ExcelJS.Row): Map<string, number[]> => {
  const lookup = new Map<string, number[]>();
  row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    const normalized = normalizeHeaderText(cell.value);
    if (!normalized) {
      return;
    }
    const current = lookup.get(normalized) ?? [];
    current.push(colNumber);
    lookup.set(normalized, current);
  });
  return lookup;
};

const findHeaderRowWithMarkers = (
  sheet: ExcelJS.Worksheet,
  markers: Array<string | string[]>,
): { rowNumber: number; lookup: Map<string, number[]> } | null => {
  const normalizedMarkers = markers.map((markerEntry) => {
    const candidates = Array.isArray(markerEntry) ? markerEntry : [markerEntry];
    return candidates
      .map((marker) => normalizeHeaderText(marker))
      .filter((marker): marker is string => Boolean(marker));
  });

  for (let rowNumber = 1; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const lookup = buildHeaderLookup(row);
    const availableHeaders = Array.from(lookup.keys());
    const isMatch = normalizedMarkers.every((markerOptions) => {
      if (markerOptions.length === 0) {
        return true;
      }
      return markerOptions.some((marker) => availableHeaders.includes(marker));
    });
    if (isMatch) {
      return { rowNumber, lookup };
    }
  }
  return null;
};

type TrialReservationRow = {
  id: string;
  branch: string | null;
  sequence_number: number | null;
  trainer_name: string | null;
  prospect_name: string | null;
  prospect_age: number | null;
  prospect_gender: string | null;
  prospect_location: string | null;
  intake_date: string | null;
  booking_date: string | null;
  booking_time: string | null;
  trial_type: string | null;
  trial_fee_type: string | null;
  status: string | null;
  ticket_decision: string | null;
  whatsapp: string | null;
  discovery_source: string | null;
  content_interests: string[] | string | null;
  booking_reasons: string[] | string | null;
  buy_reasons: string[] | string | null;
  no_buy_reasons: string[] | string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

type BookingSlotRow = {
  id: string;
  branch: string | null;
  slot_date: string;
  start_time: string | null;
  slot_type: string | null;
  slot_status: string | null;
  trainer_name: string | null;
  notes: string | null;
};

type BookingSlotParticipantRow = {
  id: string;
  slot_id: string;
  role: 'MEMBER' | 'TRAINER' | 'NOTE';
  name: string | null;
  outcome: string | null;
  raw_text: string | null;
};

type BookingSlotSummaryRow = {
  id: string;
  branch: string;
  slot_date: string;
  trainer_name: string | null;
  free_trial_count: number | null;
  paid_trial_count: number | null;
  paid_session_count: number | null;
  group_class_count: number | null;
};

type BookingSlotExportRow = BookingSlotRow & { participants: SlotParticipant[] };

type AttendanceRecapRow = {
  id: string;
  branch: string;
  invoice_no: string | null;
  customer: string | null;
  total_sessions: number | null;
  package: string | null;
  extra_sessions: number | null;
  periode: string | null;
  period_start: string | null;
  period_end: string | null;
  summary_total: number | null;
  session_remains: number | null;
};

type AttendanceEntryRow = {
  id: string;
  recap_id: string;
  attendance_date: string;
  value: string | null;
};

type MembershipRow = {
  id: string;
  branch: string | null;
  lifecycle_status: string;
  month: string | null;
  sequence_number: number | null;
  name: string | null;
  join_date: string | null;
  expired_date: string | null;
  total_session: number | null;
  minutes_session: number | null;
  price: number | null;
  trial_type: string | null;
  new_or_renewal: string | null;
  renew_customer_number: number | null;
  age: number | null;
  gender: string | null;
  status: string | null;
  notes: string | null;
  why_buy_session: string | null;
  why_buy_session_remarks: string | null;
  why_not_renew: string | null;
  why_not_renew_remarks: string | null;
  recap_label: string | null;
};

type StoreKpiRow = {
  id: string;
  branch: string | null;
  period: string;
  total_inquiry: number | null;
  trial_booking: number | null;
  ticket_buyers: number | null;
  ticket_buy_rate: number | null;
  membership: number | null;
  sessions: number | null;
  withdrawals: number | null;
  average_visits_per_month: number | null;
  customer_unit_price: number | null;
  one_session_unit_price: number | null;
  google_reviews: number | null;
  brochure_distribution: number | null;
  ig_reel_post: number | null;
  target_period: string | null;
};

type KpiPhaseRow = {
  id: string;
  name: string;
  target_duration_label: string | null;
  target_personnel: string | null;
  target_revenue: number | null;
  target_membership: number | null;
  target_sessions: number | null;
  target_hours: number | null;
  minimum_retention_rate: number | null;
  minimum_marketing_reach: number | null;
};

const TRIAL_HEADERS = [
  '',
  'NO',
  'Trainer',
  'DATE (IN)',
  'WHATSAPP',
  'NAME',
  'AGE',
  'GENDER',
  'LOCATION',
  'TRIAL',
  'F/P',
  'STATUS',
  'DATE',
  'TIME',
  'BUY TICKET',
  'WHY KNOW MANAGEMENT',
  'CONTENT INTEREST',
  'WHY BOOKING TRIAL',
  'WHY BUY TICKET',
  'WHY NO BUY TICKET',
  'NOTES',
];

const BOOKING_TYPE_MARKERS: Array<{ canonical: string; variants: string[] }> = [
  {
    canonical: 'FreeTrial',
    variants: ['FreeTrial', 'Free Trial'],
  },
  {
    canonical: 'Paid Trial',
    variants: ['Paid Trial', 'PaidTrial'],
  },
  {
    canonical: 'Paid session',
    variants: ['Paid session', 'Paid Session', 'PaidSession'],
  },
  {
    canonical: 'Group Class',
    variants: ['Group Class', 'GroupClass', 'Group Session', 'GroupSession'],
  },
];

const BOOKING_TYPE_COLUMNS = BOOKING_TYPE_MARKERS.map((entry) => entry.canonical);

type SlotParticipant = {
  role: 'MEMBER' | 'TRAINER' | 'NOTE';
  name: string;
  outcome: string | null;
  rawText: string;
};

type ParsedSlotEntry = {
  slotType: string;
  slotStatus: string | null;
  participants: SlotParticipant[];
  note?: string | null;
};

const isZeroLike = (value: string): boolean => /^0+(?:\.0+)?$/u.test(value);

const cleanParticipantName = (value: string): string => {
  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }
  const stripped = trimmed.replace(/\s*\d+$/u, '').trim();
  return stripped || trimmed;
};

const standardizeSlotType = (raw: string): string => {
  const normalized = raw.replace(/\s+/g, ' ').trim().toLowerCase();
  if (!normalized) {
    return 'Paid session';
  }
  const compact = normalized.replace(/\s+/g, '');
  if (compact === 'freetrial' || normalized.includes('free trial') || normalized.includes('trial f')) {
    return 'FreeTrial';
  }
  if (compact === 'paidtrial' || normalized.includes('paid trial') || normalized.includes('trial p')) {
    return 'Paid Trial';
  }
  if (normalized.includes('group class') || normalized.includes('group lesson') || normalized.includes('group')) {
    return 'Group Class';
  }
  if (normalized.includes('paid session')) {
    return 'Paid session';
  }
  return 'Paid session';
};

const mapTagToSlotType = (tag: string): { slotType: string; outcome: string | null } => {
  const normalized = tag.replace(/\s+/g, '').toLowerCase();
  if (normalized.startsWith('trialf') || normalized === 'f') {
    return { slotType: 'FreeTrial', outcome: 'Trial F' };
  }
  if (normalized.startsWith('trialp') || normalized === 'p') {
    return { slotType: 'Paid Trial', outcome: 'Trial P' };
  }
  if (normalized.includes('group')) {
    return { slotType: 'Group Class', outcome: tag.trim() || 'Group Class' };
  }
  if (normalized.includes('free')) {
    return { slotType: 'FreeTrial', outcome: tag.trim() };
  }
  if (normalized.includes('trial')) {
    return { slotType: 'Paid Trial', outcome: tag.trim() };
  }
  return { slotType: 'Paid session', outcome: tag.trim() || null };
};

const detectSlotTypeFromText = (text: string): string => {
  const normalized = text.replace(/\s+/g, ' ').trim().toLowerCase();
  if (!normalized) {
    return 'Paid session';
  }
  if (normalized.includes('free trial') || normalized.includes('trial f')) {
    return 'FreeTrial';
  }
  if (normalized.includes('paid trial') || normalized.includes('trial p')) {
    return 'Paid Trial';
  }
  if (normalized.includes('group class') || normalized.includes('group')) {
    return 'Group Class';
  }
  if (normalized.includes('paid session')) {
    return 'Paid session';
  }
  if (normalized.includes('trial')) {
    return 'Paid Trial';
  }
  return 'Paid session';
};

const parseSlotEntry = (rawText: string): ParsedSlotEntry | null => {
  const text = rawText.trim();
  if (!text) {
    return null;
  }
  if (isZeroLike(text)) {
    return null;
  }
  if (/^\d{4}-\d{2}-\d{2}$/u.test(text)) {
    return null;
  }

  const collapsedUpper = text.replace(/\s+/g, '').toUpperCase();
  if (collapsedUpper === 'SICK') {
    return { slotType: 'Paid session', slotStatus: 'Leave', participants: [] };
  }

  const statusPrefixMatch = text.match(/^status\s*[:=]\s*(.+)$/iu);
  if (statusPrefixMatch) {
    const statusValue = statusPrefixMatch[1].trim();
    if (!statusValue) {
      return null;
    }
    if (!Number.isNaN(Date.parse(statusValue))) {
      return null;
    }
    if (/^[0-9.,]+$/u.test(statusValue)) {
      return null;
    }
    return {
      slotType: 'Paid session',
      slotStatus: statusValue,
      participants: [],
    };
  }

  const normalizedStatusCandidate = text.replace(/^status\s*/iu, '').trim();
  if (
    (!Number.isNaN(Date.parse(normalizedStatusCandidate)) || /^\d{1,4}-\d{1,2}-\d{1,2}t/iu.test(normalizedStatusCandidate)) &&
    !/[A-Za-z]/.test(normalizedStatusCandidate)
  ) {
    return null;
  }

  const numericCandidate = text.replace(/[,\s]/g, '');
  if (/^[0-9]+(?:\.[0-9]+)?$/u.test(numericCandidate)) {
    return null;
  }

  const dashMatch = text.match(/^\s*([^â€“-]+?)\s*[-â€“]\s*(.+)$/u);
  if (dashMatch) {
    const slotType = standardizeSlotType(dashMatch[1]);
    const slotStatus = dashMatch[2].trim() || null;
    return { slotType, slotStatus, participants: [] };
  }

  const bracketMatch = text.match(/^(?<name>.+?)\s*\[(?<tag>.+?)\]\s*$/u);
  if (bracketMatch?.groups) {
    const { slotType, outcome } = mapTagToSlotType(bracketMatch.groups.tag);
    const participantName = cleanParticipantName(bracketMatch.groups.name);
    return {
      slotType,
      slotStatus: null,
      participants: participantName
        ? [
            {
              role: 'MEMBER',
              name: participantName,
              outcome,
              rawText: text,
            },
          ]
        : [],
    };
  }

  if (/leave/i.test(text)) {
    return { slotType: 'Paid session', slotStatus: 'Leave', participants: [] };
  }

  const slotType = detectSlotTypeFromText(text);
  const name = cleanParticipantName(text);
  return {
    slotType,
    slotStatus: null,
    participants: name
      ? [
          {
            role: 'MEMBER',
            name,
            outcome: null,
            rawText: text,
          },
        ]
      : [],
  };
};

const parseSlotCellEntries = (cellText: string): ParsedSlotEntry[] => {
  const lines = splitMultiLine(cellText);
  if (lines.length === 0) {
    return [];
  }

  const entries: ParsedSlotEntry[] = [];
  let current: ParsedSlotEntry | null = null;

  const ensureCurrent = (seedText?: string): ParsedSlotEntry => {
    if (current) {
      return current;
    }

    if (seedText) {
      const seeded = parseSlotEntry(seedText);
      if (seeded) {
        current = {
          slotType: seeded.slotType,
          slotStatus: seeded.slotStatus,
          participants: [],
        };
        return current;
      }
    }

    current = {
      slotType: 'Paid session',
      slotStatus: null,
      participants: [],
    };
    return current;
  };

  const finalizeCurrent = () => {
    if (current) {
      entries.push(current);
      current = null;
    }
  };

  lines.forEach((line) => {
    if (!line) {
      return;
    }

    const memberMatch = line.match(/^member\s*:\s*(.+)$/iu);
    if (memberMatch) {
      const participantText = memberMatch[1].trim();
      if (!participantText) {
        return;
      }

      const entry = ensureCurrent(participantText);
      const parsedParticipant = parseSlotEntry(participantText);
      if (parsedParticipant) {
        if (!entry.slotType || entry.slotType === 'Paid session') {
          entry.slotType = parsedParticipant.slotType;
        }
        if (!entry.slotStatus && parsedParticipant.slotStatus) {
          entry.slotStatus = parsedParticipant.slotStatus;
        }
        parsedParticipant.participants.forEach((participant) => {
          entry.participants.push({
            ...participant,
            rawText: participant.rawText ?? participantText,
          });
        });
      } else {
        entry.participants.push({
          role: 'MEMBER',
          name: cleanParticipantName(participantText),
          outcome: null,
          rawText: participantText,
        });
      }
      return;
    }

    const noteMatch = line.match(/^note\s*:\s*(.+)$/iu);
    if (noteMatch) {
      const noteText = noteMatch[1].trim();
      if (!noteText) {
        return;
      }
      const entry = ensureCurrent();
      entry.note = entry.note ? `${entry.note}\n${noteText}` : noteText;
      entry.participants.push({
        role: 'NOTE',
        name: noteText,
        outcome: null,
        rawText: noteText,
      });
      return;
    }

    const parsed = parseSlotEntry(line);
    if (parsed) {
      finalizeCurrent();
      current = {
        slotType: parsed.slotType,
        slotStatus: parsed.slotStatus,
        participants: [...parsed.participants],
      };
    }
  });

  finalizeCurrent();
  return entries;
};

const createWorkbook = () => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'School Management';
  workbook.created = new Date();
  return workbook;
};

type ZipEntry = {
  originalPath: string;
  baseName: string;
};

const collectZipEntries = (archive: JSZip): ZipEntry[] => {
  const entries: ZipEntry[] = [];
  archive.forEach((relativePath: string, file: JSZip.JSZipObject) => {
    if (file.dir) {
      return;
    }
    const baseName = relativePath.split('/').pop() ?? relativePath;
    entries.push({ originalPath: relativePath, baseName });
  });
  return entries;
};

type WorkbookMatchSpec = {
  names?: string[];
  keywords?: string[];
};

const findMatchingEntries = (entries: ZipEntry[], matchSpec: WorkbookMatchSpec): ZipEntry[] => {
  const candidateNames = (matchSpec.names ?? []).map((name) => name.toLowerCase());
  const keywordList = (matchSpec.keywords ?? []).map((keyword) => keyword.toLowerCase());

  return entries.filter((entry) => {
    const normalized = entry.baseName.toLowerCase();
    if (candidateNames.some((name) => normalized === name)) {
      return true;
    }
    if (keywordList.length > 0 && keywordList.every((keyword) => normalized.includes(keyword))) {
      return true;
    }
    return false;
  });
};

type PortalFixtureSeeds = {
  trainers?: Array<{
    id?: string;
    name: string;
    expertise: string[];
    evaluationScore: number;
    email?: string;
    phone?: string;
  }>;
  trainerChanges?: Array<{
    id?: string;
    trainerId: string;
    classId: string;
    reason: string;
    status: ScheduleChangeRequestStatus;
    submittedAt?: string;
    submittedByRole?: 'trainer' | 'management' | 'system';
    submittedByTrainerId?: string;
  }>;
  trainerEvaluations?: Array<{
    id?: string;
    trainerId: string;
    memberId: string;
    notes: string;
    healthStatus?: string;
    createdAt?: string;
  }>;
  classes?: Array<{
    id?: string;
    title: string;
    trainerId: string;
    startTime: string;
    endTime: string;
    enrolledMembers: number;
    capacity: number;
    level: string;
    notes?: string;
    substituteTrainerId?: string;
  }>;
  schedulingChanges?: Array<{
    id?: string;
    classId: string;
    requestedBy: string;
    reason: string;
    proposedTime?: string;
    status: ScheduleChangeRequestStatus;
    submittedAt?: string;
    decidedAt?: string;
    decidedBy?: string;
    submittedByRole?: 'trainer' | 'management' | 'system';
    submittedByTrainerId?: string;
  }>;
  financeInvoices?: FinanceInvoiceSeed[];
  financePayments?: FinancePaymentSeed[];
  financeCommissions?: FinanceCommissionSeed[];
};

type DerivedTrainerSeed = {
  id: string;
  name: string;
  expertise: string[];
  evaluationScore: number;
  email?: string;
  phone?: string;
};

type DerivedClassSeed = {
  id: string;
  title: string;
  trainerId: string;
  branch?: string;
  startTime: string;
  endTime: string;
  enrolledMembers: number;
  capacity: number;
  level: string;
  notes?: string;
  substituteTrainerId?: string;
  isDone?: boolean;
};

type DerivedClassRosterSeed = {
  classId: string;
  entries: Array<{
    memberName: string;
    status: string | null;
    notes: string | null;
  }>;
};

type BookingImportResult = {
  trainerSeeds: DerivedTrainerSeed[];
  classSeeds: DerivedClassSeed[];
  classRosters: DerivedClassRosterSeed[];
};

const loadWorkbookFromArchive = async (
  archive: JSZip,
  entries: ZipEntry[],
  matchSpec: WorkbookMatchSpec,
  { required = true }: { required?: boolean } = {},
): Promise<ExcelJS.Workbook> => {
  const matches = findMatchingEntries(entries, matchSpec);

  if (matches.length > 0) {
    const file = archive.file(matches[0].originalPath);
    if (file) {
      const content = await file.async('uint8array');
      return loadWorkbookWithFallbackFromBuffer(content as unknown as ExcelBinary);
    }
  }

  if (!required) {
    return createWorkbook();
  }

  const available = entries.map((entry) => entry.baseName).join(', ');
  const candidateNames = (matchSpec.names ?? []).join(', ');
  const keywordList = (matchSpec.keywords ?? []).join(', ');
  const expectationsRaw = [
    candidateNames ? `names [${candidateNames}]` : null,
    keywordList ? `keywords [${keywordList}]` : null,
  ].filter(Boolean);
  const expectations = expectationsRaw.length > 0 ? expectationsRaw.join(' or ') : 'matching workbook';

  throw new HttpError(
    400,
    `Archive missing required Excel file. Expected ${expectations}. Found: ${available}`,
  );
};

const loadWorkbooksFromArchive = async (
  archive: JSZip,
  entries: ZipEntry[],
  matchSpec: WorkbookMatchSpec,
  { required = true }: { required?: boolean } = {},
): Promise<ExcelJS.Workbook[]> => {
  const matches = findMatchingEntries(entries, matchSpec);

  if (matches.length === 0) {
    if (required) {
      const available = entries.map((entry) => entry.baseName).join(', ');
      const candidateNames = (matchSpec.names ?? []).join(', ');
      const keywordList = (matchSpec.keywords ?? []).join(', ');
      const expectationsRaw = [
        candidateNames ? `names [${candidateNames}]` : null,
        keywordList ? `keywords [${keywordList}]` : null,
      ].filter(Boolean);
      const expectations = expectationsRaw.length > 0 ? expectationsRaw.join(' or ') : 'matching workbook';

      throw new HttpError(
        400,
        `Archive missing required Excel file. Expected ${expectations}. Found: ${available}`,
      );
    }

    return [];
  }

  const workbooks: ExcelJS.Workbook[] = [];
  for (const match of matches) {
    const file = archive.file(match.originalPath);
    if (!file) {
      continue;
    }
    const content = await file.async('uint8array');
    const workbook = await loadWorkbookWithFallbackFromBuffer(content as unknown as ExcelBinary);
    workbooks.push(workbook);
  }

  return workbooks;
};

const stringifyDate = (value?: string | Date | null): string | undefined => {
  if (!value) {
    return undefined;
  }
  if (value instanceof Date) {
    return formatDateOnly(value) ?? undefined;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) {
    return trimmed;
  }
  return date.toISOString().slice(0, 10);
};

const truncateSheetName = (name: string): string => {
  if (name.length <= 31) {
    return name;
  }
  return name.slice(0, 31);
};

const getTrialReservationRows = async (): Promise<TrialReservationRow[]> => {
  const pool = getDbPool();
  const result = await pool.query<TrialReservationRow>(
    'SELECT * FROM trial_reservations ORDER BY intake_date DESC',
  );
  return result.rows;
};

const getBookingSlots = async (): Promise<BookingSlotExportRow[]> => {
  const pool = getDbPool();
  const result = await pool.query<BookingSlotRow>(
    `SELECT id,
            branch,
            slot_date::text AS slot_date,
            start_time,
            slot_type,
            slot_status,
            trainer_name,
            notes
       FROM booking_slots
  ORDER BY slot_date ASC, start_time ASC`,
  );

  const slots = result.rows;
  if (slots.length === 0) {
    return [];
  }

  const slotIds = slots.map((row) => row.id);
  const participantResult = await pool.query<BookingSlotParticipantRow>(
    `SELECT id,
            slot_id,
            role,
            name,
            outcome,
            raw_text
       FROM booking_slot_participants
      WHERE slot_id = ANY($1::text[])
  ORDER BY slot_id ASC, role ASC, name ASC NULLS LAST`,
    [slotIds],
  );

  const participantsBySlot = new Map<string, SlotParticipant[]>();
  participantResult.rows.forEach((row) => {
    const participant: SlotParticipant = {
      role: row.role,
      name: (row.name ?? '').trim(),
      outcome: row.outcome,
      rawText: row.raw_text ?? row.name ?? '',
    };

    const current = participantsBySlot.get(row.slot_id);
    if (current) {
      current.push(participant);
    } else {
      participantsBySlot.set(row.slot_id, [participant]);
    }
  });

  return slots.map((row) => ({
    ...row,
    participants: participantsBySlot.get(row.id) ?? [],
  }));
};

const getBookingSlotSummaries = async (): Promise<BookingSlotSummaryRow[]> => {
  const pool = getDbPool();
  const result = await pool.query<{
    id: string;
    branch: string;
    slot_date: string;
    trainer_name: string | null;
    free_trial_count: unknown;
    paid_trial_count: unknown;
    paid_session_count: unknown;
    group_class_count: unknown;
  }>(
    `SELECT id,
            branch,
            slot_date::text AS slot_date,
            trainer_name,
            free_trial_count,
            paid_trial_count,
            paid_session_count,
            group_class_count
       FROM booking_slot_summaries
  ORDER BY slot_date ASC, branch ASC, trainer_name ASC NULLS LAST`,
  );

  return result.rows.map((row) => ({
    id: row.id,
    branch: row.branch,
    slot_date: row.slot_date,
    trainer_name: row.trainer_name,
    free_trial_count: normalizeNumber(row.free_trial_count),
    paid_trial_count: normalizeNumber(row.paid_trial_count),
    paid_session_count: normalizeNumber(row.paid_session_count),
    group_class_count: normalizeNumber(row.group_class_count),
  }));
};

const getAttendanceRecaps = async (): Promise<AttendanceRecapRow[]> => {
  const pool = getDbPool();
  const result = await pool.query<AttendanceRecapRow>(
    'SELECT * FROM attendance_recaps ORDER BY branch, period_start',
  );
  return result.rows;
};

const getAttendanceEntries = async (): Promise<AttendanceEntryRow[]> => {
  const pool = getDbPool();
  const result = await pool.query<AttendanceEntryRow>(
    'SELECT * FROM attendance_entries ORDER BY attendance_date',
  );
  return result.rows;
};

const getMemberships = async (): Promise<MembershipRow[]> => {
  const pool = getDbPool();
  const result = await pool.query<MembershipRow>(
    'SELECT * FROM memberships ORDER BY branch, lifecycle_status, month, sequence_number',
  );
  return result.rows;
};

const getStoreKpis = async (): Promise<StoreKpiRow[]> => {
  const pool = getDbPool();
  const result = await pool.query<StoreKpiRow>(
    'SELECT * FROM store_kpis ORDER BY branch, period',
  );
  return result.rows;
};

const getKpiPhases = async (): Promise<KpiPhaseRow[]> => {
  const pool = getDbPool();
  const result = await pool.query<KpiPhaseRow>('SELECT * FROM kpi_phases ORDER BY name');
  return result.rows;
};

const buildTrialReservationsWorkbook = async () => {
  const workbook = createWorkbook();
  const rows = await getTrialReservationRows();

  const grouped = new Map<string, ExcelJS.Worksheet>();

  for (const row of rows) {
    const monthLabel = formatMonthLabel(row.intake_date ?? row.created_at ?? new Date().toISOString());
    const branch = ensureBranchLabel(row.branch ?? '', 'UNKNOWN');
    const sheetName = truncateSheetName(`${monthLabel} - ${branch}`);

    if (!grouped.has(sheetName)) {
      const worksheet = workbook.addWorksheet(sheetName);
      worksheet.addRow(['', 'TRIAL RESERVATION LIST (DATE IN) - MANAGEMENT SHEETS']);
      worksheet.addRow([]);
      worksheet.addRow([]);
      worksheet.addRow(TRIAL_HEADERS);
      grouped.set(sheetName, worksheet);
    }

    const worksheet = grouped.get(sheetName)!;
    const contentInterests = ensureArrayString(row.content_interests).join(', ');
    const bookingReasons = ensureArrayString(row.booking_reasons).join(', ');
    const buyReasons = ensureArrayString(row.buy_reasons).join(', ');
    const noBuyReasons = ensureArrayString(row.no_buy_reasons).join(', ');

    worksheet.addRow([
      null,
      row.sequence_number ?? worksheet.rowCount - 4,
      row.trainer_name ?? '',
      stringifyDate(row.intake_date),
      row.whatsapp ?? '',
      row.prospect_name ?? '',
      row.prospect_age ?? '',
      row.prospect_gender ?? '',
      row.prospect_location ?? '',
      row.trial_type ?? '',
      row.trial_fee_type ?? '',
      row.status ?? '',
      stringifyDate(row.booking_date),
      row.booking_time ?? '',
      row.ticket_decision ?? '',
      row.discovery_source ?? '',
      contentInterests,
      bookingReasons,
      buyReasons,
      noBuyReasons,
      row.notes ?? '',
    ]);
  }

  if (workbook.worksheets.length === 0) {
    const worksheet = workbook.addWorksheet('EMPTY');
    worksheet.addRow(TRIAL_HEADERS);
  }

  return workbook;
};

const computeWeekRange = (isoDate: string) => {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) {
    return {
      start: isoDate,
      end: isoDate,
      label: 'UNKNOWN',
    };
  }

  const day = date.getDay();
  const diffToMonday = (day + 6) % 7;
  const monday = new Date(date);
  monday.setDate(date.getDate() - diffToMonday);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const format = (input: Date) => input.toISOString().slice(0, 10);

  const monthLabel = MONTH_LABEL.format(monday).toUpperCase();
  const label = `${monthLabel}, ${monday.getDate()}-${sunday.getDate()}`;

  return {
    start: format(monday),
    end: format(sunday),
    label,
  };
};

type TrainerRowTemplate = {
  trainerName: string | null;
  slotCells: Map<string, string[]>;
  typeCounts: Record<string, number | null>;
};

const resolveColumnFromSlotType = (slotType: string | null): string | null => {
  if (!slotType) {
    return null;
  }
  const normalized = slotType.replace(/[_\s]+/g, '').toLowerCase();
  if (!normalized) {
    return null;
  }
  if (normalized.startsWith('freetrial') || normalized === 'trialf' || normalized === 'f') {
    return 'FreeTrial';
  }
  if (normalized.startsWith('paidtrial') || normalized === 'trialp' || normalized === 'p') {
    return 'Paid Trial';
  }
  if (normalized.includes('group')) {
    return 'Group Class';
  }
  if (normalized.includes('paidsession')) {
    return 'Paid session';
  }
  return null;
};

const toTitleCase = (value: string): string =>
  value
    .split(' ')
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');

const formatSlotTypeLabel = (slotType: string | null): string => {
  if (!slotType) {
    return '';
  }
  const column = resolveColumnFromSlotType(slotType);
  if (column) {
    if (column === 'FreeTrial') {
      return 'Free Trial';
    }
    return column;
  }
  const normalized = slotType.replace(/[_\s]+/g, ' ').trim();
  if (!normalized) {
    return '';
  }
  return toTitleCase(normalized);
};

const formatSlotStatusLabel = (slotStatus: string | null): string => {
  if (!slotStatus) {
    return '';
  }
  const normalized = slotStatus.replace(/[_\s]+/g, ' ').trim();
  if (!normalized) {
    return '';
  }
  return toTitleCase(normalized);
};

const formatMemberLine = (participant: SlotParticipant): string | null => {
  const candidate = participant.rawText?.trim() ?? '';
  if (candidate) {
    return candidate;
  }
  const name = participant.name.trim();
  if (!name) {
    return null;
  }
  const outcome = participant.outcome?.trim();
  if (outcome) {
    return `${name} [${outcome}]`;
  }
  return name;
};

const normalizeNoteText = (value: string | null | undefined): string => value?.trim() ?? '';

const buildSlotCellValue = (slot: BookingSlotExportRow): string => {
  const lines: string[] = [];
  const slotTypeLabel = formatSlotTypeLabel(slot.slot_type);
  const statusLabel = formatSlotStatusLabel(slot.slot_status);

  if (slotTypeLabel || statusLabel) {
    lines.push(statusLabel ? `${slotTypeLabel || 'Session'} - ${statusLabel}` : slotTypeLabel);
  }

  const memberEntries = new Set<string>();
  slot.participants
    .filter((participant) => participant.role === 'MEMBER')
    .forEach((participant) => {
      const formatted = formatMemberLine(participant);
      if (formatted) {
        const normalized = formatted.trim();
        if (!memberEntries.has(normalized)) {
          memberEntries.add(normalized);
          lines.push(`Member: ${normalized}`);
        }
      }
    });

  const noteEntries = new Set<string>();
  slot.participants
    .filter((participant) => participant.role === 'NOTE')
    .forEach((participant) => {
      const noteText = normalizeNoteText(participant.rawText ?? participant.name);
      if (!noteText) {
        return;
      }
      const normalized = noteText.replace(/^note\s*:\s*/iu, '').trim();
      const candidate = normalized || noteText;
      const cleaned = candidate.replace(/^conflict\s*:\s*/iu, '').trim();
      const key = cleaned;
      if (noteEntries.has(key)) {
        return;
      }
      noteEntries.add(key);
      lines.push(`Note: ${cleaned}`);
    });

  const slotNote = normalizeNoteText(slot.notes);
  if (slotNote) {
    const key = slotNote.trim();
    if (key.length > 0 && !noteEntries.has(key)) {
      noteEntries.add(key);
      lines.push(`Note: ${slotNote}`);
    }
  }

  return lines.join('\n').trim();
};

const buildBookingWorkbook = async () => {
  const workbook = createWorkbook();
  const slots = await getBookingSlots();
  const summaries = await getBookingSlotSummaries();

  const timesSet = new Set<string>();
  slots.forEach((slot) => {
    if (slot.start_time) {
      timesSet.add(slot.start_time);
    }
  });
  const sortedTimes = Array.from(timesSet).sort();

  const worksheets = new Map<string, ExcelJS.Worksheet>();
  const weeklyRows = new Map<string, Map<string, Map<string, TrainerRowTemplate>>>();

  const ensureWorksheet = (weekKey: string, label: string, branch: string) => {
    if (worksheets.has(weekKey)) {
      return worksheets.get(weekKey)!;
    }

    const sheetLabel = `${label} - ${branch}`;
    const worksheet = workbook.addWorksheet(truncateSheetName(sheetLabel));
    worksheet.addRow([sheetLabel]);
    worksheet.addRow([]);
    worksheet.addRow([]);

    const headerRow: (string | null)[] = ['DATE'];
    sortedTimes.forEach((time) => headerRow.push(time));
    headerRow.push(...BOOKING_TYPE_COLUMNS);
    worksheet.addRow(headerRow);

    worksheets.set(weekKey, worksheet);
    return worksheet;
  };

  const ensureTrainerTemplate = (params: {
    weekKey: string;
    dateKey: string;
    trainerName: string | null;
  }): TrainerRowTemplate => {
    const { weekKey, dateKey, trainerName } = params;

    if (!weeklyRows.has(weekKey)) {
      weeklyRows.set(weekKey, new Map());
    }

    const dateMap = weeklyRows.get(weekKey)!;
    if (!dateMap.has(dateKey)) {
      dateMap.set(dateKey, new Map());
    }

    const trainerMap = dateMap.get(dateKey)!;
    const trainerKey = (trainerName ?? '').trim().toUpperCase() || 'UNASSIGNED';
    const existing = trainerMap.get(trainerKey);
    if (existing) {
      if (trainerName && (!existing.trainerName || existing.trainerName.trim().length === 0)) {
        existing.trainerName = trainerName;
      }
      return existing;
    }

    const typeCounts: Record<string, number | null> = {};
    BOOKING_TYPE_COLUMNS.forEach((column) => {
      typeCounts[column] = 0;
    });

    const template: TrainerRowTemplate = {
      trainerName,
      slotCells: new Map(),
      typeCounts,
    };

    trainerMap.set(trainerKey, template);
    return template;
  };

  slots.forEach((slot) => {
    const { label } = computeWeekRange(slot.slot_date);
    const branchLabel = ensureBranchLabel(slot.branch ?? '', 'UNKNOWN');
    const weekKey = `${label}|${branchLabel}`;

    ensureWorksheet(weekKey, label, branchLabel);
    const template = ensureTrainerTemplate({
      weekKey,
      dateKey: slot.slot_date,
      trainerName: slot.trainer_name,
    });

    if (slot.start_time) {
      const entries = template.slotCells.get(slot.start_time) ?? [];
      const cellValue = buildSlotCellValue(slot);
      if (cellValue) {
        entries.push(cellValue);
        template.slotCells.set(slot.start_time, entries);
      }
    }

    const column = resolveColumnFromSlotType(slot.slot_type);
    if (column) {
      const current = template.typeCounts[column] ?? 0;
      template.typeCounts[column] = (current ?? 0) + 1;
    }
  });

  summaries.forEach((summary) => {
    const { label } = computeWeekRange(summary.slot_date);
    const branchLabel = ensureBranchLabel(summary.branch ?? '', 'UNKNOWN');
    const weekKey = `${label}|${branchLabel}`;

    ensureWorksheet(weekKey, label, branchLabel);
    const template = ensureTrainerTemplate({
      weekKey,
      dateKey: summary.slot_date,
      trainerName: summary.trainer_name,
    });

    if (summary.free_trial_count !== null && summary.free_trial_count !== undefined) {
      template.typeCounts.FreeTrial = summary.free_trial_count;
    }
    if (summary.paid_trial_count !== null && summary.paid_trial_count !== undefined) {
      template.typeCounts['Paid Trial'] = summary.paid_trial_count;
    }
    if (summary.paid_session_count !== null && summary.paid_session_count !== undefined) {
      template.typeCounts['Paid session'] = summary.paid_session_count;
    }
    if (summary.group_class_count !== null && summary.group_class_count !== undefined) {
      template.typeCounts['Group Class'] = summary.group_class_count;
    }
  });

  worksheets.forEach((worksheet, weekKey) => {
    const dateMap = weeklyRows.get(weekKey);
    if (!dateMap) {
      return;
    }

    const sortedDates = Array.from(dateMap.keys()).sort();
    sortedDates.forEach((dateKey) => {
      worksheet.addRow([dateKey]);

      const trainerMap = dateMap.get(dateKey)!;
      const trainerRows = Array.from(trainerMap.values()).sort((a, b) => {
        const nameA = (a.trainerName ?? '').toLowerCase();
        const nameB = (b.trainerName ?? '').toLowerCase();
        return nameA.localeCompare(nameB);
      });

      trainerRows.forEach((template) => {
        const row: (string | number | null)[] = [template.trainerName ?? ''];
        sortedTimes.forEach((time) => {
          const entries = template.slotCells.get(time) ?? [];
          row.push(entries.join('\n'));
        });
        BOOKING_TYPE_COLUMNS.forEach((column) => {
          const count = template.typeCounts[column];
          row.push(count ? String(count) : '');
        });
        worksheet.addRow(row);
      });
    });
  });

  if (workbook.worksheets.length === 0) {
    const worksheet = workbook.addWorksheet('EMPTY');
    worksheet.addRow(['DATE']);
  }

  return workbook;
};

const buildAttendanceWorkbook = async () => {
  const workbook = createWorkbook();
  const recaps = await getAttendanceRecaps();
  const entries = await getAttendanceEntries();

  const entriesByRecap = new Map<string, typeof entries>();
  for (const entry of entries) {
    const list = entriesByRecap.get(entry.recap_id) ?? [];
    list.push(entry);
    entriesByRecap.set(entry.recap_id, list);
  }

  const worksheet = workbook.addWorksheet('Attendance');
  const dayColumns = Array.from({ length: 31 }, (_, index) => `${index + 1}`);
  worksheet.addRow([
    'No',
    'Branch',
    'Invoice No.',
    'Customer',
    'Total Sessions',
    'Package',
    'Extra Sessions',
    'Periode',
    'Start',
    'Expired',
    ...dayColumns,
    'Total',
    'Session Remains',
  ]);

  recaps.forEach((recap, index) => {
    const recapEntries = entriesByRecap.get(recap.id) ?? [];
    const attendanceMap = new Map<number, string>();
    for (const entry of recapEntries) {
      const date = new Date(entry.attendance_date);
      if (!Number.isNaN(date.getTime())) {
        attendanceMap.set(date.getDate(), entry.value ?? '');
      }
    }

    const row: (string | number | null)[] = [
      index + 1,
      recap.branch,
      recap.invoice_no ?? '',
      recap.customer ?? '',
      recap.total_sessions ?? '',
      recap.package ?? '',
      recap.extra_sessions ?? '',
      recap.periode ?? '',
      recap.period_start ?? '',
      recap.period_end ?? '',
    ];

    for (let day = 1; day <= 31; day += 1) {
      row.push(attendanceMap.get(day) ?? '');
    }

    row.push(recap.summary_total ?? '');
    row.push(recap.session_remains ?? '');
    worksheet.addRow(row);
  });

  return workbook;
};

const buildMembershipWorkbook = async () => {
  const workbook = createWorkbook();
  const memberships = (await getMemberships()).filter((entry) => entry.lifecycle_status !== 'inactive');
  const grouped = new Map<string, ExcelJS.Worksheet>();

  const header = [
    'MONTH',
    'NO',
    'NAME',
    'JOIN DATE',
    'EXPIRED DATE',
    'TOTAL SESSION',
    'MINUTES SESSION',
    'PRICE',
    'TRIAL (F/P)',
    'NEW/RENEWAL',
    'Renew customer #',
    'AGE',
    'GENDER',
    'STATUS',
    'NOTES',
    'WHY BUY SESSION',
    'WHY BUY SESSION-Remarks',
    'WHY NOT RENEW (WITHDRAWAL)',
    'WHY NOT RENEW (WITHDRAWAL) - Remarks',
    'Recap Label',
  ];

  const ensureSheet = (label: string) => {
    if (!grouped.has(label)) {
      const worksheet = workbook.addWorksheet(truncateSheetName(label));
      worksheet.addRow(header);
      grouped.set(label, worksheet);
    }
    return grouped.get(label)!;
  };

  for (const ticket of memberships) {
    const branchLabel = ensureBranchLabel(ticket.branch ?? '', 'UNKNOWN');
    const sheetLabel = `${branchLabel} - BUY`;
    const worksheet = ensureSheet(sheetLabel);
    worksheet.addRow([
      stringifyDate(ticket.month),
      ticket.sequence_number ?? '',
      ticket.name ?? '',
      stringifyDate(ticket.join_date),
      stringifyDate(ticket.expired_date),
      ticket.total_session ?? '',
      ticket.minutes_session ?? '',
      ticket.price ?? '',
      ticket.trial_type ?? '',
      ticket.new_or_renewal ?? '',
      ticket.renew_customer_number ?? '',
      ticket.age ?? '',
      ticket.gender ?? '',
      ticket.status ?? '',
      ticket.notes ?? '',
      ticket.why_buy_session ?? '',
      ticket.why_buy_session_remarks ?? '',
      ticket.why_not_renew ?? '',
      ticket.why_not_renew_remarks ?? '',
      ticket.recap_label ?? '',
    ]);
  }

  if (workbook.worksheets.length === 0) {
    const worksheet = workbook.addWorksheet('EMPTY');
    worksheet.addRow(header);
  }

  return workbook;
};

const buildInactiveWorkbook = async () => {
  const workbook = createWorkbook();
  const members = (await getMemberships()).filter((entry) => entry.lifecycle_status === 'inactive');
  const grouped = new Map<string, ExcelJS.Worksheet>();

  const header = [
    'NO',
    'NAME',
    'JOIN DATE',
    'EXPIRED DATE',
    'TOTAL SESSION',
    'MINUTES SESSION',
    'TRIAL (F/P)',
    'NEW/RENEWAL',
    'AGE',
    'GENDER',
    'STATUS',
    'NOTES/REASON',
  ];

  const ensureSheet = (label: string) => {
    if (!grouped.has(label)) {
      const worksheet = workbook.addWorksheet(truncateSheetName(`${label} - INACTIVE`));
      worksheet.addRow(header);
      grouped.set(label, worksheet);
    }
    return grouped.get(label)!;
  };

  for (const member of members) {
    const label = ensureBranchLabel(member.branch ?? '', 'UNKNOWN');
    const worksheet = ensureSheet(label);
    worksheet.addRow([
      member.sequence_number ?? '',
      member.name ?? '',
      stringifyDate(member.join_date),
      stringifyDate(member.expired_date),
      member.total_session ?? '',
      member.minutes_session ?? '',
      member.trial_type ?? '',
      member.new_or_renewal ?? '',
      member.age ?? '',
      member.gender ?? '',
      member.status ?? '',
      member.notes ?? '',
    ]);
  }

  if (workbook.worksheets.length === 0) {
    const worksheet = workbook.addWorksheet('EMPTY');
    worksheet.addRow(header);
  }

  return workbook;
};

const buildManagementWorkbook = async () => {
  const workbook = createWorkbook();
  const storeKpis = await getStoreKpis();
  const kpiPhases = await getKpiPhases();

  const grouped = new Map<string, ExcelJS.Worksheet>();
  const header = [
    'Store',
    'Period',
    'Total Inquiry',
    'Trial Booking',
    'Ticket Buyers',
    'Ticket Buy Rate',
    'Membership',
    'Session',
    'Withdrawals',
    'Average visits/month',
    'Customer unit price',
    'One-session unit price',
    'Google Reviews',
    'Brochure distribution',
    'IG Reel Post',
    'Target Period',
  ];

  const ensureSheet = (branch: string) => {
    if (!grouped.has(branch)) {
      const worksheet = workbook.addWorksheet(truncateSheetName(`2025 KPI Management_${branch}`));
      worksheet.addRow(header);
      grouped.set(branch, worksheet);
    }
    return grouped.get(branch)!;
  };

  for (const kpi of storeKpis) {
    const branch = ensureBranchLabel(kpi.branch ?? '', 'UNKNOWN');
    const worksheet = ensureSheet(branch);
    worksheet.addRow([
      branch,
      stringifyDate(kpi.period),
  kpi.total_inquiry ?? '',
      kpi.trial_booking ?? '',
      kpi.ticket_buyers ?? '',
      kpi.ticket_buy_rate ?? '',
      kpi.membership ?? '',
      kpi.sessions ?? '',
      kpi.withdrawals ?? '',
      kpi.average_visits_per_month ?? '',
      kpi.customer_unit_price ?? '',
      kpi.one_session_unit_price ?? '',
      kpi.google_reviews ?? '',
      kpi.brochure_distribution ?? '',
      kpi.ig_reel_post ?? '',
      kpi.target_period ?? '',
    ]);
  }

  const kpiSheet = workbook.addWorksheet('Management KPI 3 Phase');
  kpiSheet.addRow([
    'Phase',
    'Target Duration Label',
    'Target Personnel',
    'Target Revenue',
    'Target Membership',
    'Target Sessions',
    'Target Hours',
    'Minimum Retention Rate',
    'Minimum Marketing Reach',
  ]);
  for (const phase of kpiPhases) {
    kpiSheet.addRow([
      phase.name,
      phase.target_duration_label ?? '',
      phase.target_personnel ?? '',
      phase.target_revenue ?? '',
      phase.target_membership ?? '',
      phase.target_sessions ?? '',
      phase.target_hours ?? '',
      phase.minimum_retention_rate ?? '',
      phase.minimum_marketing_reach ?? '',
    ]);
  }

  return workbook;
};

const buildOthersWorkbook = async () => {
  const workbook = createWorkbook();
  const worksheet = workbook.addWorksheet('Other Fields');
  worksheet.addRow(['Table', 'Field', 'Value Example']);

  const pool = getDbPool();
  const tables: Array<{ name: string; query: string; fields: string[]; exampleField?: string }> = [
    {
      name: 'trial_reservations',
      query:
        'SELECT id, member_id, trainer_id, channel, trial_category FROM trial_reservations WHERE member_id IS NOT NULL OR trainer_id IS NOT NULL LIMIT 5',
      fields: ['id', 'member_id', 'trainer_id', 'channel', 'trial_category'],
    },
    {
      name: 'members',
      query: 'SELECT id, name, branch, level, status FROM members LIMIT 5',
      fields: ['id', 'name', 'branch', 'level', 'status'],
    },
    {
      name: 'trainers',
      query: 'SELECT id, name, email, phone FROM trainers LIMIT 5',
      fields: ['id', 'name', 'email', 'phone'],
    },
    {
      name: 'store_kpis',
      query: 'SELECT id, total_inquiry FROM store_kpis LIMIT 5',
      fields: ['id', 'total_inquiry'],
    },
  ];

  for (const table of tables) {
    try {
      const result = await pool.query(table.query);
      for (const row of result.rows) {
        for (const field of table.fields) {
          if (field in row && row[field] !== undefined && row[field] !== null) {
            worksheet.addRow([table.name, field, String(row[field])]);
          }
        }
      }
    } catch (_error) {
      worksheet.addRow([table.name, 'error', 'Unable to fetch sample data']);
    }
  }

  return workbook;
};

const writeWorkbookToZip = async (zip: JSZip, filename: string, workbook: ExcelJS.Workbook) => {
  const data = await workbook.xlsx.writeBuffer();
  const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
  zip.file(filename, buffer, { binary: true });
};

const buildExcelArchive = async () => {
  const zip = new JSZip();
  await writeWorkbookToZip(zip, '2025 - TRIAL RESERVATION LIST (DATE IN).xlsx', await buildTrialReservationsWorkbook());
  await writeWorkbookToZip(zip, 'AUG.2025 - Booking List.xlsx', await buildBookingWorkbook());
  await writeWorkbookToZip(zip, 'KG 2025 - Attendance Recap.xlsx', await buildAttendanceWorkbook());
  await writeWorkbookToZip(zip, 'Ticket Buy + Inactive (Recap All)-PIK_KG .xlsx', await buildMembershipWorkbook());
  await writeWorkbookToZip(zip, 'Inactive Members.xlsx', await buildInactiveWorkbook());
  await writeWorkbookToZip(zip, 'Management Sheets.xlsx', await buildManagementWorkbook());
  await writeWorkbookToZip(zip, 'Others.xlsx', await buildOthersWorkbook());
  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  return buffer;
};

const buildTsvArchive = async () => {
  const zip = new JSZip();
  const pool = getDbPool();
  const tables = [
    'trial_reservations',
    'booking_slots',
    'attendance_recaps',
    'attendance_entries',
    'memberships',
    'store_kpis',
    'kpi_phases',
  ];

  for (const table of tables) {
    const result = await pool.query(`SELECT * FROM ${table}`);
    const headers = result.fields.map((field) => field.name);
    const lines = [headers.join('\t')];
    for (const row of result.rows) {
      const values = headers.map((header) => {
        const value = row[header];
        if (value === null || value === undefined) {
          return '';
        }
        if (value instanceof Date) {
          return value.toISOString();
        }
        if (typeof value === 'object') {
          return JSON.stringify(value);
        }
        return String(value);
      });
      lines.push(values.join('\t'));
    }
    zip.file(`${table}.tsv`, `${lines.join('\n')}\n`);
  }

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
};

const truncateTables = async (client: PoolClient, tableNames: string[]) => {
  for (const table of tableNames) {
    await client.query(`TRUNCATE TABLE ${table} CASCADE`);
  }
};

type TrialReservationRecord = {
  id: string;
  branch: string;
  sequence_number: number | null;
  trainer_name: string | null;
  intake_date: string;
  whatsapp: string | null;
  prospect_name: string;
  prospect_age: number | null;
  prospect_gender: string | null;
  prospect_location: string | null;
  trial_type: string | null;
  trial_fee_type: string | null;
  status: string;
  booking_date: string | null;
  booking_time: string | null;
  ticket_decision: string;
  discovery_source: string | null;
  content_interests: string;
  booking_reasons: string;
  buy_reasons: string;
  no_buy_reasons: string;
  notes: string | null;
  channel: string | null;
  created_at: string;
  updated_at: string;
  booking_date_raw: string | null;
  row_number: number;
};

const importTrialReservations = async (client: PoolClient, workbook: ExcelJS.Workbook) => {
  const records: TrialReservationRecord[] = [];

  workbook.worksheets.forEach((sheet) => {
    if (sheet.rowCount === 0) {
      return;
    }

    const headerInfo = findHeaderRowWithMarkers(sheet, ['TRAINER', 'DATE (IN)', 'NAME']);
    if (!headerInfo) {
      return;
    }

    const { rowNumber: headerRowNumber, lookup } = headerInfo;
    const columnOf = (...headers: string[]) => {
      for (const header of headers) {
        const column = lookup.get(normalizeHeaderText(header))?.[0];
        if (column) {
          return column;
        }
      }
      return undefined;
    };

    const sequenceColumn = columnOf('NO');
    const trainerColumn = columnOf('TRAINER');
    const intakeColumn = columnOf('DATE (IN)');
    const whatsappColumn = columnOf('WHATSAPP', 'WHATSAPP NUMBER');
    const nameColumn = columnOf('NAME');
    if (!intakeColumn || !nameColumn) {
      return;
    }

  const sheetBranchFallback = canonicalizeBranchLabel(sheet.name) ?? 'UNKNOWN';
  const rawBranchSegment = sheet.name.split('-').pop();
  const branch = ensureBranchLabel(rawBranchSegment, sheetBranchFallback);

    for (let rowNumber = headerRowNumber + 1; rowNumber <= sheet.rowCount; rowNumber += 1) {
      const row = sheet.getRow(rowNumber);
      const intakeDateNormalized = normalizeDateTime(row.getCell(intakeColumn).value);
      const intakeDate = ensureIsoTimestamp(intakeDateNormalized);
      const name = normalizeString(row.getCell(nameColumn).value);
      if (!intakeDate || !name) {
        continue;
      }

      const stringifyList = (value: unknown): string => JSON.stringify(normalizeListEntries(value));

      const status = normalizeString(row.getCell(columnOf('STATUS') ?? 12).value) || 'pending';
      const ticketDecision = normalizeString(row.getCell(columnOf('BUY TICKET') ?? 15).value) || 'undecided';

      const bookingCell = row.getCell(columnOf('DATE') ?? 13);
      const bookingDateNormalized = normalizeDateTime(bookingCell.value);
      const bookingDate = ensureIsoTimestamp(bookingDateNormalized);
      const bookingDateRaw = normalizeString(bookingCell.value) || null;

      records.push({
        id: uuid(),
        branch,
        sequence_number: sequenceColumn
          ? normalizeNumber(row.getCell(sequenceColumn).value)
          : normalizeNumber(row.getCell(2).value),
        trainer_name: trainerColumn ? normalizeString(row.getCell(trainerColumn).value) || null : null,
        intake_date: intakeDate,
        whatsapp: whatsappColumn ? normalizeString(row.getCell(whatsappColumn).value) || null : null,
        prospect_name: name,
        prospect_age: normalizeNumber(row.getCell(columnOf('AGE') ?? 7).value),
        prospect_gender: normalizeString(row.getCell(columnOf('GENDER') ?? 8).value) || null,
        prospect_location: normalizeString(row.getCell(columnOf('LOCATION') ?? 9).value) || null,
        trial_type: normalizeString(row.getCell(columnOf('TRIAL') ?? 10).value) || null,
        trial_fee_type: normalizeString(row.getCell(columnOf('F/P') ?? 11).value) || null,
        status,
        booking_date: bookingDate,
        booking_time: normalizeString(row.getCell(columnOf('TIME') ?? 14).value) || null,
        ticket_decision: ticketDecision,
        discovery_source: normalizeString(
          row.getCell(columnOf('WHY KNOW MANAGEMENT', 'WHY KNOW BE MORE') ?? 16).value,
        )
          || null,
        content_interests: stringifyList(row.getCell(columnOf('CONTENT INTEREST') ?? 17).value),
        booking_reasons: stringifyList(row.getCell(columnOf('WHY BOOKING TRIAL') ?? 18).value),
        buy_reasons: stringifyList(row.getCell(columnOf('WHY BUY TICKET') ?? 19).value),
        no_buy_reasons: stringifyList(row.getCell(columnOf('WHY NO BUY TICKET') ?? 20).value),
        notes: normalizeString(row.getCell(columnOf('NOTES') ?? 21).value) || null,
        channel: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        booking_date_raw: bookingDateRaw,
        row_number: rowNumber,
      });
    }
  });

  await truncateTables(client, ['trial_reservations']);

  if (process.env.DEBUG_DATA_SYNC === '1') {
    // eslint-disable-next-line no-console
    console.log('[data-sync] trial reservations parsed', records.length);
  }

  for (const record of records) {
    try {
      await client.query(
      `INSERT INTO trial_reservations (
        id, branch, member_id, trainer_id, sequence_number, trainer_name,
        prospect_name, prospect_age, prospect_gender, prospect_location,
        intake_date, booking_date, booking_time, trial_type, trial_category, trial_fee_type,
        channel, status, ticket_decision, whatsapp, discovery_source,
        content_interests, booking_reasons, buy_reasons, no_buy_reasons, notes, created_at, updated_at
      ) VALUES (
        $1,$2,NULL,NULL,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NULL,$13,$14,$15,$16,$17,$18,$19::jsonb,$20::jsonb,$21::jsonb,$22::jsonb,$23,$24,$25
      )`,
        [
          record.id,
          record.branch,
          record.sequence_number,
          record.trainer_name,
          record.prospect_name,
          record.prospect_age,
          record.prospect_gender,
          record.prospect_location,
          record.intake_date,
          record.booking_date,
          record.booking_time,
          record.trial_type,
          record.trial_fee_type,
          record.channel,
          record.status,
          record.ticket_decision,
          record.whatsapp,
          record.discovery_source,
          record.content_interests,
          record.booking_reasons,
          record.buy_reasons,
          record.no_buy_reasons,
          record.notes,
          record.created_at,
          record.updated_at,
        ],
      );
    } catch (error) {
      if ((error as { code?: string }).code === '22009') {
        const rawValue = record.booking_date_raw ?? record.booking_date ?? '';
        throw new ManagementWorkbookValidationError(
          `Tanggal trial tidak valid untuk "${record.prospect_name}" (cabang ${record.branch}, baris ${record.row_number}). Nilai yang diterima: "${rawValue || 'kosong'}". Perbaiki entri tersebut sebelum mengimpor ulang.`,
        );
      }
      if (process.env.DEBUG_DATA_SYNC === '1') {
        // eslint-disable-next-line no-console
        console.error('[data-sync] trial reservation insert failed', (error as Error).message);
      }
      throw error;
    }
  }

  if (process.env.DEBUG_DATA_SYNC === '1') {
    const check = await client.query('SELECT COUNT(*)::int AS count FROM trial_reservations');
    // eslint-disable-next-line no-console
    console.log('[data-sync] trial reservations inserted (txn)', check.rows[0]?.count ?? 0);
  }
};

const parseBranchFromTitle = (title: string, fallback: string): string => {
  const parts = title.split('-').map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0) {
    return fallback;
  }
  return parts[parts.length - 1] || fallback;
};

const importBookingSlots = async (
  client: PoolClient,
  workbookInput: ExcelJS.Workbook | ExcelJS.Workbook[],
): Promise<BookingImportResult> => {
  type SlotRecord = {
    id: string;
    branch: string;
    slot_date: string;
    start_time: string;
    slot_type: string;
    slot_status: string | null;
    trainer_name: string | null;
    notes: string | null;
    duration_minutes: number;
    is_done: boolean;
  };

  type ParticipantRecord = {
    id: string;
    slot_id: string;
    role: 'MEMBER' | 'TRAINER' | 'NOTE';
    name: string;
    outcome: string | null;
    raw_text: string | null;
  };

  const slotRecords: SlotRecord[] = [];
  const participantRecords: ParticipantRecord[] = [];

  const isPlausibleDate = (value: string | null | undefined): value is string => {
    if (!value) {
      return false;
    }
    const year = Number.parseInt(value.slice(0, 4), 10);
    if (!Number.isFinite(year)) {
      return false;
    }
    return year >= 2010 && year <= 2100;
  };

  const isSundayDate = (value: string | null | undefined): boolean => {
    if (!value) {
      return false;
    }
    const timestamp = Date.parse(`${value}T00:00:00Z`);
    if (Number.isNaN(timestamp)) {
      return false;
    }
    const date = new Date(timestamp);
    return date.getUTCDay() === 0;
  };

  const determineAggregatorColumns = (lookup: Map<string, number[]>): Map<string, number[]> => {
    const columns = new Map<string, number[]>();
    BOOKING_TYPE_MARKERS.forEach(({ canonical, variants }) => {
      const indices = variants
        .map((variant) => lookup.get(normalizeHeaderText(variant)) ?? [])
        .reduce<number[]>((accumulator, entries) => accumulator.concat(entries), []);
      if (indices.length > 0) {
        const uniqueIndices = Array.from(new Set(indices)).sort((a, b) => a - b);
        columns.set(canonical, uniqueIndices);
      }
    });
    return columns;
  };

  const findInitialDate = (sheet: ExcelJS.Worksheet, headerRowNumber: number): string | null => {
    for (let rowNumber = headerRowNumber - 1; rowNumber >= 1; rowNumber -= 1) {
      const candidate = normalizeDateOnly(sheet.getRow(rowNumber).getCell(1).value);
      if (isPlausibleDate(candidate)) {
        return candidate;
      }
    }
    return null;
  };

  const workbooks = Array.isArray(workbookInput) ? workbookInput : [workbookInput];

  workbooks.forEach((workbook) => {
    workbook.worksheets.forEach((sheet) => {
      if (sheet.rowCount === 0) {
        return;
      }

      // Find all header rows (time headers) in this sheet so we parse repeated blocks
      const headerRowNumbers: number[] = [];
      for (let r = 1; r <= sheet.rowCount; r += 1) {
        const row = sheet.getRow(r);
        let timeLabelCount = 0;
        let hasDateCell = false;
        row.eachCell({ includeEmpty: true }, (cell) => {
          const value = cell.value;
          if (typeof value === 'number') {
            return;
          }
          const label = normalizeTimeLabel(value);
          if (!label || label === '00:00') {
            return;
          }
          if (value instanceof Date || typeof value === 'string') {
            timeLabelCount += 1;
            if (value instanceof Date) {
              hasDateCell = true;
            }
          }
        });
        if (hasDateCell && timeLabelCount >= 6) {
          headerRowNumbers.push(r);
        }
      }

      if (headerRowNumbers.length === 0) {
        return;
      }

      // Filter out time-rows that do not have a date context above them. This avoids
      // treating floating time-only rows (which yield Excel's zero date like 1899-12-30)
      // as independent header blocks. Prefer header rows that have a valid date
      // in preceding rows (via findInitialDate). If none remain, fall back to all.
      const headerRowNumbersWithDate = headerRowNumbers.filter((r) => findInitialDate(sheet, r) !== null);
      const effectiveHeaderRows = headerRowNumbersWithDate.length > 0 ? headerRowNumbersWithDate : headerRowNumbers;

      const titleCell = normalizeString(sheet.getRow(1).getCell(1).value);
      const inferredBranch = canonicalizeBranchLabel(parseBranchFromTitle(titleCell, sheet.name));

      // Process each header block separately (headerRow -> nextHeaderRow-1)
      for (let hi = 0; hi < effectiveHeaderRows.length; hi += 1) {
        const headerRowNumber = effectiveHeaderRows[hi];
        const nextHeaderRowNumber = hi + 1 < effectiveHeaderRows.length ? effectiveHeaderRows[hi + 1] : sheet.rowCount + 1;

        const initialDate = findInitialDate(sheet, headerRowNumber);
        if (!initialDate) {
          if (process.env.DEBUG_DATA_SYNC === '1' && sheet.name.toUpperCase().includes('OCT')) {
            // eslint-disable-next-line no-console
            console.log('[data-sync] skip header (no date)', {
              sheet: sheet.name,
              headerRow: headerRowNumber,
            });
          }
          continue;
        }
        if (process.env.DEBUG_DATA_SYNC === '1' && sheet.name.toUpperCase().includes('OCT')) {
          // eslint-disable-next-line no-console
          console.log('[data-sync] header block', {
            sheet: sheet.name,
            headerRow: headerRowNumber,
            nextHeaderRowNumber,
            initialDate,
          });
        }
        const headerRow = sheet.getRow(headerRowNumber);

        const timeColumnStarts: Array<{ column: number; label: string }> = [];
        headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          const label = normalizeTimeLabel(cell.value);
          if (!label) {
            return;
          }
          timeColumnStarts.push({ column: colNumber, label });
        });

        if (process.env.DEBUG_DATA_SYNC === '1' && sheet.name.toUpperCase().includes('OCT')) {
          // eslint-disable-next-line no-console
          console.log('[data-sync] time columns', {
            sheet: sheet.name,
            headerRow: headerRowNumber,
            entries: timeColumnStarts.slice(0, 24),
          });
        }

        if (timeColumnStarts.length === 0) {
          continue;
        }

        timeColumnStarts.sort((a, b) => a.column - b.column);

        const lookup = buildHeaderLookup(headerRow);
        const aggregatorColumns = determineAggregatorColumns(lookup);
        const aggregatorColumnIndices = Array.from(aggregatorColumns.values()).flat();
        const firstAggregatorColumn =
          aggregatorColumnIndices.length > 0 ? Math.min(...aggregatorColumnIndices) : sheet.columnCount + 1;

        const timeColumnRanges = timeColumnStarts.map((entry, index) => {
          const nextStart = index + 1 < timeColumnStarts.length ? timeColumnStarts[index + 1].column : firstAggregatorColumn;
          const endColumn = Math.max(entry.column, nextStart - 1);
          return {
            label: entry.label,
            start: entry.column,
            end: endColumn,
          };
        });

        const relevantColumns = new Set<number>();
        relevantColumns.add(1);
        timeColumnRanges.forEach((range) => {
          for (let column = range.start; column <= range.end; column += 1) {
            relevantColumns.add(column);
          }
        });
        aggregatorColumnIndices.forEach((column) => {
          relevantColumns.add(column);
        });
        const relevantColumnList = Array.from(relevantColumns).sort((a, b) => a - b);

        const isSummaryTableHeaderRow = (row: ExcelJS.Row): boolean => {
          let markerCount = 0;
          row.eachCell({ includeEmpty: true }, (cell, columnNumber) => {
            if (columnNumber > firstAggregatorColumn + 5) {
              return;
            }
            const text = normalizeString(cell?.value);
            if (!text) {
              return;
            }
            const normalized = text.replace(/\s+/g, ' ').trim().toUpperCase();
            if (SUMMARY_TABLE_HEADER_MARKERS.has(normalized)) {
              markerCount += 1;
            }
          });
          return markerCount >= 3;
        };

        const isMergedContinuationRow = (row: ExcelJS.Row): boolean => {
          let hasMergedContent = false;
          for (const column of relevantColumnList) {
            const cell = row.getCell(column);
            const text = normalizeString(cell?.value);
            if (cell?.isMerged) {
              if (!cell.master) {
                return false;
              }
              const masterRowValue = cell.master.row as number | string | undefined;
              const masterRowNumber =
                typeof masterRowValue === 'number'
                  ? masterRowValue
                  : Number.parseInt(String(masterRowValue ?? ''), 10);
              if (Number.isNaN(masterRowNumber) || masterRowNumber >= row.number) {
                return false;
              }
              hasMergedContent = true;
              continue;
            }
            if (text) {
              return false;
            }
          }
          return hasMergedContent;
        };

        const extractSummaryValue = (values: number[]): number | null => {
          if (values.length === 0) {
            return null;
          }
          const total = values.reduce((acc, value) => acc + value, 0);
          return Number.isNaN(total) ? null : total;
        };

  let currentDate: string | null = initialDate;
        let currentTrainer: string | null = null;
        let currentBranch: string | null = canonicalizeBranchLabel(
          extractBranchFromColor(sheet.getRow(headerRowNumber).getCell(1)),
        );

        for (let rowNumber = headerRowNumber + 1; rowNumber < nextHeaderRowNumber; rowNumber += 1) {
          const row = sheet.getRow(rowNumber);
          if (isSummaryTableHeaderRow(row)) {
            if (process.env.DEBUG_DATA_SYNC === '1' && sheet.name.toUpperCase().includes('OCT')) {
              // eslint-disable-next-line no-console
              console.log('[data-sync] stop at summary table header', {
                sheet: sheet.name,
                row: rowNumber,
                currentDate,
              });
            }
            break;
          }
          if (isMergedContinuationRow(row)) {
            continue;
          }
          const firstCell = row.getCell(1);
          const rawFirstCell = firstCell.value;
          const dateCandidate = normalizeDateOnly(rawFirstCell);
          if (isPlausibleDate(dateCandidate)) {
            currentDate = dateCandidate;
          }

          if (!currentDate) {
            continue;
          }

          const isSunday = isSundayDate(currentDate);
          const firstCellText = normalizeString(rawFirstCell);
          const branchCandidate = canonicalizeBranchLabel(extractBranchFromColor(firstCell));
          if (branchCandidate) {
            currentBranch = branchCandidate;
          }

          if (firstCellText && !dateCandidate) {
            currentTrainer = firstCellText;
          }

          const trainerForRow = currentTrainer;
          const branchForRow = currentBranch ?? inferredBranch ?? 'UNKNOWN';

          const trainerSummaryToken = trainerForRow
            ? trainerForRow
                .normalize('NFKD')
                .replace(/[^A-Z0-9]/gi, '')
                .toUpperCase()
            : '';
          if (trainerSummaryToken && SUMMARY_TRAINER_MARKERS.has(trainerSummaryToken)) {
            if (process.env.DEBUG_DATA_SYNC === '1' && sheet.name.toUpperCase().includes('OCT')) {
              // eslint-disable-next-line no-console
              console.log('[data-sync] skip summary trainer row', {
                sheet: sheet.name,
                row: rowNumber,
                trainer: trainerForRow,
                currentDate,
              });
            }
            continue;
          }

          const cachedTimeCellTexts = new Map<number, string>();
          type TimeCellProbe = { column: number; value: ExcelJS.CellValue | null; text: string };
          const timeCellsForGuard: TimeCellProbe[] = [];
          timeColumnRanges.forEach((range) => {
            for (let column = range.start; column <= range.end; column += 1) {
              const cell = row.getCell(column);
              const cellValue = cell.value as ExcelJS.CellValue | null;
              const text = normalizeString(cellValue);
              const hasFormula = isFormulaValue(cellValue);
              if (!text && !hasFormula) {
                continue;
              }
              if (text) {
                cachedTimeCellTexts.set(column, text);
              }
              timeCellsForGuard.push({ column, value: cellValue, text });
            }
          });

          const looksLikeFormulaSummaryRow =
            timeCellsForGuard.length > 0 &&
            timeCellsForGuard.every(({ value, text }) => isFormulaValue(value) && !/[a-z]/i.test(text));

          const looksLikeNumericSummaryRow =
            timeCellsForGuard.length > 0 &&
            timeCellsForGuard.every(({ value, text }) => {
              if (/[a-z]/i.test(text)) {
                return false;
              }
              if (text) {
                if (isZeroLike(text)) {
                  return true;
                }
                const numeric = normalizeNumber(text);
                if (numeric !== null) {
                  return true;
                }
                return /^#(?:DIV\/0!|VALUE!|REF!|NAME\?|NULL!|NUM!|N\/A)$/iu.test(text);
              }
              return isFormulaValue(value);
            });

          if (looksLikeFormulaSummaryRow || looksLikeNumericSummaryRow) {
            if (process.env.DEBUG_DATA_SYNC === '1' && sheet.name.toUpperCase().includes('OCT')) {
              // eslint-disable-next-line no-console
              console.log('[data-sync] skip summary row', {
                sheet: sheet.name,
                row: rowNumber,
                trainer: trainerForRow,
                currentDate,
              });
            }
            continue;
          }

          const summaryNumbers = new Map<string, number>();
          const aggregatedSlotEntries: ParsedSlotEntry[] = [];
          aggregatorColumns.forEach((columns, key) => {
            const numericValues = columns
              .map((column) => normalizeNumber(row.getCell(column).value))
              .filter((value): value is number => value !== null);
            const total = extractSummaryValue(numericValues);
            if (total !== null) {
              summaryNumbers.set(key, total);
            }
          });

          let rowHasSlotEntries = false;

          // Helper to get merge width for a cell (returns 1 if not merged)
          const getCellMergeWidth = (cell: ExcelJS.Cell): number => {
            if (!cell.isMerged) {
              return 1;
            }
            // If this cell is part of a merge but not the master, skip it
            const cellColNum = typeof cell.col === 'number' ? cell.col : parseInt(String(cell.col), 10);
            if (cell.master) {
              const masterColNum = typeof cell.master.col === 'number' ? cell.master.col : parseInt(String(cell.master.col), 10);
              if (masterColNum !== cellColNum) {
                return 0; // Signal to skip this cell
              }
            }
            // Find the merge range for this cell
            const worksheet = cell.worksheet;
            const cellRowNum = typeof cell.row === 'number' ? cell.row : parseInt(String(cell.row), 10);
            for (const mergeRange of worksheet.model.merges ?? []) {
              const [startCell, endCell] = mergeRange.split(':');
              const startMatch = startCell.match(/([A-Z]+)(\d+)/);
              const endMatch = endCell.match(/([A-Z]+)(\d+)/);
              if (!startMatch || !endMatch) continue;
              
              const startCol = columnLetterToNumber(startMatch[1]);
              const startRow = parseInt(startMatch[2], 10);
              const endCol = columnLetterToNumber(endMatch[1]);
              const endRow = parseInt(endMatch[2], 10);
              
              if (cellRowNum >= startRow && cellRowNum <= endRow &&
                  cellColNum >= startCol && cellColNum <= endCol) {
                return endCol - startCol + 1;
              }
            }
            return 1;
          };

          // Helper to convert column letter to number (A=1, B=2, etc)
          const columnLetterToNumber = (letters: string): number => {
            let result = 0;
            for (let i = 0; i < letters.length; i++) {
              result = result * 26 + (letters.charCodeAt(i) - 64);
            }
            return result;
          };

          for (const range of timeColumnRanges) {
            // Track entries with their merge info for proper slot duration
            type SlotEntryWithMerge = {
              entries: ParsedSlotEntry[];
              column: number;
              mergeWidth: number;
              slotTypeOverride: string | null;
              hasColor: boolean;
            };
            const entriesWithMerge: SlotEntryWithMerge[] = [];

            for (let column = range.start; column <= range.end; column += 1) {
              if (trainerForRow && column === range.start && column === 1) {
                const trainerCellText = normalizeString(row.getCell(column).value);
                if (trainerCellText && trainerCellText === trainerForRow) {
                  continue;
                }
              }

              const cell = row.getCell(column);
              
              // Check merge width - if 0, this is a continuation of a merge, skip it
              const mergeWidth = getCellMergeWidth(cell);
              if (mergeWidth === 0) {
                continue;
              }

              const cachedText = cachedTimeCellTexts.get(column);
              const cellText = cachedText ?? normalizeString(cell.value);
              if (!cellText) {
                continue;
              }

              const slotTypeOverride = extractSlotTypeFromColor(cell);
              // Check if cell has any color fill - colored cells are considered "done"
              const cellHasColor = hasHighlightFill(cell);
              const parsedEntries = parseSlotCellEntries(cellText).map((entry) => {
                if (slotTypeOverride && entry.slotType !== slotTypeOverride) {
                  return {
                    ...entry,
                    slotType: slotTypeOverride,
                  };
                }
                return entry;
              });
              if (parsedEntries.length > 0) {
                entriesWithMerge.push({
                  entries: parsedEntries,
                  column,
                  mergeWidth,
                  slotTypeOverride,
                  hasColor: cellHasColor,
                });
              }
            }

            // Process entries - merged cells (width >= 2) create 1-hour slots,
            // non-merged cells (width = 1) create 30-minute slots
            for (const entryGroup of entriesWithMerge) {
              const slotEntries = entryGroup.entries;
              const is30MinSlot = entryGroup.mergeWidth === 1;
              
              const filteredSlotEntries = slotEntries.filter((entry) => {
                if (entry.slotStatus && entry.slotStatus.trim().toLowerCase() === 'leave') {
                  return false;
                }
                const effectiveParticipants = entry.participants.filter((p) => p.role !== 'NOTE');
                return effectiveParticipants.length > 0 || entry.note;
              });

              if (filteredSlotEntries.length === 0) {
                continue;
              }

              rowHasSlotEntries = true;
              aggregatedSlotEntries.push(...filteredSlotEntries);

              // Calculate time label based on column position and merge width
              // If it's a 30-min slot in the second half of the hour, add :30
              const baseTimeLabel = range.label; // e.g., "09:00"
              let effectiveTimeLabel = baseTimeLabel;
              
              // Check if this is in the second column of the time range (second half hour)
              if (is30MinSlot && entryGroup.column > range.start) {
                // This is a 30-min slot in the second half of the hour
                const [hours, mins] = baseTimeLabel.split(':').map(Number);
                effectiveTimeLabel = `${hours.toString().padStart(2, '0')}:30`;
              }

              // Create slot record
              const slotId = uuid();
              const slotTypes = filteredSlotEntries
                .map((e) => e.slotType)
                .filter((t): t is string => Boolean(t));
              const uniqueSlotTypes = [...new Set(slotTypes)];
              const slotType = uniqueSlotTypes.find((t) => t !== 'Paid session') ?? uniqueSlotTypes[0] ?? 'Paid session';

              const slotStatuses = filteredSlotEntries
                .map((e) => e.slotStatus)
                .filter((s): s is string => Boolean(s));
              const slotStatus = slotStatuses[0] ?? null;

              const noteParts: string[] = [];
              filteredSlotEntries.forEach((entry) => {
                if (entry.note) {
                  noteParts.push(entry.note);
                }
              });
              const combinedNotes = noteParts.length > 0 ? noteParts.join('\n') : null;

              slotRecords.push({
                id: slotId,
                branch: branchForRow,
                slot_date: currentDate!,
                start_time: effectiveTimeLabel,
                slot_type: slotType,
                slot_status: slotStatus,
                trainer_name: trainerForRow ?? null,
                notes: combinedNotes,
                duration_minutes: is30MinSlot ? 30 : 60,
                is_done: entryGroup.hasColor,
              });

              if (trainerForRow) {
                participantRecords.push({
                  id: uuid(),
                  slot_id: slotId,
                  role: 'TRAINER',
                  name: trainerForRow,
                  outcome: null,
                  raw_text: trainerForRow,
                });
              }

              filteredSlotEntries.forEach((entry) => {
                entry.participants.forEach((participant) => {
                  if (participant.role === 'TRAINER') {
                    return;
                  }
                  participantRecords.push({
                    id: uuid(),
                    slot_id: slotId,
                    role: participant.role,
                    name: participant.name,
                    outcome: participant.outcome,
                    raw_text: participant.rawText ?? participant.name,
                  });
                });
              });
            }
          }

          if (isSunday && !rowHasSlotEntries && summaryNumbers.size === 0) {
            if (process.env.DEBUG_DATA_SYNC === '1' && sheet.name.toUpperCase().includes('OCT')) {
              // eslint-disable-next-line no-console
              console.log('[data-sync] skip empty sunday row', {
                sheet: sheet.name,
                row: rowNumber,
                trainer: currentTrainer,
              });
            }
            continue;
          }

          // Summary totals are parsed for validation only. Aggregations now run directly on
          // booking_slots so we do not persist the derived recap rows here anymore.
        }
      }
    });
  });

  const participantsBySlot = new Map<string, ParticipantRecord[]>();
  participantRecords.forEach((participant) => {
    const current = participantsBySlot.get(participant.slot_id);
    if (current) {
      current.push(participant);
    } else {
      participantsBySlot.set(participant.slot_id, [participant]);
    }
  });

  const UNKNOWN_TRAINER_LABEL = 'Unknown Trainer';
  const DEFAULT_CLASS_DURATION_MINUTES = 60;
  const DEFAULT_CLASS_CAPACITY = 6;

  const toSlug = (value: string): string =>
    value
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-');
  const trainerNameToSeed = new Map<string, DerivedTrainerSeed>();
  const trainerSlugCounts = new Map<string, number>();
  const classSeedMap = new Map<
    string,
    {
      classData: DerivedClassSeed;
      roster: Map<string, { memberName: string; status: string | null; notes: string | null }>;
      notes: Set<string>;
    }
  >();

  const ensureTrainerSeed = (rawName: string | null | undefined): DerivedTrainerSeed => {
    const normalized = (rawName ?? '').trim();
    const name = normalized.length > 0 ? normalized : UNKNOWN_TRAINER_LABEL;
    const key = name.toLowerCase();
    const existing = trainerNameToSeed.get(key);
    if (existing) {
      return existing;
    }

    const baseSlugRaw = toSlug(name.toLowerCase());
    const baseSlug = baseSlugRaw.length > 0 ? baseSlugRaw : 'trainer';
    const count = trainerSlugCounts.get(baseSlug) ?? 0;
    const slug = count === 0 ? baseSlug : `${baseSlug}-${count + 1}`;
    trainerSlugCounts.set(baseSlug, count + 1);
    const seed: DerivedTrainerSeed = {
      id: `trainer-${slug}`,
      name,
      expertise: ['General'],
      evaluationScore: 0,
    };
    trainerNameToSeed.set(key, seed);
    return seed;
  };

  const deriveClassLevel = (slotType: string | null | undefined): string => {
    if (!slotType) {
      return 'General';
    }
    const normalized = slotType.toLowerCase();
    if (normalized.includes('trial')) {
      return 'Trial';
    }
    if (normalized.includes('group')) {
      return 'Group';
    }
    return 'General';
  };

  const combineDateAndTime = (
    dateText: string | null | undefined,
    timeText: string | null | undefined,
    durationMinutes: number = DEFAULT_CLASS_DURATION_MINUTES,
  ): { startIso: string; endIso: string } | null => {
    if (!dateText || !timeText) {
      return null;
    }
    const trimmedTime = timeText.trim();
    const match = trimmedTime.match(/^(\d{1,2}):(\d{2})$/);
    if (!match) {
      return null;
    }
    const hours = Number.parseInt(match[1], 10);
    const minutes = Number.parseInt(match[2], 10);
    if (Number.isNaN(hours) || Number.isNaN(minutes)) {
      return null;
    }

    const isoLocal = `${dateText}T${match[1].padStart(2, '0')}:${match[2]}:00+07:00`;
    const startDate = new Date(isoLocal);
    if (Number.isNaN(startDate.getTime())) {
      return null;
    }
    if (startDate.getUTCFullYear() < 2010) {
      return null;
    }
    const endDate = new Date(startDate.getTime() + durationMinutes * 60 * 1000);
    return {
      startIso: startDate.toISOString(),
      endIso: endDate.toISOString(),
    };
  };

  slotRecords.forEach((slot) => {
    const trainerSeed = ensureTrainerSeed(slot.trainer_name);
    const schedule = combineDateAndTime(slot.slot_date, slot.start_time, slot.duration_minutes);
    if (!schedule) {
      return;
    }
  const branch = canonicalizeBranchLabel(slot.branch) ?? slot.branch?.trim() ?? null;
    const key = [trainerSeed.id, branch ?? '', slot.slot_date ?? '', slot.start_time ?? '', slot.slot_type ?? '']
      .map((value) => value ?? '')
      .join('::');

    let entry = classSeedMap.get(key);
    if (!entry) {
      const classId = `class-${createHash('sha1').update(key).digest('hex').slice(0, 12)}`;
      const titleBase = slot.slot_type?.trim().length ? slot.slot_type.trim() : 'Session';
      entry = {
        classData: {
          id: classId,
          title: trainerSeed.name ? `${titleBase} - ${trainerSeed.name}` : titleBase,
          trainerId: trainerSeed.id,
          branch: branch || undefined,
          startTime: schedule.startIso,
          endTime: schedule.endIso,
          enrolledMembers: 0,
          capacity: DEFAULT_CLASS_CAPACITY,
          level: deriveClassLevel(slot.slot_type),
          isDone: slot.is_done,
        },
        roster: new Map(),
        notes: new Set(),
      };
      classSeedMap.set(key, entry);
    } else {
      // If any slot in this group is done, mark the class as done
      if (slot.is_done && !entry.classData.isDone) {
        entry.classData.isDone = true;
      }
    }

    if (slot.notes && slot.notes.trim().length > 0) {
      entry.notes.add(slot.notes.trim());
    }
    if (slot.slot_status && slot.slot_status.trim().length > 0) {
      entry.notes.add(`Status: ${slot.slot_status.trim()}`);
    }

    const participants = participantsBySlot.get(slot.id) ?? [];
    participants.forEach((participant) => {
      if (participant.role === 'MEMBER') {
        const memberName = (participant.name ?? '').trim();
        if (!memberName) {
          return;
        }
        const rosterKey = memberName.toLowerCase();
        const status = participant.outcome ? participant.outcome.trim() || null : null;
        const rawText = participant.raw_text ? participant.raw_text.trim() : null;
        const notes = rawText && rawText.toLowerCase() !== memberName.toLowerCase() ? rawText : null;
        const existing = entry!.roster.get(rosterKey);
        if (existing) {
          if (!existing.status && status) {
            existing.status = status;
          }
          if (!existing.notes && notes) {
            existing.notes = notes;
          }
        } else {
          entry!.roster.set(rosterKey, {
            memberName,
            status,
            notes,
          });
        }
      } else if (participant.role === 'NOTE') {
        const noteText = (participant.name ?? participant.raw_text ?? '').trim();
        if (noteText) {
          entry!.notes.add(noteText);
        }
      }
    });
  });

  const derivedTrainerSeeds = Array.from(trainerNameToSeed.values());
  const derivedClassSeeds: DerivedClassSeed[] = [];
  const derivedClassRosters: DerivedClassRosterSeed[] = [];

  classSeedMap.forEach((entry) => {
    const rosterEntries = Array.from(entry.roster.values());
    entry.classData.enrolledMembers = rosterEntries.length;
    if (rosterEntries.length > entry.classData.capacity) {
      entry.classData.capacity = rosterEntries.length;
    }
    if (entry.notes.size > 0) {
      entry.classData.notes = Array.from(entry.notes).join('\n');
    }
    derivedClassSeeds.push(entry.classData);
    if (rosterEntries.length > 0) {
      derivedClassRosters.push({
        classId: entry.classData.id,
        entries: rosterEntries,
      });
    }
  });

  derivedClassSeeds.sort((a, b) => a.startTime.localeCompare(b.startTime));

  if (process.env.DEBUG_DATA_SYNC === '1') {
    // eslint-disable-next-line no-console
    console.log('[data-sync] parsed booking slots - counts:', {
      slotRecords: slotRecords.length,
      participantRecords: participantRecords.length,
      derivedClassSeeds: derivedClassSeeds.length,
      derivedClassRosters: derivedClassRosters.length,
    });
    // print small samples to help debugging
    // eslint-disable-next-line no-console
    console.log('[data-sync] sample slotRecords:', slotRecords.slice(0, 10));
    // eslint-disable-next-line no-console
    console.log('[data-sync] sample participantRecords:', participantRecords.slice(0, 20));
  }

  await truncateTables(client, ['booking_slot_participants', 'booking_slot_summaries', 'booking_slots']);

  for (const record of slotRecords) {
    await client.query(
      `INSERT INTO booking_slots (
        id, branch, slot_date, start_time, slot_type, slot_status, trainer_name, notes
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        record.id,
        record.branch,
        record.slot_date,
        record.start_time,
        record.slot_type,
        record.slot_status,
        record.trainer_name,
        record.notes,
      ],
    );
  }

  for (const participant of participantRecords) {
    await client.query(
      `INSERT INTO booking_slot_participants (
        id, slot_id, role, name, outcome, raw_text
      ) VALUES ($1,$2,$3,$4,$5,$6)`,
      [participant.id, participant.slot_id, participant.role, participant.name, participant.outcome, participant.raw_text],
    );
  }

  return {
    trainerSeeds: derivedTrainerSeeds,
    classSeeds: derivedClassSeeds,
    classRosters: derivedClassRosters,
  };
};

const importAttendance = async (client: PoolClient, workbook: ExcelJS.Workbook) => {
  const recaps: Array<{
    id: string;
    branch: string;
    invoice_no: string | null;
    customer: string | null;
    total_sessions: number | null;
    package: string | null;
    extra_sessions: number | null;
    periode: string | null;
    period_start: string | null;
    period_end: string | null;
    summary_total: number | null;
    session_remains: number | null;
  }> = [];
  const entries: Array<{
    id: string;
    recap_id: string;
    attendance_date: string;
    value: string | null;
  }> = [];

  workbook.worksheets.forEach((sheet) => {
    if (sheet.rowCount === 0) {
      return;
    }

    const headerInfo = findHeaderRowWithMarkers(sheet, ['Branch', 'Invoice No.', 'Customer']);
    if (!headerInfo) {
      return;
    }

    const { rowNumber: headerRowNumber, lookup } = headerInfo;
    const branchColumn = lookup.get('BRANCH')?.[0];
    if (!branchColumn) {
      return;
    }

    const invoiceColumn = lookup.get('INVOICE NO.')?.[0];
    const customerColumn = lookup.get('CUSTOMER')?.[0];
    const totalSessionsColumn = lookup.get('TOTAL SESSIONS')?.[0];
    const packageColumn = lookup.get('PACKAGE')?.[0];
    const extraSessionsColumn = lookup.get('EXTRA SESSIONS')?.[0];
    const totalColumn = lookup.get('TOTAL')?.[0];
    const sessionRemainsColumn = lookup.get('SESSION REMAINS')?.[0];
    const periodeColumns = lookup.get('PERIODE') ?? [];
  const periodLabelColumn = periodeColumns[0];
  const periodStartColumn = periodeColumns[0];
  const periodEndColumn = periodeColumns.length > 1 ? periodeColumns[1] : undefined;

    const headerRow = sheet.getRow(headerRowNumber);
    const attendanceColumns: number[] = [];
    headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      const header = normalizeHeaderText(cell.value);
      if (header.startsWith('ATTENDANCE IN')) {
        attendanceColumns.push(colNumber);
      }
    });

    for (let rowNumber = headerRowNumber + 1; rowNumber <= sheet.rowCount; rowNumber += 1) {
      const row = sheet.getRow(rowNumber);
      const branch = canonicalizeBranchLabel(row.getCell(branchColumn).value);
      if (!branch) {
        continue;
      }

      const recapId = uuid();
      const periodStart = periodStartColumn
        ? normalizeDateOnly(row.getCell(periodStartColumn).value)
        : null;
      const periodEnd = periodEndColumn ? normalizeDateOnly(row.getCell(periodEndColumn).value) : null;
      const labelCellValue = periodLabelColumn ? row.getCell(periodLabelColumn).value : undefined;
      let periodeLabel = '';
      if (labelCellValue) {
        if (typeof labelCellValue === 'string') {
          periodeLabel = normalizeString(labelCellValue);
        } else if (periodLabelColumn && periodLabelColumn !== periodStartColumn) {
          periodeLabel = normalizeString(labelCellValue);
        }
      }
      if (!periodeLabel && periodStart) {
        periodeLabel = formatMonthLabel(`${periodStart}T00:00:00.000Z`);
      }

      recaps.push({
        id: recapId,
        branch,
        invoice_no: invoiceColumn ? normalizeString(row.getCell(invoiceColumn).value) || null : null,
        customer: customerColumn ? normalizeString(row.getCell(customerColumn).value) || null : null,
        total_sessions: totalSessionsColumn
          ? clampInteger(normalizeNumber(row.getCell(totalSessionsColumn).value))
          : null,
        package: packageColumn ? normalizeString(row.getCell(packageColumn).value) || null : null,
        extra_sessions: extraSessionsColumn
          ? clampInteger(normalizeNumber(row.getCell(extraSessionsColumn).value))
          : null,
  periode: periodeLabel || null,
        period_start: periodStart,
        period_end: periodEnd,
        summary_total: totalColumn ? normalizeNumber(row.getCell(totalColumn).value) : null,
        session_remains: sessionRemainsColumn
          ? clampInteger(normalizeNumber(row.getCell(sessionRemainsColumn).value))
          : null,
      });

      if (periodStart) {
        const baseDate = new Date(`${periodStart}T00:00:00.000Z`);
        attendanceColumns.forEach((column, index) => {
          const value = normalizeString(row.getCell(column).value);
          if (!value) {
            return;
          }
          const attendanceDate = new Date(baseDate);
          attendanceDate.setUTCDate(index + 1);
          entries.push({
            id: uuid(),
            recap_id: recapId,
            attendance_date: attendanceDate.toISOString().slice(0, 10),
            value,
          });
        });
      }
    }
  });

  await truncateTables(client, ['attendance_entries', 'attendance_recaps']);

  if (recaps.length === 0) {
    return;
  }

  for (const recap of recaps) {
    await client.query(
      `INSERT INTO attendance_recaps (
        id, branch, invoice_no, customer, total_sessions, package, extra_sessions,
        periode, period_start, period_end, summary_total, session_remains, created_at, updated_at
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW(),NOW()
      )`,
      [
        recap.id,
        recap.branch,
        recap.invoice_no,
        recap.customer,
        recap.total_sessions,
        recap.package,
        recap.extra_sessions,
        recap.periode,
        recap.period_start,
        recap.period_end,
        recap.summary_total,
        recap.session_remains,
      ],
    );
  }

  for (const entry of entries) {
    await client.query(
      `INSERT INTO attendance_entries (id, recap_id, attendance_date, value)
       VALUES ($1,$2,$3,$4)`,
      [entry.id, entry.recap_id, entry.attendance_date, entry.value],
    );
  }
};

const extractMembershipRecords = (workbook: ExcelJS.Workbook, lifecycleStatus: 'active' | 'inactive') => {
  const records: Array<Record<string, unknown>> = [];

  workbook.worksheets.forEach((sheet) => {
    if (sheet.rowCount < 2) {
      return;
    }

  const sheetBranchFallback = canonicalizeBranchLabel(sheet.name) ?? sheet.name;
  const branchSegment = sheet.name.split('-')[0] ?? sheet.name;
  const branch = ensureBranchLabel(branchSegment, sheetBranchFallback);
    const startColumn = lifecycleStatus === 'active' ? 3 : 2;

    for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
      const row = sheet.getRow(rowNumber);
      const name = normalizeString(row.getCell(startColumn).value);
      if (!name) {
        continue;
      }

      if (lifecycleStatus === 'active') {
        records.push({
          id: uuid(),
          branch,
          lifecycle_status: lifecycleStatus,
          month: normalizeDateOnly(row.getCell(1).value),
          sequence_number: clampInteger(normalizeNumber(row.getCell(2).value)),
          name,
          join_date: normalizeDateOnly(row.getCell(4).value),
          expired_date: normalizeDateOnly(row.getCell(5).value),
          total_session: clampInteger(normalizeNumber(row.getCell(6).value)),
          minutes_session: clampInteger(normalizeNumber(row.getCell(7).value)),
          price: normalizeNumber(row.getCell(8).value),
          trial_type: normalizeString(row.getCell(9).value) || null,
          new_or_renewal: normalizeString(row.getCell(10).value) || null,
          renew_customer_number: clampInteger(normalizeNumber(row.getCell(11).value)),
          age: clampInteger(normalizeNumber(row.getCell(12).value)),
          gender: normalizeString(row.getCell(13).value) || null,
          status: normalizeString(row.getCell(14).value) || null,
          notes: normalizeString(row.getCell(15).value) || null,
          why_buy_session: normalizeString(row.getCell(16).value) || null,
          why_buy_session_remarks: normalizeString(row.getCell(17).value) || null,
          why_not_renew: normalizeString(row.getCell(18).value) || null,
          why_not_renew_remarks: normalizeString(row.getCell(19).value) || null,
          recap_label: normalizeString(row.getCell(20).value) || null,
        });
      } else {
        records.push({
          id: uuid(),
          branch,
          lifecycle_status: lifecycleStatus,
          month: null,
          sequence_number: clampInteger(normalizeNumber(row.getCell(1).value)),
          name,
          join_date: normalizeDateOnly(row.getCell(3).value),
          expired_date: normalizeDateOnly(row.getCell(4).value),
          total_session: clampInteger(normalizeNumber(row.getCell(5).value)),
          minutes_session: clampInteger(normalizeNumber(row.getCell(6).value)),
          price: null,
          trial_type: normalizeString(row.getCell(7).value) || null,
          new_or_renewal: normalizeString(row.getCell(8).value) || null,
          renew_customer_number: null,
          age: clampInteger(normalizeNumber(row.getCell(9).value)),
          gender: normalizeString(row.getCell(10).value) || null,
          status: normalizeString(row.getCell(11).value) || null,
          notes: normalizeString(row.getCell(12).value) || null,
          why_buy_session: null,
          why_buy_session_remarks: null,
          why_not_renew: null,
          why_not_renew_remarks: null,
          recap_label: null,
        });
      }
    }
  });

  return records;
};

const importMemberships = async (
  client: PoolClient,
  activeWorkbook: ExcelJS.Workbook,
  inactiveWorkbook: ExcelJS.Workbook,
) => {
  const activeRecords = extractMembershipRecords(activeWorkbook, 'active');
  const inactiveRecords = extractMembershipRecords(inactiveWorkbook, 'inactive');
  const records = [...activeRecords, ...inactiveRecords];

  await truncateTables(client, ['memberships']);

  for (const record of records) {
    await client.query(
      `INSERT INTO memberships (
        id, branch, lifecycle_status, month, sequence_number, name, join_date,
        expired_date, total_session, minutes_session, price, trial_type, new_or_renewal,
        renew_customer_number, age, gender, status, notes, why_buy_session,
        why_buy_session_remarks, why_not_renew, why_not_renew_remarks, recap_label
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23
      )`,
      [
        record.id,
        record.branch,
        record.lifecycle_status,
        record.month,
        record.sequence_number,
        record.name,
        record.join_date,
        record.expired_date,
        record.total_session,
        record.minutes_session,
        record.price,
        record.trial_type,
        record.new_or_renewal,
        record.renew_customer_number,
        record.age,
        record.gender,
        record.status,
        record.notes,
        record.why_buy_session,
        record.why_buy_session_remarks,
        record.why_not_renew,
        record.why_not_renew_remarks,
        record.recap_label,
      ],
    );
  }
};

type StoreMetricKey = keyof Pick<StoreKpiRow,
  | 'total_inquiry'
  | 'trial_booking'
  | 'ticket_buyers'
  | 'ticket_buy_rate'
  | 'membership'
  | 'sessions'
  | 'withdrawals'
  | 'average_visits_per_month'
  | 'google_reviews'
  | 'brochure_distribution'
  | 'ig_reel_post'
>;

type StoreRecordSeed = {
  record: StoreKpiRow;
  context: string;
};

const KPI_MATRIX_METRIC_MATCHERS: Array<{ field: StoreMetricKey; match: (label: string) => boolean }> = [
  { field: 'total_inquiry', match: (label) => label.includes('TOTAL INQUIRY') },
  { field: 'trial_booking', match: (label) => label.includes('TRIAL BOOKING') },
  { field: 'ticket_buyers', match: (label) => label.includes('TICKET BUYERS') },
  { field: 'ticket_buy_rate', match: (label) => label.includes('TICKET BUY RATE') },
  { field: 'membership', match: (label) => label.includes('MEMBERSHIP PERSON') },
  { field: 'sessions', match: (label) => label.startsWith('TOTAL SESSION') },
  { field: 'withdrawals', match: (label) => label.includes('NON RENEWAL') },
  { field: 'average_visits_per_month', match: (label) => label.includes('AVERAGE VISITS') },
  { field: 'google_reviews', match: (label) => label.includes('GOOGLE REVIEWS') },
  { field: 'brochure_distribution', match: (label) => label.includes('BROCHURE DISTRIBUTION') },
  { field: 'ig_reel_post', match: (label) => label.includes('IG REEL POST') },
];

const findMatrixAxisRows = (sheet: ExcelJS.Worksheet): { yearRow: number; monthRow: number } | null => {
  for (let rowNumber = 1; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const marker = normalizeHeaderText(sheet.getRow(rowNumber).getCell(1).value);
    if (marker === 'MONTHLY') {
      const yearRow = rowNumber - 1;
      if (yearRow >= 1) {
        return { yearRow, monthRow: rowNumber };
      }
    }
  }
  return null;
};

const isMatrixStoreSheet = (sheet: ExcelJS.Worksheet): boolean => findMatrixAxisRows(sheet) !== null;

const buildMetricRowMap = (sheet: ExcelJS.Worksheet, startRow: number): Map<StoreMetricKey, number> => {
  const map = new Map<StoreMetricKey, number>();
  for (let rowNumber = startRow; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const label = normalizeHeaderText(sheet.getRow(rowNumber).getCell(1).value);
    if (!label) {
      continue;
    }
    for (const matcher of KPI_MATRIX_METRIC_MATCHERS) {
      if (!map.has(matcher.field) && matcher.match(label)) {
        map.set(matcher.field, rowNumber);
      }
    }
  }
  return map;
};

const getMetricValueFromMap = (
  sheet: ExcelJS.Worksheet,
  rowMap: Map<StoreMetricKey, number>,
  field: StoreMetricKey,
  column: number,
): number | null => {
  const rowIndex = rowMap.get(field);
  if (!rowIndex) {
    return null;
  }
  const row = sheet.getRow(rowIndex);
  return normalizeNumber(row.getCell(column).value);
};

const extractMatrixStoreRecords = (sheet: ExcelJS.Worksheet): StoreRecordSeed[] => {
  const axis = findMatrixAxisRows(sheet);
  if (!axis) {
    return [];
  }

  let branch = canonicalizeBranchLabel(sheet.getRow(3).getCell(1).value);
  if (!branch) {
    for (let rowNumber = 1; rowNumber < axis.monthRow; rowNumber += 1) {
      const candidateRaw = normalizeString(sheet.getRow(rowNumber).getCell(1).value);
      if (!candidateRaw) {
        continue;
      }
      const candidateUpper = candidateRaw.toUpperCase();
      if (['STORE', 'BRANCH', 'MONTHLY'].includes(candidateUpper)) {
        continue;
      }
      const candidateNormalized = canonicalizeBranchLabel(candidateRaw);
      if (candidateNormalized) {
        branch = candidateNormalized;
      } else {
        branch = candidateRaw;
      }
      break;
    }
  }
  if (!branch) {
    branch = ensureBranchLabel(sheet.name, sheet.name);
  }

  const rowMap = buildMetricRowMap(sheet, axis.monthRow + 1);
  const seeds: StoreRecordSeed[] = [];
  const yearRow = sheet.getRow(axis.yearRow);
  const monthRow = sheet.getRow(axis.monthRow);
  const asInteger = (value: number | null): number | null => {
    if (value === null || value === undefined) {
      return null;
    }
    return clampInteger(Math.round(value));
  };

  for (let column = 2; column <= sheet.columnCount; column += 1) {
    const year = clampInteger(normalizeNumber(yearRow.getCell(column).value));
    const month = clampInteger(normalizeNumber(monthRow.getCell(column).value));
    if (year === null || month === null) {
      continue;
    }
    if (month < 1 || month > 12) {
      continue;
    }
    const periodDate = new Date(Date.UTC(year, month - 1, 1));
    if (Number.isNaN(periodDate.getTime())) {
      continue;
    }
    const period = periodDate.toISOString().slice(0, 10);

    const record: StoreKpiRow = {
      id: uuid(),
      branch,
      period,
      total_inquiry: asInteger(getMetricValueFromMap(sheet, rowMap, 'total_inquiry', column)),
      trial_booking: asInteger(getMetricValueFromMap(sheet, rowMap, 'trial_booking', column)),
      ticket_buyers: asInteger(getMetricValueFromMap(sheet, rowMap, 'ticket_buyers', column)),
      ticket_buy_rate: getMetricValueFromMap(sheet, rowMap, 'ticket_buy_rate', column),
      membership: asInteger(getMetricValueFromMap(sheet, rowMap, 'membership', column)),
      sessions: asInteger(getMetricValueFromMap(sheet, rowMap, 'sessions', column)),
      withdrawals: asInteger(getMetricValueFromMap(sheet, rowMap, 'withdrawals', column)),
      average_visits_per_month: getMetricValueFromMap(sheet, rowMap, 'average_visits_per_month', column),
      customer_unit_price: null,
      one_session_unit_price: null,
      google_reviews: asInteger(getMetricValueFromMap(sheet, rowMap, 'google_reviews', column)),
      brochure_distribution: asInteger(getMetricValueFromMap(sheet, rowMap, 'brochure_distribution', column)),
      ig_reel_post: asInteger(getMetricValueFromMap(sheet, rowMap, 'ig_reel_post', column)),
      target_period: null,
    };

    seeds.push({
      record,
      context: `sheet "${sheet.name}" column ${column}`,
    });
  }

  return seeds;
};

const extractLegacyStoreRecords = (sheet: ExcelJS.Worksheet): StoreRecordSeed[] => {
  const seeds: StoreRecordSeed[] = [];
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const branchRaw = normalizeString(row.getCell(1).value);
    if (!branchRaw || ['STORE', 'BRANCH'].includes(branchRaw.toUpperCase())) {
      continue;
    }

    const branch = canonicalizeBranchLabel(branchRaw) ?? branchRaw;

    const periodValue = normalizeDateOnly(row.getCell(2).value);
    if (!periodValue) {
      throw new ManagementWorkbookValidationError(
        `Unable to parse KPI period on row ${rowNumber} (sheet="${sheet.name}", branch="${branch}"). Ensure the value is a valid date. Raw: ${JSON.stringify(row.getCell(2).value)}`,
      );
    }

    const record: StoreKpiRow = {
      id: uuid(),
      branch,
      period: periodValue,
      total_inquiry: normalizeNumber(row.getCell(3).value),
      trial_booking: normalizeNumber(row.getCell(4).value),
      ticket_buyers: normalizeNumber(row.getCell(5).value),
      ticket_buy_rate: normalizeNumber(row.getCell(6).value),
      membership: normalizeNumber(row.getCell(7).value),
      sessions: normalizeNumber(row.getCell(8).value),
      withdrawals: normalizeNumber(row.getCell(9).value),
      average_visits_per_month: normalizeNumber(row.getCell(10).value),
      customer_unit_price: normalizeNumber(row.getCell(11).value),
      one_session_unit_price: normalizeNumber(row.getCell(12).value),
      google_reviews: normalizeNumber(row.getCell(13).value),
      brochure_distribution: normalizeNumber(row.getCell(14).value),
      ig_reel_post: normalizeNumber(row.getCell(15).value),
      target_period: normalizeString(row.getCell(16).value) || null,
    };

    seeds.push({
      record,
      context: `sheet "${sheet.name}" row ${rowNumber}`,
    });
  }

  return seeds;
};

const importManagementSheets = async (
  client: PoolClient,
  workbook: ExcelJS.Workbook,
): Promise<ManagementImportSummary> => {
  const storeSheets = workbook.worksheets.filter((sheet) =>
    normalizeHeaderText(sheet.name).includes('KPI MANAGEMENT'),
  );
  if (storeSheets.length === 0) {
    throw new ManagementWorkbookValidationError(
      'Management workbook does not include a sheet containing "KPI Management".',
    );
  }

  const storeSeeds: StoreRecordSeed[] = [];
  storeSheets.forEach((sheet) => {
    const seeds = isMatrixStoreSheet(sheet)
      ? extractMatrixStoreRecords(sheet)
      : extractLegacyStoreRecords(sheet);
    storeSeeds.push(...seeds);
  });

  if (storeSeeds.length === 0) {
    throw new ManagementWorkbookValidationError(
      'The KPI sheets do not contain any rows with branch and period values.',
    );
  }

  const storeRecords: StoreKpiRow[] = [];
  const coverageMap = new Map<
    string,
    {
      branchLabel: string;
      rowCount: number;
      firstPeriod: string | null;
      lastPeriod: string | null;
      missingCustomerUnitPrice: number;
      missingOneSessionUnitPrice: number;
    }
  >();
  const phasesRecords: Array<Record<string, unknown>> = [];
  const branchKeySet = new Set<string>();
  const duplicateTracker = new Map<string, string>();

  const ensureNonNegative = (
    value: number | null,
    field: string,
    context: { branch: string; period: string; source: string },
  ) => {
    if (value !== null && value < 0) {
      throw new ManagementWorkbookValidationError(
        `Negative value for ${field} detected (branch="${context.branch}", period="${context.period}", source=${context.source}).`,
      );
    }
  };
  const integerOrNull = (value: number | null): number | null => (value === null ? null : clampInteger(value));

  for (const { record, context } of storeSeeds) {
    const rawBranch = normalizeString(record.branch);
    if (!rawBranch) {
      continue;
    }
    const branch = canonicalizeBranchLabel(rawBranch) ?? rawBranch;
    const periodValue = record.period;
    if (!periodValue) {
      continue;
    }
    const branchKey = branch.replace(/\s+/g, ' ').trim().toLowerCase();
    branchKeySet.add(branchKey);

    const duplicateKey = `${branchKey}::${periodValue}`;
    if (duplicateTracker.has(duplicateKey)) {
      const previous = duplicateTracker.get(duplicateKey);
      throw new ManagementWorkbookValidationError(
        `Duplicate KPI entry for branch "${branch}" and period "${periodValue}" (${previous} and ${context}).`,
      );
    }
    duplicateTracker.set(duplicateKey, context);

    const totals: Record<string, number | null> = {
      total_inquiry: integerOrNull(record.total_inquiry ?? null),
      trial_booking: integerOrNull(record.trial_booking ?? null),
      ticket_buyers: integerOrNull(record.ticket_buyers ?? null),
      ticket_buy_rate: record.ticket_buy_rate ?? null,
      membership: integerOrNull(record.membership ?? null),
      sessions: integerOrNull(record.sessions ?? null),
      withdrawals: integerOrNull(record.withdrawals ?? null),
      average_visits_per_month: record.average_visits_per_month ?? null,
      customer_unit_price: record.customer_unit_price ?? null,
      one_session_unit_price: record.one_session_unit_price ?? null,
      google_reviews: integerOrNull(record.google_reviews ?? null),
      brochure_distribution: integerOrNull(record.brochure_distribution ?? null),
      ig_reel_post: integerOrNull(record.ig_reel_post ?? null),
    };

    Object.entries(totals).forEach(([field, value]) => {
      ensureNonNegative(value, field, { branch, period: periodValue, source: context });
    });

    storeRecords.push({ ...record, branch });

    const coverageKey = branch;
    const coverage =
      coverageMap.get(coverageKey) ?? {
        branchLabel: branch,
        rowCount: 0,
        firstPeriod: null,
        lastPeriod: null,
        missingCustomerUnitPrice: 0,
        missingOneSessionUnitPrice: 0,
      };
    coverage.rowCount += 1;
    if (!coverage.firstPeriod || periodValue < coverage.firstPeriod) {
      coverage.firstPeriod = periodValue;
    }
    if (!coverage.lastPeriod || periodValue > coverage.lastPeriod) {
      coverage.lastPeriod = periodValue;
    }
    if (totals.customer_unit_price === null) {
      coverage.missingCustomerUnitPrice += 1;
    }
    if (totals.one_session_unit_price === null) {
      coverage.missingOneSessionUnitPrice += 1;
    }
    coverageMap.set(coverageKey, coverage);
  }

  if (storeRecords.length === 0) {
    throw new ManagementWorkbookValidationError(
      'The KPI sheets do not contain any rows with branch and period values.',
    );
  }

  const phasesSheet =
    workbook.worksheets.find((sheet) => {
      const normalized = sheet.name.toUpperCase();
      return normalized.includes('KPI') && normalized.includes('3') && normalized.includes('PHASE');
    }) ?? null;

  if (phasesSheet) {
    for (let rowNumber = 2; rowNumber <= phasesSheet.rowCount; rowNumber += 1) {
      const row = phasesSheet.getRow(rowNumber);
      const name = normalizeString(row.getCell(1).value);
      const highlighted = hasHighlightFill(row.getCell(1));
      if (!name) {
        continue;
      }
      if (!highlighted) {
        continue;
      }
      phasesRecords.push({
        id: uuid(),
        name,
        target_duration_label: normalizeString(row.getCell(2).value) || null,
        target_personnel: normalizeNumber(row.getCell(3).value),
        target_revenue: normalizeNumber(row.getCell(4).value),
        target_membership: normalizeNumber(row.getCell(5).value),
        target_sessions: normalizeNumber(row.getCell(6).value),
        target_hours: normalizeNumber(row.getCell(7).value),
        minimum_retention_rate: normalizeNumber(row.getCell(8).value),
        minimum_marketing_reach: normalizeNumber(row.getCell(9).value),
      });
    }
  }

  await truncateTables(client, ['branch_metadata', 'kpi_phases', 'store_kpis']);

  for (const record of storeRecords) {
    await client.query(
      `INSERT INTO store_kpis (
        id, branch, period, total_inquiry, trial_booking, ticket_buyers,
        ticket_buy_rate, membership, sessions, withdrawals, average_visits_per_month,
        customer_unit_price, one_session_unit_price, google_reviews, brochure_distribution,
        ig_reel_post, target_period
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17
      )`,
      [
        record.id,
        record.branch,
        record.period,
        record.total_inquiry,
        record.trial_booking,
        record.ticket_buyers,
        record.ticket_buy_rate,
        record.membership,
        record.sessions,
        record.withdrawals,
        record.average_visits_per_month,
        record.customer_unit_price,
        record.one_session_unit_price,
        record.google_reviews,
        record.brochure_distribution,
        record.ig_reel_post,
        record.target_period,
      ],
    );
  }

  for (const record of phasesRecords) {
    await client.query(
      `INSERT INTO kpi_phases (
        id, name, target_duration_label, target_personnel, target_revenue, target_membership,
        target_sessions, target_hours, minimum_retention_rate, minimum_marketing_reach
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10
      )`,
      [
        record.id,
        record.name,
        record.target_duration_label,
        record.target_personnel,
        record.target_revenue,
        record.target_membership,
        record.target_sessions,
        record.target_hours,
        record.minimum_retention_rate,
        record.minimum_marketing_reach,
      ],
    );
  }

  const kpiCoverage: BranchKpiCoverage[] = Array.from(coverageMap.values())
    .map((stats) => ({
      branch: stats.branchLabel,
      rowCount: stats.rowCount,
      firstPeriod: stats.firstPeriod,
      lastPeriod: stats.lastPeriod,
      missingCustomerUnitPrice: stats.missingCustomerUnitPrice,
      missingOneSessionUnitPrice: stats.missingOneSessionUnitPrice,
    }))
    .sort((a, b) => a.branch.localeCompare(b.branch));

  return {
    storeRecordCount: storeRecords.length,
    phaseRecordCount: phasesRecords.length,
    branchCount: branchKeySet.size,
    kpiCoverage,
  };
};

const importPortalFixtures = async (client: PoolClient, workbook: ExcelJS.Workbook): Promise<PortalFixtureSeeds> => {
  const normalizeSheetName = (value: string): string => value.replace(/\s+/g, ' ').trim().toUpperCase();
  const findSheet = (candidates: string[]): ExcelJS.Worksheet | undefined => {
    const normalizedCandidates = candidates.map(normalizeSheetName);
    return workbook.worksheets.find((sheet) => normalizedCandidates.includes(normalizeSheetName(sheet.name)));
  };
  const getHeaderValue = (row: ExcelJS.Row, lookup: Map<string, number[]>, header: string) => {
    const normalized = normalizeHeaderText(header);
    const indices = lookup.get(normalized);
    if (!indices || indices.length === 0) {
      return undefined;
    }
    return row.getCell(indices[0]).value;
  };
  const parseList = (value: unknown): string[] => {
    const text = normalizeString(value);
    if (!text) {
      return [];
    }
    return text
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
  };
  const coerceStatus = (value: unknown): ScheduleChangeRequestStatus => {
    const normalized = normalizeString(value).toLowerCase();
    if (normalized === 'approved') {
      return 'approved';
    }
    if (normalized === 'rejected') {
      return 'rejected';
    }
    if (normalized === 'manager_review' || normalized === 'manager-review' || normalized === 'manager review') {
      return 'manager_review';
    }
    return 'pending';
  };
  const coerceInvoiceStatus = (value: unknown): InvoiceStatus | undefined => {
    const normalized = normalizeString(value).toLowerCase();
    if (normalized === 'draft' || normalized === 'sent' || normalized === 'paid' || normalized === 'overdue') {
      return normalized as InvoiceStatus;
    }
    return undefined;
  };
  const parseInvoiceItems = (value: unknown): InvoiceItem[] => {
    if (!value) {
      return [];
    }
    if (Array.isArray(value)) {
      return value
        .map((entry) => {
          if (!entry) {
            return null;
          }
          if (typeof entry === 'object') {
            const record = entry as Record<string, unknown>;
            const description = normalizeString(record.description ?? record.name);
            if (!description) {
              return null;
            }
            const quantityValue = normalizeNumber(record.quantity ?? record.qty) ?? 1;
            const unitPriceValue = normalizeNumber(record.unitPrice ?? record.price) ?? 0;
            return {
              description,
              quantity: Math.max(0, Number(quantityValue)),
              unitPrice: Math.max(0, Number(unitPriceValue)),
            } as InvoiceItem;
          }
          if (typeof entry === 'string') {
            const parts = entry.split('|').map((part) => part.trim());
            if (parts[0]) {
              const quantityValue = Number(parts[1] ?? '1');
              const priceValue = Number(parts[2] ?? '0');
              return {
                description: parts[0],
                quantity: Number.isFinite(quantityValue) ? quantityValue : 1,
                unitPrice: Number.isFinite(priceValue) ? priceValue : 0,
              } as InvoiceItem;
            }
          }
          return null;
        })
        .filter((item): item is InvoiceItem => Boolean(item && item.description));
    }
    const text = normalizeString(value);
    if (!text) {
      return [];
    }
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        return parseInvoiceItems(parsed);
      }
    } catch (_error) {
      const segments = text
        .split(/\r?\n|;/)
        .map((segment) => segment.trim())
        .filter((segment) => segment.length > 0);

      return segments
        .map((segment) => {
          const parts = segment.split('|').map((part) => part.trim());
          if (!parts[0]) {
            return null;
          }
          const quantityValue = Number(parts[1] ?? '1');
          const priceValue = Number(parts[2] ?? '0');
          return {
            description: parts[0],
            quantity: Number.isFinite(quantityValue) ? quantityValue : 1,
            unitPrice: Number.isFinite(priceValue) ? priceValue : 0,
          } as InvoiceItem;
        })
        .filter((item): item is InvoiceItem => Boolean(item && item.description));
    }
    return [];
  };
  const coercePaymentMethod = (value: unknown): FinancePaymentSeed['method'] => {
    const normalized = normalizeString(value).toLowerCase();
    if (normalized === 'cash' || normalized === 'qris' || normalized === 'transfer') {
      return normalized as FinancePaymentSeed['method'];
    }
    return undefined;
  };

  const seeds: PortalFixtureSeeds = {};

  const membersSheet = findSheet(['MEMBERS']);
  const feedbackSheet = findSheet(['MEMBER FEEDBACKS']);
  if (membersSheet) {
    const lookup = buildHeaderLookup(membersSheet.getRow(1));
    const members: Array<{
      id: string;
      name: string;
      branch: string;
      level: string;
      guardianContact: string;
      whatsapp?: string;
      email?: string;
      age?: number;
      gender?: string;
      location?: string;
      trialType?: string;
      status: string;
      membershipTier?: string;
      membershipExpiresAt?: string;
      attendanceRate: number;
      motivations: string[];
      medicalNotes?: string;
      referralSource?: string;
      intakeNotes?: string;
      tags: string[];
      createdAt: string;
      updatedAt: string;
    }> = [];

    for (let rowNumber = 2; rowNumber <= membersSheet.rowCount; rowNumber += 1) {
      const row = membersSheet.getRow(rowNumber);
      const name = normalizeString(getHeaderValue(row, lookup, 'Name'));
      if (!name) {
        continue;
      }

      const id = normalizeString(getHeaderValue(row, lookup, 'ID')) || uuid();
      const attendanceValue = normalizeNumber(getHeaderValue(row, lookup, 'Attendance Rate')) ?? 0;
      const attendanceRate = (() => {
        if (!Number.isFinite(attendanceValue)) {
          return 0;
        }
        if (attendanceValue > 1) {
          return Math.min(Number((attendanceValue / 100).toFixed(4)), 1);
        }
        return Math.max(0, Math.min(attendanceValue, 1));
      })();
      const timestamp = new Date().toISOString();

      const whatsappValue = normalizeString(getHeaderValue(row, lookup, 'WhatsApp'));
      const emailValue = normalizeString(getHeaderValue(row, lookup, 'Email'));
      const medicalNotesValue = normalizeString(getHeaderValue(row, lookup, 'Medical Notes'));
      const referralSourceValue = normalizeString(getHeaderValue(row, lookup, 'Referral Source'));
      const intakeNotesValue = normalizeString(getHeaderValue(row, lookup, 'Intake Notes'));

      members.push({
        id,
        name,
        branch: ensureBranchLabel(getHeaderValue(row, lookup, 'Branch'), 'PIK'),
        level: normalizeString(getHeaderValue(row, lookup, 'Level')) || 'General',
        guardianContact: normalizeString(getHeaderValue(row, lookup, 'Guardian Contact')) || 'Unknown',
        whatsapp: whatsappValue || undefined,
        email: emailValue || undefined,
        age: (() => {
          const value = normalizeNumber(getHeaderValue(row, lookup, 'Age'));
          return value === null ? undefined : Number(value);
        })(),
        gender: (() => {
          const value = normalizeString(getHeaderValue(row, lookup, 'Gender'));
          return value || undefined;
        })(),
        location: (() => {
          const value = normalizeString(getHeaderValue(row, lookup, 'Location'));
          return value || undefined;
        })(),
        trialType: (() => {
          const value = normalizeString(getHeaderValue(row, lookup, 'Trial Type'));
          return value || undefined;
        })(),
        status: normalizeString(getHeaderValue(row, lookup, 'Status')) || 'Active',
        membershipTier: (() => {
          const value = normalizeString(getHeaderValue(row, lookup, 'Membership Tier'));
          return value || undefined;
        })(),
        membershipExpiresAt: (() => {
          const value = normalizeDateOnly(getHeaderValue(row, lookup, 'Membership Expires At'));
          return value ?? undefined;
        })(),
        attendanceRate,
        motivations: parseList(getHeaderValue(row, lookup, 'Motivations')),
        medicalNotes: medicalNotesValue || undefined,
        referralSource: referralSourceValue || undefined,
        intakeNotes: intakeNotesValue || undefined,
        tags: parseList(getHeaderValue(row, lookup, 'Tags')),
        createdAt: timestamp,
        updatedAt: timestamp,
      });
    }

  // Truncating `members` with CASCADE also truncates `trial_reservations`, undoing the earlier import.
  await client.query('DELETE FROM member_feedbacks');
  await client.query('DELETE FROM members');

    for (const member of members) {
      await client.query(
        `INSERT INTO members (
          id, name, branch, level, guardian_contact, whatsapp, email, age, gender,
          location, trial_type, status, membership_tier, membership_expires_at, attendance_rate,
          motivations, medical_notes, referral_source, intake_notes, tags, created_at, updated_at
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18,$19,$20,$21::jsonb,$22,$23
        )`,
        [
          member.id,
          member.name,
          member.branch,
          member.level,
          member.guardianContact,
          member.whatsapp ?? null,
          member.email ?? null,
          member.age ?? null,
          member.gender ?? null,
          member.location ?? null,
          member.trialType ?? null,
          member.status,
          member.membershipTier ?? null,
          member.membershipExpiresAt ?? null,
          member.attendanceRate,
          JSON.stringify(member.motivations),
          member.medicalNotes ?? null,
          member.referralSource ?? null,
          member.intakeNotes ?? null,
          JSON.stringify(member.tags),
          member.createdAt,
          member.updatedAt,
        ],
      );
    }

    if (feedbackSheet) {
      const feedbackLookup = buildHeaderLookup(feedbackSheet.getRow(1));
      const memberIds = new Set(members.map((entry) => entry.id));
      for (let rowNumber = 2; rowNumber <= feedbackSheet.rowCount; rowNumber += 1) {
        const row = feedbackSheet.getRow(rowNumber);
        const memberId = normalizeString(getHeaderValue(row, feedbackLookup, 'Member ID'));
        const message = normalizeString(getHeaderValue(row, feedbackLookup, 'Message'));
        if (!memberId || !memberIds.has(memberId) || !message) {
          continue;
        }

        const feedbackId = normalizeString(getHeaderValue(row, feedbackLookup, 'ID')) || uuid();
        const confirmedBy = normalizeString(getHeaderValue(row, feedbackLookup, 'Confirmed By')) || 'Coach';
        const createdAt = normalizeDateTime(getHeaderValue(row, feedbackLookup, 'Created At')) ?? new Date().toISOString();

        await client.query(
          `INSERT INTO member_feedbacks (id, member_id, message, confirmed_by, created_at)
           VALUES ($1,$2,$3,$4,$5)`,
          [feedbackId, memberId, message, confirmedBy, createdAt],
        );
      }
    }
  }

  const trainersSheet = findSheet(['TRAINERS']);
  if (trainersSheet) {
    const lookup = buildHeaderLookup(trainersSheet.getRow(1));
    const entries: NonNullable<PortalFixtureSeeds['trainers']> = [];

    for (let rowNumber = 2; rowNumber <= trainersSheet.rowCount; rowNumber += 1) {
      const row = trainersSheet.getRow(rowNumber);
      const name = normalizeString(getHeaderValue(row, lookup, 'Name'));
      if (!name) {
        continue;
      }
      const expertise = parseList(getHeaderValue(row, lookup, 'Expertise'));
      if (expertise.length === 0) {
        expertise.push('General');
      }

      const evaluationValue = normalizeNumber(getHeaderValue(row, lookup, 'Evaluation Score')) ?? 0;
      const emailValue = normalizeString(getHeaderValue(row, lookup, 'Email'));
      const phoneValue = normalizeString(getHeaderValue(row, lookup, 'Phone'));

      entries.push({
        id: normalizeString(getHeaderValue(row, lookup, 'ID')) || uuid(),
        name,
        expertise,
        evaluationScore: Number.isFinite(evaluationValue) ? Number(evaluationValue) : 0,
        email: emailValue || undefined,
        phone: phoneValue || undefined,
      });
    }

    seeds.trainers = entries;
  }

  const classSheet = findSheet(['CLASSES']);
  if (classSheet) {
    const lookup = buildHeaderLookup(classSheet.getRow(1));
    const classes: NonNullable<PortalFixtureSeeds['classes']> = [];

    for (let rowNumber = 2; rowNumber <= classSheet.rowCount; rowNumber += 1) {
      const row = classSheet.getRow(rowNumber);
      const title = normalizeString(getHeaderValue(row, lookup, 'Title'));
      const trainerId = normalizeString(getHeaderValue(row, lookup, 'Trainer ID'));
      const startTime = normalizeDateTime(getHeaderValue(row, lookup, 'Start Time'));
      const endTime = normalizeDateTime(getHeaderValue(row, lookup, 'End Time'));
      if (!title || !trainerId || !startTime || !endTime) {
        continue;
      }

      const enrolled = normalizeNumber(getHeaderValue(row, lookup, 'Enrolled Members')) ?? 0;
      const capacity = normalizeNumber(getHeaderValue(row, lookup, 'Capacity')) ?? 1;
      const substituteTrainerId = normalizeString(getHeaderValue(row, lookup, 'Substitute Trainer ID'));
      const notesValue = normalizeString(getHeaderValue(row, lookup, 'Notes'));

      classes.push({
        id: normalizeString(getHeaderValue(row, lookup, 'ID')) || uuid(),
        title,
        trainerId,
        startTime,
        endTime,
        enrolledMembers: Math.max(0, Math.round(enrolled)),
        capacity: Math.max(1, Math.round(capacity)),
        level: normalizeString(getHeaderValue(row, lookup, 'Level')) || 'General',
        notes: notesValue || undefined,
        substituteTrainerId: substituteTrainerId || undefined,
      });
    }

    seeds.classes = classes;
  }

  const trainerChangesSheet = findSheet(['TRAINER CHANGE REQUESTS']);
  if (trainerChangesSheet) {
    const lookup = buildHeaderLookup(trainerChangesSheet.getRow(1));
    const changes: NonNullable<PortalFixtureSeeds['trainerChanges']> = [];

    for (let rowNumber = 2; rowNumber <= trainerChangesSheet.rowCount; rowNumber += 1) {
      const row = trainerChangesSheet.getRow(rowNumber);
      const trainerId = normalizeString(getHeaderValue(row, lookup, 'Trainer ID'));
      const classId = normalizeString(getHeaderValue(row, lookup, 'Class ID'));
      const reason = normalizeString(getHeaderValue(row, lookup, 'Reason'));
      if (!trainerId || !classId || !reason) {
        continue;
      }

      changes.push({
        id: normalizeString(getHeaderValue(row, lookup, 'ID')) || uuid(),
        trainerId,
        classId,
        reason,
        status: coerceStatus(getHeaderValue(row, lookup, 'Status')),
        submittedAt: normalizeDateTime(getHeaderValue(row, lookup, 'Submitted At')) ?? new Date().toISOString(),
        submittedByRole: 'trainer',
        submittedByTrainerId: trainerId,
      });
    }

    seeds.trainerChanges = changes;
  }

  const evaluationsSheet = findSheet(['TRAINER EVALUATIONS']);
  if (evaluationsSheet) {
    const lookup = buildHeaderLookup(evaluationsSheet.getRow(1));
    const evaluations: NonNullable<PortalFixtureSeeds['trainerEvaluations']> = [];

    for (let rowNumber = 2; rowNumber <= evaluationsSheet.rowCount; rowNumber += 1) {
      const row = evaluationsSheet.getRow(rowNumber);
      const trainerId = normalizeString(getHeaderValue(row, lookup, 'Trainer ID'));
      const memberId = normalizeString(getHeaderValue(row, lookup, 'Member ID'));
      const notes = normalizeString(getHeaderValue(row, lookup, 'Notes'));
      if (!trainerId || !memberId || !notes) {
        continue;
      }

      const healthStatus = normalizeString(getHeaderValue(row, lookup, 'Health Status'));
      evaluations.push({
        id: normalizeString(getHeaderValue(row, lookup, 'ID')) || uuid(),
        trainerId,
        memberId,
        notes,
        healthStatus: healthStatus || undefined,
        createdAt: normalizeDateTime(getHeaderValue(row, lookup, 'Created At')) ?? new Date().toISOString(),
      });
    }

    seeds.trainerEvaluations = evaluations;
  }

  const schedulingChangesSheet = findSheet(['SCHEDULING CHANGE REQUESTS']);
  if (schedulingChangesSheet) {
    const lookup = buildHeaderLookup(schedulingChangesSheet.getRow(1));
    const changeRequests: NonNullable<PortalFixtureSeeds['schedulingChanges']> = [];

    for (let rowNumber = 2; rowNumber <= schedulingChangesSheet.rowCount; rowNumber += 1) {
      const row = schedulingChangesSheet.getRow(rowNumber);
      const classId = normalizeString(getHeaderValue(row, lookup, 'Class ID'));
      const requestedBy = normalizeString(getHeaderValue(row, lookup, 'Requested By'));
      const reason = normalizeString(getHeaderValue(row, lookup, 'Reason'));
      if (!classId || !requestedBy || !reason) {
        continue;
      }

      changeRequests.push({
        id: normalizeString(getHeaderValue(row, lookup, 'ID')) || uuid(),
        classId,
        requestedBy,
        reason,
        proposedTime: normalizeDateTime(getHeaderValue(row, lookup, 'Proposed Time')) ?? undefined,
        status: coerceStatus(getHeaderValue(row, lookup, 'Status')),
        submittedAt: normalizeDateTime(getHeaderValue(row, lookup, 'Submitted At')) ?? new Date().toISOString(),
        decidedAt: normalizeDateTime(getHeaderValue(row, lookup, 'Decided At')) ?? undefined,
        decidedBy: (() => {
          const value = normalizeString(getHeaderValue(row, lookup, 'Decided By'));
          return value || undefined;
        })(),
        submittedByRole: (() => {
          const value = normalizeString(getHeaderValue(row, lookup, 'Submitted By Role'));
          if (value && ['trainer', 'management', 'system'].includes(value.toLowerCase())) {
            return value.toLowerCase() as 'trainer' | 'management' | 'system';
          }
          return 'management';
        })(),
        submittedByTrainerId: normalizeString(getHeaderValue(row, lookup, 'Submitted By Trainer ID')) || undefined,
      });
    }

    seeds.schedulingChanges = changeRequests;
  }

  const financeInvoicesSheet = findSheet(['FINANCE INVOICES', 'INVOICES']);
  if (financeInvoicesSheet) {
    const lookup = buildHeaderLookup(financeInvoicesSheet.getRow(1));
    const invoices: FinanceInvoiceSeed[] = [];

    for (let rowNumber = 2; rowNumber <= financeInvoicesSheet.rowCount; rowNumber += 1) {
      const row = financeInvoicesSheet.getRow(rowNumber);
      const memberId = normalizeString(getHeaderValue(row, lookup, 'Member ID'));
      const issuedAt = normalizeDateTime(getHeaderValue(row, lookup, 'Issued At'));
      const dueAt = normalizeDateTime(getHeaderValue(row, lookup, 'Due At'));
      if (!memberId || !issuedAt || !dueAt) {
        continue;
      }

      const amountValue = normalizeNumber(getHeaderValue(row, lookup, 'Amount'));
      const items = parseInvoiceItems(getHeaderValue(row, lookup, 'Items'));
      const status = coerceInvoiceStatus(getHeaderValue(row, lookup, 'Status'));
      const notesValue = normalizeString(getHeaderValue(row, lookup, 'Notes'));

      const invoice: FinanceInvoiceSeed = {
        memberId,
        issuedAt,
        dueAt,
      };

      const id = normalizeString(getHeaderValue(row, lookup, 'ID'));
      if (id) {
        invoice.id = id;
      }
      if (amountValue !== null && Number.isFinite(amountValue)) {
        invoice.amount = Number(amountValue);
      }
      if (status) {
        invoice.status = status;
      }
      if (items.length > 0) {
        invoice.items = items;
      }
      if (notesValue) {
        invoice.notes = notesValue;
      }

      invoices.push(invoice);
    }

    if (invoices.length > 0) {
      seeds.financeInvoices = invoices;
    }
  }

  const financePaymentsSheet = findSheet(['FINANCE PAYMENTS', 'INVOICE PAYMENTS', 'PAYMENTS']);
  if (financePaymentsSheet) {
    const lookup = buildHeaderLookup(financePaymentsSheet.getRow(1));
    const payments: FinancePaymentSeed[] = [];

    for (let rowNumber = 2; rowNumber <= financePaymentsSheet.rowCount; rowNumber += 1) {
      const row = financePaymentsSheet.getRow(rowNumber);
      const invoiceId = normalizeString(getHeaderValue(row, lookup, 'Invoice ID'));
      const amountValue = normalizeNumber(getHeaderValue(row, lookup, 'Amount'));
      if (!invoiceId || amountValue === null || !Number.isFinite(amountValue)) {
        continue;
      }

      const payment: FinancePaymentSeed = {
        invoiceId,
        amount: Number(amountValue),
      };

      const paymentId = normalizeString(getHeaderValue(row, lookup, 'ID'));
      if (paymentId) {
        payment.id = paymentId;
      }

      const paidAt = normalizeDateTime(getHeaderValue(row, lookup, 'Paid At'));
      if (paidAt) {
        payment.paidAt = paidAt;
      }

      const method = coercePaymentMethod(getHeaderValue(row, lookup, 'Method'));
      if (method) {
        payment.method = method;
      }

      payments.push(payment);
    }

    if (payments.length > 0) {
      seeds.financePayments = payments;
    }
  }

  const financeCommissionsSheet = findSheet(['FINANCE COMMISSIONS', 'COMMISSIONS']);
  if (financeCommissionsSheet) {
    const lookup = buildHeaderLookup(financeCommissionsSheet.getRow(1));
    const commissions: FinanceCommissionSeed[] = [];

    for (let rowNumber = 2; rowNumber <= financeCommissionsSheet.rowCount; rowNumber += 1) {
      const row = financeCommissionsSheet.getRow(rowNumber);
      const staffEmail = normalizeString(getHeaderValue(row, lookup, 'Staff Email'));
      const period = normalizeString(getHeaderValue(row, lookup, 'Period'));
      const amountValue = normalizeNumber(getHeaderValue(row, lookup, 'Amount'));
      if (!staffEmail || !period || amountValue === null || !Number.isFinite(amountValue)) {
        continue;
      }

      const commission: FinanceCommissionSeed = {
        staffEmail,
        period,
        amount: Number(amountValue),
      };

      const commissionId = normalizeString(getHeaderValue(row, lookup, 'ID'));
      if (commissionId) {
        commission.id = commissionId;
      }

      const status = normalizeString(getHeaderValue(row, lookup, 'Status')).toLowerCase();
      if (status === 'approved' || status === 'paid' || status === 'calculated') {
        commission.status = status as FinanceCommissionSeed['status'];
      }

      commissions.push(commission);
    }

    if (commissions.length > 0) {
      seeds.financeCommissions = commissions;
    }
  }

  return seeds;
};

const buildTsvParser = (buffer: Buffer) => {
  const content = buffer.toString('utf8');
  const [headerLine, ...lines] = content.split(/\r?\n/).filter(Boolean);
  const headers = headerLine.split('\t');
  const rows = lines.map((line) => {
    const values = line.split('\t');
    const record: Record<string, string> = {};
    headers.forEach((header, index) => {
      record[header] = values[index] ?? '';
    });
    return record;
  });
  return { headers, rows };
};

const importTsvTables = async (client: PoolClient, files: Record<string, Buffer>) => {
  const tableNames = Object.keys(files);
  await truncateTables(client, tableNames.map((name) => name.replace('.tsv', '')));

  for (const [filename, buffer] of Object.entries(files)) {
    const tableName = filename.replace('.tsv', '');
    const { headers, rows } = buildTsvParser(buffer);
    for (const row of rows) {
      const columns = headers.map((header) => header);
      const values = headers.map((header) => {
        const raw = row[header];
        if (raw === undefined || raw === null) {
          return null;
        }
        if (typeof raw === 'string') {
          const trimmed = raw.trim();
          return trimmed.length === 0 ? null : raw;
        }
        return raw;
      });
      const placeholders = headers.map((_, idx) => `$${idx + 1}`);
      await client.query(
        `INSERT INTO ${tableName} (${columns.join(',')}) VALUES (${placeholders.join(',')})`,
        values,
      );
    }
  }
};

export const DataSyncService = {
  async exportExcelArchive(): Promise<Buffer> {
    return buildExcelArchive();
  },

  async exportTsvArchive(): Promise<Buffer> {
    return buildTsvArchive();
  },

  async importExcelArchive(buffer: Buffer): Promise<ManagementImportSummary> {
    const zip = await JSZip.loadAsync(buffer);
    const entries = collectZipEntries(zip);

    const trialWorkbook = await loadWorkbookFromArchive(zip, entries, {
      names: ['2025 - TRIAL RESERVATION LIST (DATE IN).xlsx'],
      keywords: ['trial', 'reservation'],
    });
    const bookingWorkbooks = await loadWorkbooksFromArchive(zip, entries, {
      names: ['AUG.2025 - Booking List.xlsx', 'Booking List.xlsx', 'Booking List Bemore.xlsx'],
      keywords: ['booking', 'list'],
    });
    const attendanceWorkbook = await loadWorkbookFromArchive(zip, entries, {
      names: ['KG 2025 - Attendance Recap.xlsx', 'Attendance Recap.xlsx'],
      keywords: ['attendance', 'recap'],
    });
    const membershipWorkbook = await loadWorkbookFromArchive(zip, entries, {
      names: [
        'Ticket Buy + Inactive (Recap All)-PIK_KG .xlsx',
        'Ticket Buy + Inactive (Recap All).xlsx',
        'Ticket Buy + Inactive (Recap All)-PIK_KG.xlsx',
      ],
      keywords: ['ticket', 'inactive', 'recap'],
    });
    const inactiveWorkbook = await loadWorkbookFromArchive(
      zip,
      entries,
      {
        names: ['Inactive Members.xlsx'],
        keywords: ['inactive', 'member'],
      },
      { required: false },
    );
    const managementWorkbook = await loadWorkbookFromArchive(zip, entries, {
      names: ['Management Sheets.xlsx', 'School Management Sheets.xlsx'],
      keywords: ['management', 'sheet'],
    });
    const portalWorkbook = await loadWorkbookFromArchive(
      zip,
      entries,
      {
        names: ['Portal Fixtures.xlsx', 'Portal Seed.xlsx'],
        keywords: ['portal', 'fixtures'],
      },
      { required: false },
    );

  const client = await getDbPool().connect();
  let portalSeeds: PortalFixtureSeeds | null = null;
  let bookingSeeds: BookingImportResult | null = null;
    let managementSummary: ManagementImportSummary | null = null;
    try {
      await client.query('BEGIN');
      if (process.env.DEBUG_DATA_SYNC === '1') {
        // eslint-disable-next-line no-console
        console.log('[data-sync] importing trial reservations');
      }
      await importTrialReservations(client, trialWorkbook);
      if (process.env.DEBUG_DATA_SYNC === '1') {
        // eslint-disable-next-line no-console
        console.log('[data-sync] importing booking slots');
      }
      bookingSeeds = await importBookingSlots(client, bookingWorkbooks);
      if (process.env.DEBUG_DATA_SYNC === '1') {
        // eslint-disable-next-line no-console
        console.log('[data-sync] importing attendance');
      }
      await importAttendance(client, attendanceWorkbook);
      if (process.env.DEBUG_DATA_SYNC === '1') {
        // eslint-disable-next-line no-console
        console.log('[data-sync] importing memberships');
      }
      await importMemberships(client, membershipWorkbook, inactiveWorkbook);
      if (process.env.DEBUG_DATA_SYNC === '1') {
        // eslint-disable-next-line no-console
        console.log('[data-sync] importing management sheets');
      }
      managementSummary = await importManagementSheets(client, managementWorkbook);
      if (process.env.DEBUG_DATA_SYNC === '1') {
        // eslint-disable-next-line no-console
        console.log('[data-sync] importing portal fixtures');
      }
      portalSeeds = await importPortalFixtures(client, portalWorkbook);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    const portalTrainerSeeds = portalSeeds?.trainers ?? [];
    const portalTrainerChanges = portalSeeds?.trainerChanges ?? [];
    const portalTrainerEvaluations = portalSeeds?.trainerEvaluations ?? [];

    const trainerSeedsCombined = [...portalTrainerSeeds];
    const seenTrainerIds = new Set<string>(
      portalTrainerSeeds
        .map((seed) => seed.id)
        .filter((value): value is string => typeof value === 'string' && value.length > 0),
    );

    if (bookingSeeds?.trainerSeeds?.length) {
      bookingSeeds.trainerSeeds.forEach((seed) => {
        if (!seenTrainerIds.has(seed.id)) {
          trainerSeedsCombined.push(seed);
          seenTrainerIds.add(seed.id);
        }
      });
    }

    const trainerSeedPayload: {
      trainers?: typeof trainerSeedsCombined;
      scheduleChanges?: typeof portalTrainerChanges;
      evaluations?: typeof portalTrainerEvaluations;
    } = {};
    if (trainerSeedsCombined.length > 0) {
      trainerSeedPayload.trainers = trainerSeedsCombined;
    }
    if (portalTrainerChanges.length > 0) {
      trainerSeedPayload.scheduleChanges = portalTrainerChanges;
    }
    if (portalTrainerEvaluations.length > 0) {
      trainerSeedPayload.evaluations = portalTrainerEvaluations;
    }
    if (Object.keys(trainerSeedPayload).length > 0) {
      await TrainersService.seed(trainerSeedPayload);
    }

    const portalClassSeeds = portalSeeds?.classes ?? [];
    const portalSchedulingChanges = portalSeeds?.schedulingChanges ?? [];
    const classSeedsCombined = [...portalClassSeeds];
    const seenClassIds = new Set<string>(
      portalClassSeeds
        .map((seed) => seed.id)
        .filter((value): value is string => typeof value === 'string' && value.length > 0),
    );

    if (bookingSeeds?.classSeeds?.length) {
      bookingSeeds.classSeeds.forEach((seed) => {
        if (!seenClassIds.has(seed.id)) {
          classSeedsCombined.push(seed);
          seenClassIds.add(seed.id);
        }
      });
    }

    const schedulingSeedPayload: {
      classes?: typeof classSeedsCombined;
      changeRequests?: typeof portalSchedulingChanges;
    } = {};
    if (classSeedsCombined.length > 0) {
      schedulingSeedPayload.classes = classSeedsCombined;
    }
    if (portalSchedulingChanges.length > 0) {
      schedulingSeedPayload.changeRequests = portalSchedulingChanges;
    }
    if (Object.keys(schedulingSeedPayload).length > 0) {
      await SchedulingService.seed(schedulingSeedPayload);
    }

    if (bookingSeeds?.classRosters?.length) {
      const eligibleClassIds = new Set(
        classSeedsCombined
          .map((seed) => seed.id)
          .filter((value): value is string => typeof value === 'string' && value.length > 0),
      );
      const rosterPayload = bookingSeeds.classRosters.filter((entry) => eligibleClassIds.has(entry.classId));

      if (rosterPayload.length > 0) {
        const rosterPool = getDbPool();
        const rosterClient = await rosterPool.connect();
        try {
          await rosterClient.query('BEGIN');
          await rosterClient.query('DELETE FROM scheduling_class_roster');
          for (const roster of rosterPayload) {
            for (const entry of roster.entries) {
              await rosterClient.query(
                `INSERT INTO scheduling_class_roster (
                   id, class_id, member_id, member_name, status, notes
                 ) VALUES ($1,$2,$3,$4,$5,$6)`,
                [uuid(), roster.classId, null, entry.memberName, entry.status, entry.notes ?? null],
              );
            }
          }
          await rosterClient.query('COMMIT');
        } catch (error) {
          await rosterClient.query('ROLLBACK');
          throw error;
        } finally {
          rosterClient.release();
        }
      }
    }

    if (
      portalSeeds?.financeInvoices ||
      portalSeeds?.financePayments ||
      portalSeeds?.financeCommissions
    ) {
      await FinanceService.seed({
        invoices: portalSeeds.financeInvoices,
        payments: portalSeeds.financePayments,
        commissions: portalSeeds.financeCommissions,
      });
    }

    if (!managementSummary) {
      throw new ManagementWorkbookValidationError('Management summary unavailable after import.');
    }

    if (process.env.DEBUG_DATA_SYNC === '1') {
      // Provide quick insight when debugging Excel imports.
      // eslint-disable-next-line no-console
      console.info('[data-sync] management import summary', managementSummary);
    }

    return managementSummary;
  },

  async importTsvArchive(buffer: Buffer): Promise<void> {
    const zip = await JSZip.loadAsync(buffer);
    const files: Record<string, Buffer> = {};
    const loadTasks: Array<Promise<void>> = [];
    zip.forEach((relativePath: string, file: JSZip.JSZipObject) => {
      if (relativePath.endsWith('.tsv')) {
        loadTasks.push(
          file.async('nodebuffer').then((buffer: Buffer) => {
            files[relativePath] = buffer;
          }),
        );
      }
    });
    await Promise.all(loadTasks);

    const client = await getDbPool().connect();
    try {
      await client.query('BEGIN');
      await importTsvTables(client, files);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  },
};

