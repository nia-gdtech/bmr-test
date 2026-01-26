import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import fs from 'node:fs/promises';
import path from 'node:path';
import { loadWorkbookWithFallbackFromFile } from './excel-loader.js';

type DummyCell = {
  header?: string;
  occurrence?: number;
  column?: number;
  value: ExcelJS.CellValue;
};

type SheetConfig = {
  predicate: (sheet: ExcelJS.Worksheet) => boolean;
  headerMarkers: string[];
  dummyRows: DummyCell[][];
};

type WorkbookSourceSpec = {
  names?: string[];
  keywords?: string[];
};

type WorkbookConfig = {
  exportFilename: string;
  source: WorkbookSourceSpec;
  sheetConfigs: SheetConfig[];
  customBuilder?: () => Promise<Buffer>;
};

const ORIGINAL_DIR = path.resolve(process.cwd(), '..', '..', 'ExcelSamples');

let sourceWorkbookCache: string[] | null = null;

const listSourceWorkbooks = async (): Promise<string[]> => {
  if (sourceWorkbookCache) {
    return sourceWorkbookCache;
  }
  sourceWorkbookCache = await walkFiles(ORIGINAL_DIR);
  return sourceWorkbookCache;
};

const HIGHLIGHT_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFFFFF00' },
};

const normalizeHeaderValue = (value: unknown): string => {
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
  return String(value).replace(/\s+/g, ' ').trim().toUpperCase();
};

const buildHeaderLookup = (row: ExcelJS.Row) => {
  const lookup = new Map<string, number[]>();
  row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    const normalized = normalizeHeaderValue(cell.value);
    if (!normalized) {
      return;
    }
    const current = lookup.get(normalized) ?? [];
    current.push(colNumber);
    lookup.set(normalized, current);
  });
  return lookup;
};

const findHeaderRow = (sheet: ExcelJS.Worksheet, markers: string[]): number | undefined => {
  const normalizedMarkers = markers.map((marker) => normalizeHeaderValue(marker));
  for (let rowNumber = 1; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const headerLookup = buildHeaderLookup(row);
    const availableHeaders = Array.from(headerLookup.keys());
    const isMatch = normalizedMarkers.every((marker) => !marker || availableHeaders.includes(marker));
    if (isMatch) {
      return rowNumber;
    }
  }
  return undefined;
};

const clearDataRows = (sheet: ExcelJS.Worksheet, startRow: number) => {
  for (let rowNumber = startRow; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    row.eachCell({ includeEmpty: true }, (cell) => {
      const cellValue = cell.value as ExcelJS.CellValue;
      if (cellValue && typeof cellValue === 'object' && !Array.isArray(cellValue) && 'formula' in cellValue) {
        const formulaValue = cellValue as ExcelJS.CellFormulaValue | ExcelJS.CellSharedFormulaValue;
        cell.value = { ...formulaValue, result: undefined };
      } else {
        cell.value = null;
      }
    });
    row.commit();
  }
};

const applyDummyRows = (sheet: ExcelJS.Worksheet, headerRow: number, dummyRows: DummyCell[][]) => {
  if (dummyRows.length === 0) {
    return;
  }

  const headerLookup = buildHeaderLookup(sheet.getRow(headerRow));

  const resolveColumn = (cell: DummyCell): number | undefined => {
    if (cell.column) {
      return cell.column;
    }
    if (!cell.header) {
      return undefined;
    }
    const normalizedHeader = normalizeHeaderValue(cell.header);
    const matches = headerLookup.get(normalizedHeader);
    if (!matches || matches.length === 0) {
      return undefined;
    }
    const occurrenceIndex = (cell.occurrence ?? 1) - 1;
    return matches[Math.min(occurrenceIndex, matches.length - 1)];
  };

  dummyRows.forEach((dummyRow, index) => {
    const targetRowNumber = headerRow + 1 + index;
    const row = sheet.getRow(targetRowNumber);
    dummyRow.forEach((cellConfig) => {
      const columnIndex = resolveColumn(cellConfig);
      if (!columnIndex) {
        return;
      }
      const cell = row.getCell(columnIndex);
      cell.value = cellConfig.value;
      cell.fill = HIGHLIGHT_FILL;
    });
    row.commit();
  });
};

const normalizeMatch = (value: string) => value.toLowerCase();

const matchesSourceSpec = (filename: string, spec: WorkbookSourceSpec): boolean => {
  const normalized = normalizeMatch(filename);
  const nameMatches = (spec.names ?? []).map(normalizeMatch);
  if (nameMatches.some((candidate) => normalized === candidate)) {
    return true;
  }
  const keywords = (spec.keywords ?? []).map(normalizeMatch);
  if (keywords.length > 0 && keywords.every((keyword) => normalized.includes(keyword))) {
    return true;
  }
  return false;
};

const walkFiles = async (directory: string): Promise<string[]> => {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files: string[] = [];

  await Promise.all(
    entries.map(async (entry) => {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        const nestedFiles = await walkFiles(fullPath);
        files.push(...nestedFiles);
      } else if (entry.isFile()) {
        files.push(fullPath);
      }
    })
  );

  return files;
};

