import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { DataSyncService } from './data-sync.service.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024,
  },
});

const setZipHeaders = (res: Response, filename: string) => {
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
};

router.get('/export/excel', async (_req: Request, res: Response, next: NextFunction) => {
  try {
  const buffer = await DataSyncService.exportExcelArchive();
  setZipHeaders(res, 'management-data-excel.zip');
    res.send(buffer);
  } catch (error) {
    next(error);
  }
});

router.get('/export/tsv', async (_req: Request, res: Response, next: NextFunction) => {
  try {
  const buffer = await DataSyncService.exportTsvArchive();
  setZipHeaders(res, 'management-data-tsv.zip');
    res.send(buffer);
  } catch (error) {
    next(error);
  }
});

router.post(
  '/import/excel',
  upload.single('file'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Missing Excel archive file' });
        return;
      }
      const managementSummary = await DataSyncService.importExcelArchive(req.file.buffer);
      res.status(200).json({ managementSummary });
    } catch (error) {
      next(error);
    }
  },
);

router.post(
  '/import/tsv',
  upload.single('file'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Missing TSV archive file' });
        return;
      }
      await DataSyncService.importTsvArchive(req.file.buffer);
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  },
);

export default router;
