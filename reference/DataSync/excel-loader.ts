import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import fs from 'node:fs/promises';

const RELATION_REMOVAL_REGEX = /<Relationship[^>]+Type="[^"]*\/(comments|vmlDrawing|drawing|table|tableSingleCells)"[^>]*\/>/g;
const DRAWING_TAG_REGEX = /<(?:\w+:)?(?:drawing|legacyDrawing)[^>]*\/>/gi;
const TABLE_PART_TAG_REGEX = /<tableParts[^>]*>[\s\S]*?<\/tableParts>/gi;

const COMMENT_FILE_PREFIX = 'xl/comments/';
const DRAWING_PREFIX = 'xl/drawings/';
const DRAWING_RELS_PREFIX = 'xl/drawings/_rels/';
const TABLE_PREFIX = 'xl/tables/';
const TABLE_RELS_PREFIX = 'xl/tables/_rels/';

const isRecoverableLoaderError = (error: unknown): boolean =>
  error instanceof Error && /(comments|anchors)/i.test(error.message);

type ExcelBinary = Parameters<ExcelJS.Workbook['xlsx']['load']>[0];

type WorkbookSource = Buffer | Uint8Array | ArrayBuffer;

const stripCommentArtifacts = async (payload: WorkbookSource): Promise<Buffer> => {
  const zip = await JSZip.loadAsync(payload);

  Object.keys(zip.files)
    .filter((name) => name.startsWith(COMMENT_FILE_PREFIX))
    .forEach((name) => zip.remove(name));

  Object.keys(zip.files)
    .filter((name) => name.startsWith(DRAWING_PREFIX) && !name.startsWith(DRAWING_RELS_PREFIX))
    .forEach((name) => zip.remove(name));

  Object.keys(zip.files)
    .filter((name) => name.startsWith(DRAWING_RELS_PREFIX))
    .forEach((name) => zip.remove(name));

  Object.keys(zip.files)
    .filter((name) => name.startsWith(TABLE_PREFIX) && !name.startsWith(TABLE_RELS_PREFIX))
    .forEach((name) => zip.remove(name));

  Object.keys(zip.files)
    .filter((name) => name.startsWith(TABLE_RELS_PREFIX))
    .forEach((name) => zip.remove(name));

  const worksheetRelFiles = Object.keys(zip.files).filter((name) =>
    name.startsWith('xl/worksheets/_rels/') && name.endsWith('.rels'),
  );

  for (const relName of worksheetRelFiles) {
    const relFile = zip.file(relName);
    if (!relFile) {
      continue;
    }
    const xml = await relFile.async('string');
  const updated = xml.replace(RELATION_REMOVAL_REGEX, '');
    if (updated !== xml) {
      zip.file(relName, updated);
    }
  }

  const worksheetFiles = Object.keys(zip.files).filter((name) =>
    name.startsWith('xl/worksheets/sheet') && name.endsWith('.xml'),
  );

  for (const sheetName of worksheetFiles) {
    const sheetFile = zip.file(sheetName);
    if (!sheetFile) {
      continue;
    }
    const xml = await sheetFile.async('string');
  const updated = xml.replace(DRAWING_TAG_REGEX, '').replace(TABLE_PART_TAG_REGEX, '');
    if (updated !== xml) {
      zip.file(sheetName, updated);
    }
  }

  return zip.generateAsync({ type: 'nodebuffer' });
};

const loadWorkbookFromBinary = async (payload: WorkbookSource): Promise<ExcelJS.Workbook> => {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(payload as ExcelBinary);
    return workbook;
  } catch (error) {
    if (!isRecoverableLoaderError(error)) {
      throw error;
    }
  }

  const sanitized = await stripCommentArtifacts(payload);
  const fallbackWorkbook = new ExcelJS.Workbook();
  await fallbackWorkbook.xlsx.load(sanitized as unknown as ExcelBinary);
  return fallbackWorkbook;
};

export const loadWorkbookWithFallbackFromBuffer = async (
  payload: WorkbookSource,
): Promise<ExcelJS.Workbook> => loadWorkbookFromBinary(payload);

export const loadWorkbookWithFallbackFromFile = async (filePath: string): Promise<ExcelJS.Workbook> => {
  try {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(filePath);
    return workbook;
  } catch (error) {
    if (!isRecoverableLoaderError(error)) {
      throw error;
    }
  }

  const buffer = await fs.readFile(filePath);
  return loadWorkbookFromBinary(buffer as unknown as ExcelBinary);
};