const resolveSourceWorkbook = async (spec: WorkbookSourceSpec): Promise<string> => {
  const entries = await listSourceWorkbooks();
  const match = entries.find((entry) => matchesSourceSpec(path.basename(entry), spec));
  if (match) {
    return match;
  }

  const expectations: string[] = [];
  if (spec.names && spec.names.length > 0) {
    expectations.push(`names [${spec.names.join(', ')}]`);
  }
  if (spec.keywords && spec.keywords.length > 0) {
    expectations.push(`keywords [${spec.keywords.join(', ')}]`);
  }
  const expectedDescription = expectations.join(' or ');

  throw new Error(`Unable to locate workbook for ${expectedDescription} in ${ORIGINAL_DIR}`);
};

const createWorkbookProcessor = (config: WorkbookConfig) => async (): Promise<Buffer> => {
  const sourcePath = await resolveSourceWorkbook(config.source);
  const workingWorkbook = await loadWorkbookWithFallbackFromFile(sourcePath);

  if (process.env.DEBUG_DUMMY_EXCEL === '1') {
    // eslint-disable-next-line no-console
    console.log('Processing', config.exportFilename, workingWorkbook.worksheets.map((sheet) => sheet.name));
  }

  config.sheetConfigs.forEach((sheetConfig) => {
    workingWorkbook.worksheets
      .filter((worksheet) => sheetConfig.predicate(worksheet))
      .forEach((worksheet) => {
        if (process.env.DEBUG_DUMMY_EXCEL === '1') {
          // eslint-disable-next-line no-console
          console.log('  sheet ->', worksheet.name);
        }
        const headerRowNumber = findHeaderRow(worksheet, sheetConfig.headerMarkers);
        if (!headerRowNumber) {
          if (process.env.DEBUG_DUMMY_EXCEL === '1') {
            // eslint-disable-next-line no-console
            console.log('    header not found');
          }
          return;
        }
        if (process.env.DEBUG_DUMMY_EXCEL === '1') {
          // eslint-disable-next-line no-console
          console.log('    header row', headerRowNumber);
        }
        const headerSnapshot: Array<ExcelJS.CellValue | undefined> = [];
        const headerRow = worksheet.getRow(headerRowNumber);
        headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          headerSnapshot[colNumber] = cell.value as ExcelJS.CellValue;
        });
        clearDataRows(worksheet, headerRowNumber + 1);
        applyDummyRows(worksheet, headerRowNumber, sheetConfig.dummyRows);
        const refreshedHeader = worksheet.getRow(headerRowNumber);
        headerSnapshot.forEach((value, index) => {
          if (value !== undefined) {
            refreshedHeader.getCell(index).value = value;
          }
        });
        refreshedHeader.commit();
      });
  });

  const bufferLike = await workingWorkbook.xlsx.writeBuffer();
  return Buffer.isBuffer(bufferLike) ? bufferLike : Buffer.from(bufferLike as ArrayBuffer);
};

const TRIAL_DUMMY_ROWS: DummyCell[][] = [
  [
    { column: 1, value: null },
    { header: 'NO', value: 1 },
    { header: 'TRAINER', value: 'Coach Rina' },
    { header: 'DATE (IN)', value: '2025-10-12' },
    { header: 'WHATSAPP', value: '+62 811-2233-4455' },
    { header: 'NAME', value: 'Alya Putri' },
    { header: 'AGE', value: 7 },
    { header: 'GENDER', value: 'Female' },
    { header: 'LOCATION', value: 'PIK' },
    { header: 'TRIAL', value: 'Free Trial' },
    { header: 'F/P', value: 'Free' },
    { header: 'STATUS', value: 'Completed' },
    { header: 'DATE', value: '2025-10-14' },
    { header: 'TIME', value: '09:00' },
    { header: 'BUY TICKET', value: 'Purchased' },
    { header: 'WHY KNOW MANAGEMENT', value: 'Instagram' },
    { header: 'CONTENT INTEREST', value: 'STEM Lab\nMusic Production' },
    { header: 'WHY BOOKING TRIAL', value: 'Curious about STEM classes; Hands-on robotics' },
    { header: 'WHY BUY TICKET', value: 'Flexible schedule â€¢ Friendly staff' },
    { header: 'WHY NO BUY TICKET', value: 'Need to align with family budget / waiting for parent approval' },
    { header: 'NOTES', value: 'Follow-up via WhatsApp for membership' },
  ],
  [
    { column: 1, value: null },
    { header: 'NO', value: 2 },
    { header: 'TRAINER', value: 'Coach Daniel' },
    { header: 'DATE (IN)', value: '2025-10-15' },
    { header: 'WHATSAPP', value: '+62 812-9988-7766' },
    { header: 'NAME', value: 'Joshua Lim' },
    { header: 'AGE', value: 9 },
    { header: 'GENDER', value: 'Male' },
    { header: 'LOCATION', value: 'Kelapa Gading' },
    { header: 'TRIAL', value: 'Paid Trial' },
    { header: 'F/P', value: 'Paid' },
    { header: 'STATUS', value: 'Rescheduled' },
    { header: 'DATE', value: '2025-10-18' },
    { header: 'TIME', value: '11:00' },
    { header: 'BUY TICKET', value: 'Pending' },
    { header: 'WHY KNOW MANAGEMENT', value: 'Referral' },
    { header: 'CONTENT INTEREST', value: 'Robotics\nArt Club' },
    { header: 'WHY BOOKING TRIAL', value: 'Improve focus & discipline\nBoost creativity' },
    { header: 'WHY BUY TICKET', value: 'Prefers small group session, Additional practice hours' },
    { header: 'WHY NO BUY TICKET', value: 'Parent requested to review package first; Considering sibling schedule' },
    { header: 'NOTES', value: 'Offer group class option next visit' },
  ],
];

const BOOKING_DUMMY_ROWS: DummyCell[][] = [
  [
    { column: 1, value: '2025-10-14' },
  ],
  [
    { column: 1, value: 'Coach Keny' },
    { column: 2, value: 'Free Trial - Waitlist\nConflict: Trainer double-booked' },
    { column: 4, value: 'Member: Budi [Trial P]' },
    { column: 6, value: 'Member: Rani 5\nNote: Parent confirmed late pickup' },
    { column: 29, value: 1 },
    { column: 30, value: 1 },
    { column: 31, value: 1 },
  ],
  [
    { column: 1, value: 'Coach Ruth' },
    { column: 2, value: 'Member: Riwandari 1' },
    { column: 14, value: 'Paid session - Confirmed\nMember: Claire [Trial P]' },
    { column: 29, value: 0 },
    { column: 30, value: 1 },
    { column: 31, value: 1 },
  ],
  [
    { column: 1, value: '2025-10-15' },
  ],
  [
    { column: 1, value: 'Coach Mia' },
    { column: 6, value: 'Member: Andre [Trial F]' },
    { column: 8, value: 'Member: Reinaldo 17\nNote: Needs reschedule if raining' },
    { column: 12, value: 'Paid session - Confirmed' },
    { column: 29, value: 1 },
    { column: 31, value: 1 },
  ],
  [
    { column: 1, value: 'Coach Alif' },
    { column: 10, value: 'Group Class - Confirmed\nMember: Saturday Kids\nConflict: Room maintenance' },
    { column: 32, value: 0.5 },
  ],
];

const buildAttendanceDummyWorkbook = async (): Promise<Buffer> => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'School Management';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Sales Okt-24');
  const headers = [
    'No',
    'Branch',
    'Invoice No.',
    'Customer',
    'Total Sessions',
    'Package',
    'Extra Sessions',
    'Periode',
    'Periode',
  ];
  for (let day = 0; day < 5; day += 1) {
    headers.push('Attendance in October 2025');
  }
  headers.push('Total');
  headers.push('Session Remains');
  sheet.addRow(headers);

  sheet.addRow([
    1,
    'PIK',
    'INV-2025-001',
    'Putri Family',
    12,
    'Kids Growth',
    2,
    '2025-10-01',
    '2025-10-31',
    'P',
    'A',
    'P',
    'P',
    'P',
    9,
    5,
  ]);

  sheet.addRow([
    2,
    'Kelapa Gading',
    'INV-2025-002',
    'Santoso Family',
    8,
    'STEM Explorer',
    0,
    '2025-10-05',
    '2025-11-04',
    'P',
    null,
    'P',
    null,
    null,
    6,
    2,
  ]);

  const bufferLike = await workbook.xlsx.writeBuffer();
  return Buffer.isBuffer(bufferLike) ? bufferLike : Buffer.from(bufferLike as ArrayBuffer);
};

const buildInactiveMembersDummyWorkbook = async (): Promise<Buffer> => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'School Management';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Inactive Members');
  sheet.addRow([
    'No',
    'Name',
    'Join Date',
    'Expired Date',
    'Total Session',
    'Minutes Session',
    'Trial (F/P)',
    'New/Renewal',
    'Age',
    'Gender',
    'Status',
    'Notes/Reason',
  ]);

  sheet.addRow([
    1,
    'Adrian Chandra',
    '2024-03-01',
    '2024-09-30',
    '16 Sessions',
    '45 Minutes',
    'Free',
    'Renewal',
    11,
    'Male',
    'Inactive',
    'Relocated to Bandung',
  ]);

  sheet.addRow([
    2,
    'Viola Gomas',
    '2024-10-16',
    '2024-11-16',
    '4 Sessions',
    '60 Minutes',
    'Free',
    'New',
    39,
    'Female',
    'Inactive',
    'Requested pause for medical recovery',
  ]);

  const bufferLike = await workbook.xlsx.writeBuffer();
  return Buffer.isBuffer(bufferLike) ? bufferLike : Buffer.from(bufferLike as ArrayBuffer);
};

const buildPortalFixturesWorkbook = async (): Promise<Buffer> => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'School Management';
  workbook.created = new Date();

  const membersSheet = workbook.addWorksheet('Members');
  membersSheet.addRow([
    'ID',
    'Name',
    'Branch',
    'Level',
    'Guardian Contact',
    'WhatsApp',
    'Email',
    'Age',
    'Gender',
    'Location',
    'Trial Type',
    'Status',
    'Membership Tier',
    'Membership Expires At',
    'Attendance Rate',
    'Motivations',
    'Medical Notes',
    'Referral Source',
    'Intake Notes',
    'Tags',
  ]);
  PORTAL_MEMBERS.forEach((member) => {
    membersSheet.addRow([
      member.id,
      member.name,
      member.branch,
      member.level,
      member.guardianContact,
      member.whatsapp,
      member.email,
      member.age,
      member.gender,
      member.location,
      member.trialType,
      member.status,
      member.membershipTier,
      member.membershipExpiresAt,
      member.attendanceRate,
      member.motivations.join(', '),
      member.medicalNotes ?? '',
      member.referralSource ?? '',
      member.intakeNotes ?? '',
      member.tags.join(', '),
    ]);
  });

  const feedbackSheet = workbook.addWorksheet('Member Feedbacks');
  feedbackSheet.addRow(['ID', 'Member ID', 'Message', 'Confirmed By', 'Created At']);
  PORTAL_MEMBER_FEEDBACKS.forEach((entry) => {
    feedbackSheet.addRow([entry.id, entry.memberId, entry.message, entry.confirmedBy, entry.createdAt]);
  });

  const trainersSheet = workbook.addWorksheet('Trainers');
  trainersSheet.addRow(['ID', 'Name', 'Expertise', 'Evaluation Score', 'Email', 'Phone']);
  PORTAL_TRAINERS.forEach((trainer) => {
    trainersSheet.addRow([
      trainer.id,
      trainer.name,
      trainer.expertise.join(', '),
      trainer.evaluationScore,
      trainer.email ?? '',
      trainer.phone ?? '',
    ]);
  });

  const classesSheet = workbook.addWorksheet('Classes');
  classesSheet.addRow([
    'ID',
    'Title',
    'Trainer ID',
    'Start Time',
    'End Time',
    'Enrolled Members',
    'Capacity',
    'Level',
    'Substitute Trainer ID',
    'Notes',
  ]);
  PORTAL_CLASSES.forEach((klass) => {
    classesSheet.addRow([
      klass.id,
      klass.title,
      klass.trainerId,
      klass.startTime,
      klass.endTime,
      klass.enrolledMembers,
      klass.capacity,
      klass.level,
      klass.substituteTrainerId ?? '',
      klass.notes ?? '',
    ]);
  });

  const trainerChangesSheet = workbook.addWorksheet('Trainer Change Requests');
  trainerChangesSheet.addRow(['ID', 'Trainer ID', 'Class ID', 'Reason', 'Status', 'Submitted At']);
  PORTAL_TRAINER_CHANGE_REQUESTS.forEach((entry) => {
    trainerChangesSheet.addRow([entry.id, entry.trainerId, entry.classId, entry.reason, entry.status, entry.submittedAt]);
  });

  const trainerEvaluationsSheet = workbook.addWorksheet('Trainer Evaluations');
  trainerEvaluationsSheet.addRow(['ID', 'Trainer ID', 'Member ID', 'Notes', 'Health Status', 'Created At']);
  PORTAL_TRAINER_EVALUATIONS.forEach((entry) => {
    trainerEvaluationsSheet.addRow([
      entry.id,
      entry.trainerId,
      entry.memberId,
      entry.notes,
      entry.healthStatus ?? '',
      entry.createdAt,
    ]);
  });

  const schedulingChangesSheet = workbook.addWorksheet('Scheduling Change Requests');
  schedulingChangesSheet.addRow([
    'ID',
    'Class ID',
    'Requested By',
    'Reason',
    'Proposed Time',
    'Status',
    'Submitted At',
    'Decided At',
    'Decided By',
  ]);
  PORTAL_SCHEDULING_CHANGE_REQUESTS.forEach((entry) => {
    schedulingChangesSheet.addRow([
      entry.id,
      entry.classId,
      entry.requestedBy,
      entry.reason,
      entry.proposedTime ?? '',
      entry.status,
      entry.submittedAt,
      entry.decidedAt ?? '',
      entry.decidedBy ?? '',
    ]);
  });

  const financeInvoicesSheet = workbook.addWorksheet('Finance Invoices');
  financeInvoicesSheet.addRow([
    'ID',
    'Member ID',
    'Amount',
    'Issued At',
    'Due At',
    'Status',
    'Items',
    'Notes',
  ]);
  PORTAL_FINANCE_INVOICES.forEach((invoice) => {
    financeInvoicesSheet.addRow([
      invoice.id,
      invoice.memberId,
      invoice.amount,
      invoice.issuedAt,
      invoice.dueAt,
      invoice.status,
      invoice.items.join('\n'),
      invoice.notes,
    ]);
  });

  const financePaymentsSheet = workbook.addWorksheet('Finance Payments');
  financePaymentsSheet.addRow(['ID', 'Invoice ID', 'Amount', 'Paid At', 'Method']);
  PORTAL_FINANCE_PAYMENTS.forEach((payment) => {
    financePaymentsSheet.addRow([
      payment.id,
      payment.invoiceId,
      payment.amount,
      payment.paidAt,
      payment.method,
    ]);
  });

  const financeCommissionsSheet = workbook.addWorksheet('Finance Commissions');
  financeCommissionsSheet.addRow(['ID', 'Staff Email', 'Period', 'Amount', 'Status']);
  PORTAL_FINANCE_COMMISSIONS.forEach((commission) => {
    financeCommissionsSheet.addRow([
      commission.id,
      commission.staffEmail,
      commission.period,
      commission.amount,
      commission.status,
    ]);
  });

  const bufferLike = await workbook.xlsx.writeBuffer();
  return Buffer.isBuffer(bufferLike) ? bufferLike : Buffer.from(bufferLike as ArrayBuffer);
};

const MEMBERSHIP_DUMMY_ROWS: DummyCell[][] = [
  [
    { header: 'MONTH', value: '2025-10-01' },
    { header: 'NO', value: 1 },
    { header: 'NAME', value: 'Maria Natalia' },
    { header: 'JOIN DATE', value: '2025-10-01' },
    { header: 'EXPIRED DATE', value: '2026-03-31' },
    { header: 'TOTAL SESSION', value: '24 Sessions' },
    { header: 'MINUTES SESSION', value: '60 Minutes' },
    { header: 'PRICE', value: 5500000 },
    { header: 'TRIAL (F/P)', value: 'Paid' },
    { header: 'NEW/RENEWAL', value: 'New' },
    { header: 'AGE', value: 10 },
    { header: 'GENDER', value: 'Female' },
    { header: 'STATUS', value: 'Active' },
    { header: 'NOTES', value: 'Prefers weekday afternoon session' },
    { header: 'WHY BUY SESSION', value: 'Flexible class schedule' },
    { header: 'WHY BUY SESSION - REMARKS', value: 'Coach recommendation' },
    { header: 'RECAP (KG)', value: 'PIK Oct Week 2' },
  ],
  [
    { header: 'MONTH', value: '2025-10-01' },
    { header: 'NO', value: 2 },
    { header: 'NAME', value: 'Jonathan Pranata' },
    { header: 'JOIN DATE', value: '2025-10-08' },
    { header: 'EXPIRED DATE', value: '2026-04-07' },
    { header: 'TOTAL SESSION', value: '16 Sessions' },
    { header: 'MINUTES SESSION', value: '60 Minutes' },
    { header: 'PRICE', value: 4200000 },
    { header: 'TRIAL (F/P)', value: 'Free' },
    { header: 'NEW/RENEWAL', value: 'Renewal' },
    { header: 'AGE', value: 8 },
    { header: 'GENDER', value: 'Male' },
    { header: 'STATUS', value: 'Active' },
    { header: 'NOTES', value: 'Moved from weekday to weekend class' },
    { header: 'WHY BUY SESSION', value: 'Progress on flexibility' },
    { header: 'WHY BUY SESSION - REMARKS', value: 'Parent request to continue program' },
    { header: 'RECAP (KG)', value: 'PIK Oct Week 2' },
  ],
];

const INACTIVE_DUMMY_ROWS: DummyCell[][] = [
  [
    { header: 'NO', value: 1 },
    { header: 'NAME', value: 'Adrian Chandra' },
    { header: 'JOIN DATE', value: '2024-03-01' },
    { header: 'EXPIRED DATE', value: '2024-09-30' },
    { header: 'TOTAL SESSION', value: '16 Sessions' },
    { header: 'MINUTES SESSION', value: '45 Minutes' },
    { header: 'TRIAL (F/P)', value: 'Free' },
    { header: 'NEW/RENEWAL', value: 'Renewal' },
    { header: 'AGE', value: 11 },
    { header: 'GENDER', value: 'Male' },
    { header: 'STATUS', value: 'Inactive' },
    { header: 'NOTES/REASON', value: 'Relocated to Bandung' },
  ],
  [
    { header: 'NO', value: 2 },
    { header: 'NAME', value: 'Viola Gomas' },
    { header: 'JOIN DATE', value: '2024-10-16' },
    { header: 'EXPIRED DATE', value: '2024-11-16' },
    { header: 'TOTAL SESSION', value: '4 Sessions' },
    { header: 'MINUTES SESSION', value: '60 Minutes' },
    { header: 'TRIAL (F/P)', value: 'Free' },
    { header: 'NEW/RENEWAL', value: 'New' },
    { header: 'AGE', value: 39 },
    { header: 'GENDER', value: 'Female' },
    { header: 'STATUS', value: 'Inactive' },
    { header: 'NOTES/REASON', value: 'Requested pause for medical recovery' },
  ],
];

const MANAGEMENT_STORE_DUMMY_ROWS: DummyCell[][] = [
  [
    { header: 'STORE', value: 'PIK' },
    { column: 2, value: '2025-10-01' },
    { header: 'KPIï¼ˆMONTHLYï¼‰', value: 'Score' },
    { header: 'TRIAL BOOKING', value: 35 },
    { header: 'TICKET BUYERS', value: 18 },
    { header: 'TICKET BUY RATE', value: 0.51 },
    { header: 'MEMBERSHIP', value: 60 },
    { header: 'SESSION', value: 420 },
    { header: 'WITHDRAWALS', value: 5 },
    { header: 'GOOGLE REVIEWS', value: 134 },
    { header: 'BROCHURE DISTRIBUTION', value: 250 },
    { header: 'IG REEL POST', value: 12 },
  ],
];

const KPI_PHASE_DUMMY_ROWS: DummyCell[][] = [
  [
    { header: 'PHASE', value: 'Expansion' },
    { header: 'TARGET PERIOD', value: 'Q4 2025' },
    { header: 'TRAINER', value: '8 Trainers' },
    { header: 'MBOï¼ˆMONTHLY SALESï¼‰', value: 950000000 },
    { header: 'TRIAL BOOKING', value: '36 person' },
    { header: 'TOTAL TICKET BUYERSï¼ˆCVRï¼š30%ï¼‰', value: '12 person' },
    { header: 'NUMBER OF MEMBERSHIP', value: '60 person' },
    { header: 'TOTAL SESSION', value: '520 Sessions' },
  ],
];

const PORTAL_MEMBERS = [
  {
    id: 'member-alya-putri',
    name: 'Alya Putri',
    branch: 'PIK',
    level: 'Primary 1',
    guardianContact: 'Mrs. Putri (+62 811-2233-4455)',
    whatsapp: '+62 811-2233-4455',
    email: 'alya.putri@example.com',
    age: 7,
    gender: 'Female',
    location: 'PIK',
    trialType: 'Free Trial',
    status: 'Active',
    membershipTier: 'Platinum',
    membershipExpiresAt: '2026-03-01',
    attendanceRate: 0.92,
    motivations: ['STEM Lab', 'Creative Projects'],
    medicalNotes: 'Mild asthma, ensure inhaler available',
    referralSource: 'Instagram',
    intakeNotes: 'Enjoys problem-solving games',
    tags: ['STEM', 'VIP'],
  },
  {
    id: 'member-joshua-lim',
    name: 'Joshua Lim',
    branch: 'Kelapa Gading',
    level: 'Primary 3',
    guardianContact: 'Mr. Lim (+62 812-9988-7766)',
    whatsapp: '+62 812-9988-7766',
    email: 'joshua.lim@example.com',
    age: 9,
    gender: 'Male',
    location: 'Kelapa Gading',
    trialType: 'Paid Trial',
    status: 'Active',
    membershipTier: 'Gold',
    membershipExpiresAt: '2026-02-15',
    attendanceRate: 0.84,
    motivations: ['Robotics', 'Problem Solving'],
    medicalNotes: undefined,
    referralSource: 'Referral',
    intakeNotes: 'Responds well to visual instructions',
    tags: ['Focus', 'Creativity'],
  },
  {
    id: 'member-siti-rahma',
    name: 'Siti Rahma',
    branch: 'PIK',
    level: 'Kindergarten',
    guardianContact: 'Mrs. Rahma (+62 813-4455-6677)',
    whatsapp: '+62 813-4455-6677',
    email: 'siti.rahma@example.com',
    age: 5,
    gender: 'Female',
    location: 'PIK',
    trialType: 'Free Trial',
    status: 'Prospect',
    membershipTier: 'Starter',
    membershipExpiresAt: '2026-01-05',
    attendanceRate: 0.68,
    motivations: ['Music & Movement', 'Creative Play'],
    medicalNotes: 'Allergic to peanuts',
    referralSource: 'Community Event',
    intakeNotes: 'Shy at first, warms up with music',
    tags: ['Early Learner'],
  },
];

const PORTAL_MEMBER_FEEDBACKS = [
  {
    id: 'feedback-alya-1',
    memberId: 'member-alya-putri',
    message: 'Alya showed excellent perseverance during the STEM bridge challenge.',
    confirmedBy: 'Coach Rina',
    createdAt: '2025-10-18T04:30:00.000Z',
  },
  {
    id: 'feedback-joshua-1',
    memberId: 'member-joshua-lim',
    message: 'Joshua needs reminders to stay on task when working in groups.',
    confirmedBy: 'Coach Daniel',
    createdAt: '2025-10-17T07:45:00.000Z',
  },
  {
    id: 'feedback-siti-1',
    memberId: 'member-siti-rahma',
    message: 'Siti engaged well when music elements were introduced to the lesson.',
    confirmedBy: 'Coach Nadia',
    createdAt: '2025-10-19T02:15:00.000Z',
  },
];

const PORTAL_TRAINERS = [
  {
    id: 'trainer-coach-rina',
    name: 'Coach Rina',
    expertise: ['STEM Lab', 'Robotics'],
    evaluationScore: 4.7,
    email: 'rina@bemore.id',
    phone: '+62 811-7788-9922',
  },
  {
    id: 'trainer-coach-daniel',
    name: 'Coach Daniel',
    expertise: ['Creative Coding', 'Presentation Skills'],
    evaluationScore: 4.5,
    email: 'daniel@bemore.id',
    phone: '+62 811-3344-5566',
  },
  {
    id: 'trainer-coach-nadia',
    name: 'Coach Nadia',
    expertise: ['Music & Movement', 'Early Childhood'],
    evaluationScore: 4.9,
    email: 'nadia@bemore.id',
    phone: '+62 812-6677-8899',
  },
];

const PORTAL_CLASSES = [
  {
    id: 'class-stem-explorers',
    title: 'STEM Explorers Workshop',
    trainerId: 'trainer-coach-rina',
    startTime: '2025-11-04T02:00:00.000Z',
    endTime: '2025-11-04T03:00:00.000Z',
    enrolledMembers: 8,
    capacity: 10,
    level: 'Intermediate',
    notes: 'Focus on bridge-building challenge',
    substituteTrainerId: undefined,
  },
  {
    id: 'class-creative-coders',
    title: 'Creative Coders Sprint',
    trainerId: 'trainer-coach-daniel',
    startTime: '2025-11-05T04:00:00.000Z',
    endTime: '2025-11-05T05:30:00.000Z',
    enrolledMembers: 12,
    capacity: 14,
    level: 'Advanced',
    notes: 'Storyboard presentations at the end',
    substituteTrainerId: undefined,
  },
  {
    id: 'class-music-motion',
    title: 'Music & Motion Playgroup',
    trainerId: 'trainer-coach-nadia',
    startTime: '2025-11-06T03:00:00.000Z',
    endTime: '2025-11-06T04:00:00.000Z',
    enrolledMembers: 6,
    capacity: 10,
    level: 'Beginner',
    notes: 'New rhythm exercises trial',
    substituteTrainerId: 'trainer-coach-rina',
  },
];

const PORTAL_TRAINER_CHANGE_REQUESTS = [
  {
    id: 'trainer-change-001',
    trainerId: 'trainer-coach-rina',
    classId: 'class-stem-explorers',
    reason: 'Coach invited to robotics expo keynote.',
    status: 'manager_review' as const,
    submittedAt: '2025-10-20T03:15:00.000Z',
    submittedByRole: 'trainer' as const,
    submittedByTrainerId: 'trainer-coach-rina',
  },
  {
    id: 'trainer-change-002',
    trainerId: 'trainer-coach-daniel',
    classId: 'class-creative-coders',
    reason: 'Request to move session to align with member competition prep.',
    status: 'approved' as const,
    submittedAt: '2025-10-15T08:45:00.000Z',
    submittedByRole: 'trainer' as const,
    submittedByTrainerId: 'trainer-coach-daniel',
  },
];

const PORTAL_TRAINER_EVALUATIONS = [
  {
    id: 'evaluation-alya-1',
    trainerId: 'trainer-coach-rina',
    memberId: 'member-alya-putri',
    notes: 'Demonstrated confident leadership during group build.',
    healthStatus: 'Healthy',
    createdAt: '2025-10-18T05:45:00.000Z',
  },
  {
    id: 'evaluation-joshua-1',
    trainerId: 'trainer-coach-daniel',
    memberId: 'member-joshua-lim',
    notes: 'Needs guidance on time management for project milestones.',
    healthStatus: undefined,
    createdAt: '2025-10-17T09:10:00.000Z',
  },
  {
    id: 'evaluation-siti-1',
    trainerId: 'trainer-coach-nadia',
    memberId: 'member-siti-rahma',
    notes: 'Thrives with music-led warmups; monitor allergy protocols.',
    healthStatus: 'Allergy precautions noted',
    createdAt: '2025-10-19T03:40:00.000Z',
  },
];

const PORTAL_SCHEDULING_CHANGE_REQUESTS = [
  {
    id: 'schedule-change-001',
    classId: 'class-creative-coders',
    requestedBy: 'trainer-coach-daniel',
    reason: 'Align with parents availability for presentation showcase.',
    proposedTime: '2025-11-05T06:00:00.000Z',
    status: 'manager_review' as const,
    submittedAt: '2025-10-16T02:25:00.000Z',
    submittedByRole: 'trainer' as const,
    submittedByTrainerId: 'trainer-coach-daniel',
  },
  {
    id: 'schedule-change-002',
    classId: 'class-music-motion',
    requestedBy: 'trainer-coach-nadia',
    reason: 'Hall maintenance on original slot.',
    proposedTime: '2025-11-06T05:00:00.000Z',
    status: 'approved' as const,
    submittedAt: '2025-10-14T04:00:00.000Z',
    decidedAt: '2025-10-16T04:30:00.000Z',
    decidedBy: 'operations@bemore.id',
    submittedByRole: 'trainer' as const,
    submittedByTrainerId: 'trainer-coach-nadia',
  },
];

const PORTAL_FINANCE_INVOICES = [
  {
    id: 'invoice-alya-001',
    memberId: 'member-alya-putri',
    amount: 2500000,
    issuedAt: '2025-10-10T02:00:00.000Z',
    dueAt: '2025-10-20T02:00:00.000Z',
    status: 'sent',
    items: ['STEM Workshop Package|1|2500000'],
    notes: 'Bundle includes materials kit',
  },
  {
    id: 'invoice-joshua-001',
    memberId: 'member-joshua-lim',
    amount: 1800000,
    issuedAt: '2025-10-12T04:00:00.000Z',
    dueAt: '2025-10-22T04:00:00.000Z',
    status: 'draft',
    items: ['Creative Coding Sprint|1|1800000'],
    notes: 'Awaiting parent confirmation',
  },
  {
    id: 'invoice-siti-001',
    memberId: 'member-siti-rahma',
    amount: 950000,
    issuedAt: '2025-10-15T03:30:00.000Z',
    dueAt: '2025-10-25T03:30:00.000Z',
    status: 'sent',
    items: ['Music & Motion Playgroup|1|950000'],
    notes: 'Intro package with welcome discount',
  },
];

const PORTAL_FINANCE_PAYMENTS = [
  {
    id: 'payment-alya-001',
    invoiceId: 'invoice-alya-001',
    amount: 2500000,
    paidAt: '2025-10-12T08:30:00.000Z',
    method: 'transfer',
  },
  {
    id: 'payment-siti-001',
    invoiceId: 'invoice-siti-001',
    amount: 950000,
    paidAt: '2025-10-18T05:00:00.000Z',
    method: 'cash',
  },
];

const PORTAL_FINANCE_COMMISSIONS = [
  {
    id: 'commission-rina-001',
    staffEmail: 'rina@bemore.id',
    period: '2025-10',
    amount: 450000,
    status: 'paid',
  },
  {
    id: 'commission-daniel-001',
    staffEmail: 'daniel@bemore.id',
    period: '2025-10',
    amount: 380000,
    status: 'approved',
  },
];

const BOOKING_WORKBOOK_NAMES = [
  'JAN.2025 - Booking List.xlsx',
  'FEB.2025 - Booking List.xlsx',
  'MAR.2025 - Booking List.xlsx',
  'APR.2025 - Booking List.xlsx',
  'MAY.2025 - Booking List.xlsx',
  'JUN.2025 - Booking List.xlsx',
  'JUL.2025 - Booking List.xlsx',
  'AUG.2025 - Booking List.xlsx',
  'SEP.2025 - Booking List.xlsx',
  'OCT.2025 - Booking List.xlsx',
  'NOV.2025 - Booking List.xlsx',
  'DEC.2025 - Booking List.xlsx',
];

const BOOKING_WORKBOOK_CONFIGS: WorkbookConfig[] = BOOKING_WORKBOOK_NAMES.map((name) => ({
  exportFilename: name,
  source: {
    names: [name],
    keywords: ['booking', 'list'],
  },
  sheetConfigs: [
    {
      predicate: () => true,
      headerMarkers: ['FreeTrial', 'Paid Trial'],
      dummyRows: BOOKING_DUMMY_ROWS,
    },
  ],
}));

const WORKBOOK_CONFIGS: WorkbookConfig[] = [
  {
    exportFilename: '2025 - TRIAL RESERVATION LIST (DATE IN).xlsx',
    source: {
      names: ['2025 - TRIAL RESERVATION LIST (DATE IN).xlsx'],
      keywords: ['trial', 'reservation'],
    },
    sheetConfigs: [
      {
        predicate: () => true,
        headerMarkers: ['Trainer', 'DATE (IN)', 'WHATSAPP'],
        dummyRows: TRIAL_DUMMY_ROWS,
      },
    ],
  },
  ...BOOKING_WORKBOOK_CONFIGS,
  {
    exportFilename: 'KG 2025 - Attendance Recap.xlsx',
    source: {
      names: ['KG 2025 - Attendance Recap.xlsx'],
      keywords: ['attendance', 'recap'],
    },
    sheetConfigs: [],
    customBuilder: buildAttendanceDummyWorkbook,
  },
  {
    exportFilename: 'Ticket Buy + Inactive (Recap All).xlsx',
    source: {
      names: [
        'Ticket Buy + Inactive (Recap All)-PIK_KG .xlsx',
        'Ticket Buy + Inactive (Recap All).xlsx',
        'Ticket Buy + Inactive (Recap All)-PIK_KG.xlsx',
      ],
      keywords: ['ticket', 'inactive', 'recap'],
    },
    sheetConfigs: [
      {
        predicate: (sheet) => sheet.name.toUpperCase().includes('BUY'),
        headerMarkers: ['MONTH', 'NAME', 'JOIN DATE'],
        dummyRows: MEMBERSHIP_DUMMY_ROWS,
      },
      {
        predicate: (sheet) => sheet.name.toUpperCase().includes('INACTIVE'),
        headerMarkers: ['NAME', 'JOIN DATE', 'NOTES/REASON'],
        dummyRows: INACTIVE_DUMMY_ROWS,
      },
    ],
  },
  {
    exportFilename: 'Inactive Members.xlsx',
    source: {
      names: ['Inactive Members.xlsx'],
      keywords: ['inactive', 'members'],
    },
    sheetConfigs: [],
    customBuilder: buildInactiveMembersDummyWorkbook,
  },
  {
    exportFilename: 'Management Sheets.xlsx',
    source: {
      names: ['Management Sheets.xlsx', 'School Management Sheets.xlsx'],
      keywords: ['management', 'sheet'],
    },
    sheetConfigs: [
      {
        predicate: (sheet) => sheet.name.startsWith('2025 KPI Management'),
        headerMarkers: ['STORE', 'TRIAL BOOKING'],
        dummyRows: MANAGEMENT_STORE_DUMMY_ROWS,
      },
      {
        predicate: (sheet) => sheet.name.toUpperCase().includes('KPI 3 PHASE'),
        headerMarkers: ['PHASE', 'TARGET PERIOD'],
        dummyRows: KPI_PHASE_DUMMY_ROWS,
      },
    ],
  },
  {
    exportFilename: 'Portal Fixtures.xlsx',
    source: {
      names: ['Portal Fixtures.xlsx', 'Portal Seed.xlsx'],
      keywords: ['portal', 'fixtures'],
    },
    sheetConfigs: [],
    customBuilder: buildPortalFixturesWorkbook,
  },
];

const BUILDERS = WORKBOOK_CONFIGS.map((config) => ({
  filename: config.exportFilename,
  builder: config.customBuilder ?? createWorkbookProcessor(config),
}));

export const createDummyExcelArchive = async (): Promise<Buffer> => {
  const zip = new JSZip();

  for (const { filename, builder } of BUILDERS) {
    const buffer = await builder();
    zip.file(filename, buffer, { binary: true });
  }

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
};

