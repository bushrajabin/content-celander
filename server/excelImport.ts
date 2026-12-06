import crypto from 'crypto';
import ExcelJS from 'exceljs';
import fs from 'fs';
import JSZip from 'jszip';
import path from 'path';
import { Readable } from 'stream';
import { UPLOADS_DIR } from './store.ts';
import type { SocialPlatform } from './types.ts';

export interface ParsedSheetRow {
  rowIndex: number;
  dayNumber: number;
  title: string;
  caption: string;
  hashtags: string;
  platform: SocialPlatform;
  language: string;
  scheduledAt: string;
  imageUrl: string;
  posterFileName: string;
  warnings: string[];
  valid: boolean;
}

export interface SheetPreviewResult {
  rows: ParsedSheetRow[];
  detectedColumns: Record<string, string>;
  embeddedImagesCount: number;
  totalRows: number;
  validRows: number;
}

type ColumnRole =
  | 'dayNumber'
  | 'title'
  | 'caption'
  | 'hashtags'
  | 'platform'
  | 'language'
  | 'schedule'
  | 'date'
  | 'time'
  | 'poster';

const HEADER_ALIASES: Record<ColumnRole, string[]> = {
  dayNumber: ['day', 'day#', 'dayno', 'daynumber', 'sno', 'srno', 'slno', 'serial', 'serialno', 'no', 'id'],
  title: [
    'title',
    'posttitle',
    'topic',
    'campaign',
    'subject',
    'headline',
    'heading',
    'hook',
    'theme',
    'name',
    'post',
    'postname',
    'offer',
    'category',
  ],
  caption: [
    'caption',
    'postcaption',
    'content',
    'description',
    'copy',
    'text',
    'message',
    'body',
    'details',
    'detail',
    'notes',
    'note',
    'summary',
    'script',
    'posttext',
    'igcaption',
    'fbcaption',
    'writeup',
  ],
  hashtags: ['hashtags', 'hashtag', 'tags', 'tag'],
  platform: ['platform', 'platforms', 'channel', 'channels', 'socialmedia', 'network', 'account'],
  language: ['language', 'lang'],
  schedule: ['scheduledat', 'schedule', 'datetime', 'datetimestamp', 'publishat', 'postat', 'timing'],
  date: ['date', 'postdate', 'publishdate', 'scheduleddate', 'scheduledate'],
  time: ['time', 'posttime', 'publishtime', 'scheduledtime', 'scheduletime', 'slot'],
  poster: [
    'image',
    'imageurl',
    'img',
    'photo',
    'photourl',
    'pic',
    'picture',
    'poster',
    'posterurl',
    'posterfile',
    'posterfilename',
    'media',
    'mediaurl',
    'creative',
    'creativeurl',
    'filename',
    'file',
    'link',
    'url',
    'drivelink',
    'googledrive',
    'graphic',
    'banner',
    'asset',
    'attachment',
    'visual',
    'thumbnail',
  ],
};

function normalizeHeaderKey(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function detectColumnRole(headerText: string): ColumnRole | null {
  const key = normalizeHeaderKey(headerText);
  if (!key) return null;
  for (const [role, aliases] of Object.entries(HEADER_ALIASES) as Array<[ColumnRole, string[]]>) {
    if (aliases.includes(key)) {
      return role;
    }
  }
  if (key.includes('caption') || key.includes('copy') || key.includes('description') || key.includes('detail')) return 'caption';
  if (key.includes('title') || key.includes('topic') || key.includes('heading') || key.includes('hook')) return 'title';
  if (key.includes('hashtag')) return 'hashtags';
  if (key.includes('platform') || key.includes('channel')) return 'platform';
  if (
    key.includes('poster') ||
    key.includes('image') ||
    key.includes('media') ||
    key.includes('photo') ||
    key.includes('creative') ||
    key.includes('graphic') ||
    key.includes('banner') ||
    key.includes('drive')
  ) {
    return 'poster';
  }
  if (key.includes('date') && key.includes('time')) return 'schedule';
  if (key.includes('date')) return 'date';
  if (key.includes('time') || key.includes('timing')) return 'time';
  if (key.includes('day')) return 'dayNumber';
  if (key.includes('lang')) return 'language';
  return null;
}

function extractCellRawValue(cell: ExcelJS.Cell): unknown {
  const val = cell.value;
  if (val === null || val === undefined) return '';
  if (val instanceof Date) return val;
  if (typeof val === 'object') {
    if ('formula' in val && typeof val.formula === 'string') {
      const imgFormula = val.formula.match(/IMAGE\s*\(\s*["']([^"']+)["']/i);
      if (imgFormula?.[1]) {
        return imgFormula[1];
      }
    }
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((part) => part.text).join('');
    }
    if ('hyperlink' in val && typeof val.hyperlink === 'string') {
      return val.hyperlink;
    }
    if ('result' in val && val.result !== undefined) {
      return val.result;
    }
    if ('text' in val && typeof val.text === 'string') {
      return val.text;
    }
  }
  return val;
}

function extractCellText(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) return val.toISOString();
  const str = String(val).trim();
  const imgFormula = str.match(/^=?\s*IMAGE\s*\(\s*["']([^"']+)["']/i);
  if (imgFormula?.[1]) {
    return imgFormula[1].trim();
  }
  return str;
}

function parsePlatformValue(raw: string): SocialPlatform {
  const lower = raw.toLowerCase().trim();
  if (!lower) return 'both';
  const hasIg = lower.includes('insta') || lower === 'ig' || lower.includes('ig ');
  const hasFb = lower.includes('face') || lower === 'fb' || lower.includes('fb ');
  if (hasIg && !hasFb) return 'instagram';
  if (hasFb && !hasIg) return 'facebook';
  return 'both';
}

function parseTimeString(raw: unknown): { hours: number; minutes: number } | null {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return { hours: raw.getUTCHours(), minutes: raw.getUTCMinutes() };
  }
  if (typeof raw === 'number' && raw >= 0 && raw < 1) {
    const totalMinutes = Math.round(raw * 24 * 60);
    return {
      hours: Math.floor(totalMinutes / 60) % 24,
      minutes: totalMinutes % 60,
    };
  }
  const text = extractCellText(raw);
  if (!text) return null;

  const match = text.match(/^(\d{1,2})(?::(\d{1,2}))?(?::\d{1,2})?\s*(am|pm)?$/i);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2] || '0');
  const meridiem = match[3]?.toLowerCase();

  if (meridiem === 'pm' && hours < 12) hours += 12;
  if (meridiem === 'am' && hours === 12) hours = 0;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return { hours, minutes };
}

function parseDateValue(
  raw: unknown
): { year: number; month: number; day: number; hours?: number; minutes?: number } | null {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return {
      year: raw.getUTCFullYear(),
      month: raw.getUTCMonth() + 1,
      day: raw.getUTCDate(),
      hours: raw.getUTCHours(),
      minutes: raw.getUTCMinutes(),
    };
  }

  if (typeof raw === 'number' && raw > 25000 && raw < 90000) {
    const utcMs = Date.UTC(1899, 11, 30) + raw * 86400 * 1000;
    const dt = new Date(utcMs);
    return {
      year: dt.getUTCFullYear(),
      month: dt.getUTCMonth() + 1,
      day: dt.getUTCDate(),
      hours: dt.getUTCHours(),
      minutes: dt.getUTCMinutes(),
    };
  }

  const text = extractCellText(raw);
  if (!text) return null;

  const dmy = text.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:\s+(.+))?$/);
  if (dmy) {
    const first = Number(dmy[1]);
    const second = Number(dmy[2]);
    const year = Number(dmy[3]);
    const day = second > 12 ? second : first;
    const month = second > 12 ? first : second;
    const parsedTime = dmy[4] ? parseTimeString(dmy[4]) : null;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return {
        year,
        month,
        day,
        hours: parsedTime?.hours,
        minutes: parsedTime?.minutes,
      };
    }
  }

  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) {
    return {
      year: parsed.getFullYear(),
      month: parsed.getMonth() + 1,
      day: parsed.getDate(),
      hours: text.includes(':') ? parsed.getHours() : undefined,
      minutes: text.includes(':') ? parsed.getMinutes() : undefined,
    };
  }

  return null;
}

function buildScheduledIso(
  scheduleRaw: unknown,
  dateRaw: unknown,
  timeRaw: unknown,
  fallbackDayOffset: number,
  tzOffsetMinutes: number
): { iso: string; warning?: string } {
  const parsedSchedule = parseDateValue(scheduleRaw);
  const parsedDate = parseDateValue(dateRaw);
  const parsedTime = parseTimeString(timeRaw);

  const datePart = parsedSchedule || parsedDate;
  if (datePart) {
    const hours =
      parsedTime?.hours ??
      (parsedSchedule?.hours !== undefined &&
      (parsedSchedule.hours !== 0 || parsedSchedule.minutes !== 0)
        ? parsedSchedule.hours
        : 11);
    const minutes =
      parsedTime?.minutes ??
      (parsedSchedule?.minutes !== undefined &&
      (parsedSchedule.hours !== 0 || parsedSchedule.minutes !== 0)
        ? parsedSchedule.minutes
        : 0);

    const utcMs =
      Date.UTC(datePart.year, datePart.month - 1, datePart.day, hours, minutes, 0) +
      tzOffsetMinutes * 60_000;
    const dt = new Date(utcMs);
    if (!Number.isNaN(dt.getTime())) {
      return { iso: dt.toISOString() };
    }
  }

  const localNow = new Date(Date.now() - tzOffsetMinutes * 60_000);
  const targetYear = localNow.getUTCFullYear();
  const targetMonth = localNow.getUTCMonth();
  const targetDay = localNow.getUTCDate() + fallbackDayOffset;
  const fallbackHours = parsedTime?.hours ?? 11;
  const fallbackMinutes = parsedTime?.minutes ?? 0;
  const utcMs =
    Date.UTC(targetYear, targetMonth, targetDay, fallbackHours, fallbackMinutes, 0) +
    tzOffsetMinutes * 60_000;

  return {
    iso: new Date(utcMs).toISOString(),
    warning:
      scheduleRaw || dateRaw
        ? 'Could not parse date cell; defaulted to sequential schedule.'
        : undefined,
  };
}

function normalizeCloudImageUrl(urlStr: string): string {
  try {
    const u = new URL(urlStr);
    // Google Drive share link -> direct image thumbnail endpoint
    if (u.hostname.includes('drive.google.com')) {
      const fileMatch = u.pathname.match(/\/file\/d\/([^/]+)/);
      const id = fileMatch?.[1] || u.searchParams.get('id');
      if (id) {
        return `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w1600`;
      }
    }
    // Dropbox share link -> raw image stream
    if (u.hostname.includes('dropbox.com')) {
      u.searchParams.delete('dl');
      u.searchParams.set('raw', '1');
      return u.toString();
    }
  } catch {
    // Keep original if URL parsing fails
  }
  return urlStr;
}

function sanitizePosterReference(raw: string): {
  imageUrl: string;
  posterFileName: string;
  warning?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { imageUrl: '', posterFileName: '' };
  }
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/src/assets/images/')) {
    return { imageUrl: trimmed, posterFileName: trimmed.split('/').pop() || '' };
  }
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        const directUrl = normalizeCloudImageUrl(trimmed);
        return {
          imageUrl: directUrl,
          posterFileName: parsed.pathname.split('/').pop() || 'remote_poster.jpg',
        };
      }
    } catch {
      return {
        imageUrl: '',
        posterFileName: trimmed,
        warning: 'Invalid image URL ignored.',
      };
    }
  }
  return { imageUrl: '', posterFileName: trimmed };
}

async function extractEmbeddedImagesByRow(
  workbook: ExcelJS.Workbook,
  worksheet: ExcelJS.Worksheet
): Promise<Map<number, { imageUrl: string; fileName: string }>> {
  const map = new Map<number, { imageUrl: string; fileName: string }>();
  const sheetImages =
    typeof worksheet.getImages === 'function' ? worksheet.getImages() : [];
  if (sheetImages.length === 0) return map;

  await fs.promises.mkdir(UPLOADS_DIR, { recursive: true });

  const writeTasks: Array<Promise<void>> = [];

  for (const imgRef of sheetImages) {
    const mediaId = Number(imgRef.imageId);
    const media = Number.isFinite(mediaId) ? workbook.getImage(mediaId) : undefined;
    if (!media) continue;

    let imgBuffer: Buffer | null = null;
    if (media.buffer) {
      imgBuffer = Buffer.isBuffer(media.buffer)
        ? media.buffer
        : Buffer.from(media.buffer);
    } else if (media.base64) {
      const cleanB64 = media.base64.replace(
        /^data:image\/[a-zA-Z0-9+.-]+;base64,/,
        ''
      );
      imgBuffer = Buffer.from(cleanB64, 'base64');
    }
    if (!imgBuffer || imgBuffer.length === 0) continue;

    const rawExt = (media.extension || 'png').toLowerCase();
    const safeExt =
      rawExt === 'jpeg' || rawExt === 'jpg'
        ? '.jpg'
        : rawExt === 'webp'
          ? '.webp'
          : rawExt === 'gif'
            ? '.gif'
            : '.png';

    const tl = imgRef.range?.tl;
    let oneBasedRow = 1;
    if (typeof tl?.row === 'number') {
      const frac = tl.row - Math.floor(tl.row);
      oneBasedRow = (frac > 0.85 ? Math.ceil(tl.row) : Math.floor(tl.row)) + 1;
    } else if (typeof tl?.nativeRow === 'number') {
      oneBasedRow = tl.nativeRow + 1;
    }

    if (map.has(oneBasedRow)) continue;

    const savedName = `xl_poster_${crypto.randomUUID()}${safeExt}`;
    const destPath = path.join(UPLOADS_DIR, savedName);
    const bufToWrite = imgBuffer;
    map.set(oneBasedRow, {
      imageUrl: `/uploads/${savedName}`,
      fileName: media.filename
        ? path.basename(media.filename)
        : `row_${oneBasedRow}_poster${safeExt}`,
    });
    writeTasks.push(fs.promises.writeFile(destPath, bufToWrite));
  }

  if (writeTasks.length > 0) {
    await Promise.all(writeTasks);
  }

  return map;
}

async function extractWorkbookMediaSequential(
  workbook: ExcelJS.Workbook
): Promise<Array<{ imageUrl: string; fileName: string }>> {
  const rawMedia = (workbook as unknown as {
    media?: Array<{
      type?: string;
      extension?: string;
      buffer?: Uint8Array | Buffer;
      base64?: string;
      name?: string;
    }>;
  }).media;
  if (!Array.isArray(rawMedia) || rawMedia.length === 0) return [];

  await fs.promises.mkdir(UPLOADS_DIR, { recursive: true });
  const results: Array<{ imageUrl: string; fileName: string }> = [];
  const writeTasks: Array<Promise<void>> = [];

  for (let i = 0; i < rawMedia.length; i++) {
    const media = rawMedia[i];
    if (!media || (media.type && media.type !== 'image')) continue;
    let imgBuffer: Buffer | null = null;
    if (media.buffer) {
      imgBuffer = Buffer.isBuffer(media.buffer) ? media.buffer : Buffer.from(media.buffer);
    } else if (media.base64) {
      const cleanB64 = media.base64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      imgBuffer = Buffer.from(cleanB64, 'base64');
    }
    if (!imgBuffer || imgBuffer.length === 0) continue;

    const rawExt = (media.extension || 'png').toLowerCase();
    const safeExt =
      rawExt === 'jpeg' || rawExt === 'jpg'
        ? '.jpg'
        : rawExt === 'webp'
          ? '.webp'
          : rawExt === 'gif'
            ? '.gif'
            : '.png';

    const savedName = `xl_media_${crypto.randomUUID()}${safeExt}`;
    const destPath = path.join(UPLOADS_DIR, savedName);
    results.push({
      imageUrl: `/uploads/${savedName}`,
      fileName: media.name || `sheet_image_${i + 1}${safeExt}`,
    });
    writeTasks.push(fs.promises.writeFile(destPath, imgBuffer));
  }

  if (writeTasks.length > 0) {
    await Promise.all(writeTasks);
  }
  return results;
}

function findBestHeaderInWorksheet(worksheet: ExcelJS.Worksheet): {
  headerRowNumber: number;
  columnMap: Map<number, ColumnRole>;
  detectedColumns: Record<string, string>;
} | null {
  const scanLimit = Math.min(15, Math.max(worksheet.rowCount, 1));
  let fallbackSingle: {
    headerRowNumber: number;
    columnMap: Map<number, ColumnRole>;
    detectedColumns: Record<string, string>;
  } | null = null;

  for (let r = 1; r <= scanLimit; r++) {
    const row = worksheet.getRow(r);
    let matches = 0;
    const tempMap = new Map<number, ColumnRole>();
    const tempDetected: Record<string, string> = {};

    row.eachCell((cell, colNumber) => {
      const text = extractCellText(extractCellRawValue(cell));
      const role = detectColumnRole(text);
      if (role && !Object.values(tempMap).includes(role)) {
        tempMap.set(colNumber, role);
        tempDetected[role] = text;
        matches++;
      } else if (role && !tempMap.has(colNumber)) {
        tempMap.set(colNumber, role);
        tempDetected[role] = text;
        matches++;
      }
    });

    if (matches >= 2) {
      return {
        headerRowNumber: r,
        columnMap: tempMap,
        detectedColumns: tempDetected,
      };
    }
    if (matches === 1 && !fallbackSingle) {
      fallbackSingle = {
        headerRowNumber: r,
        columnMap: tempMap,
        detectedColumns: tempDetected,
      };
    }
  }

  return fallbackSingle;
}

async function extractZipImagesAndCleanXlsx(buffer: Buffer): Promise<{
  cleanedBuffer: Buffer;
  zipImagesByRow: Map<number, { imageUrl: string; fileName: string }>;
  zipMediaList: Array<{ imageUrl: string; fileName: string }>;
}> {
  const zip = await JSZip.loadAsync(buffer);
  const zipImagesByRow = new Map<number, { imageUrl: string; fileName: string }>();
  const zipMediaList: Array<{ imageUrl: string; fileName: string }> = [];

  await fs.promises.mkdir(UPLOADS_DIR, { recursive: true });
  const writeTasks: Array<Promise<void>> = [];

  // Map xl/media/* file paths -> saved upload info
  const savedMediaByZipPath = new Map<string, { imageUrl: string; fileName: string }>();
  const mediaPaths = Object.keys(zip.files)
    .filter((p) => /^xl\/media\/[^/]+$/i.test(p) && !zip.files[p].dir)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  for (const mediaPath of mediaPaths) {
    const file = zip.files[mediaPath];
    const imgBuf = await file.async('nodebuffer');
    if (!imgBuf || imgBuf.length === 0) continue;

    const ext = path.extname(mediaPath).toLowerCase();
    const safeExt =
      ext === '.jpg' || ext === '.jpeg'
        ? '.jpg'
        : ext === '.webp'
          ? '.webp'
          : ext === '.gif'
            ? '.gif'
            : '.png';
    const savedName = `xl_zip_${crypto.randomUUID()}${safeExt}`;
    const destPath = path.join(UPLOADS_DIR, savedName);
    const info = {
      imageUrl: `/uploads/${savedName}`,
      fileName: path.basename(mediaPath),
    };
    savedMediaByZipPath.set(mediaPath.toLowerCase(), info);
    zipMediaList.push(info);
    writeTasks.push(fs.promises.writeFile(destPath, imgBuf));
  }

  // Parse drawing rels & anchors so embedded row images keep their exact row positions
  const drawingXmlPaths = Object.keys(zip.files).filter(
    (p) => /^xl\/drawings\/[^/]+\.xml$/i.test(p) && !zip.files[p].dir
  );

  for (const drawingPath of drawingXmlPaths) {
    const baseName = path.basename(drawingPath);
    const relsPath = `xl/drawings/_rels/${baseName}.rels`;
    const rIdToMedia = new Map<string, { imageUrl: string; fileName: string }>();

    const relsFile = zip.files[relsPath];
    if (relsFile) {
      const relsXml = await relsFile.async('string');
      const relTagMatches = relsXml.matchAll(/<Relationship\b[^>]*>/gi);
      for (const m of relTagMatches) {
        const tag = m[0];
        const idMatch = tag.match(/\bId=["']([^"']+)["']/i);
        const targetMatch = tag.match(/\bTarget=["']([^"']+)["']/i);
        if (!idMatch || !targetMatch) continue;

        let target = targetMatch[1].replace(/\\/g, '/');
        if (target.startsWith('../')) {
          target = `xl/${target.slice(3)}`;
        } else if (target.startsWith('/')) {
          target = target.slice(1);
        } else if (!target.startsWith('xl/')) {
          target = `xl/drawings/${target}`;
        }
        const mediaInfo = savedMediaByZipPath.get(target.toLowerCase());
        if (mediaInfo) {
          rIdToMedia.set(idMatch[1], mediaInfo);
        }
      }
    }

    const drawingXml = await zip.files[drawingPath].async('string');
    const anchorMatches = drawingXml.matchAll(
      /<(?:xdr:)?(?:twoCellAnchor|oneCellAnchor)\b[\s\S]*?<\/(?:xdr:)?(?:twoCellAnchor|oneCellAnchor)>/gi
    );
    for (const am of anchorMatches) {
      const block = am[0];
      const rowMatch = block.match(
        /<(?:xdr:)?from>[\s\S]*?<(?:xdr:)?row>(\d+)<\/(?:xdr:)?row>/i
      );
      const embedMatch = block.match(/\br:(?:embed|link)=["']([^"']+)["']/i);
      if (!rowMatch || !embedMatch) continue;

      const oneBasedRow = Number(rowMatch[1]) + 1;
      const mediaInfo = rIdToMedia.get(embedMatch[1]);
      if (mediaInfo && !zipImagesByRow.has(oneBasedRow)) {
        zipImagesByRow.set(oneBasedRow, mediaInfo);
      }
    }
  }

  if (writeTasks.length > 0) {
    await Promise.all(writeTasks);
  }

  // Strip drawing/vml tags from worksheets & rels so ExcelJS never crashes on broken anchors
  for (const zipPath of Object.keys(zip.files)) {
    if (zip.files[zipPath].dir) continue;
    if (/^xl\/worksheets\/[^/]+\.xml$/i.test(zipPath)) {
      const xml = await zip.files[zipPath].async('string');
      const cleaned = xml
        .replace(/<drawing\b[^>]*\/?>(?:<\/drawing>)?/gi, '')
        .replace(/<legacyDrawing\b[^>]*\/?>(?:<\/legacyDrawing>)?/gi, '')
        .replace(/<legacyDrawingHF\b[^>]*\/?>(?:<\/legacyDrawingHF>)?/gi, '');
      zip.file(zipPath, cleaned);
    } else if (/^xl\/worksheets\/_rels\/[^/]+\.rels$/i.test(zipPath)) {
      const relXml = await zip.files[zipPath].async('string');
      const cleanedRel = relXml.replace(
        /<Relationship\b[^>]*Type=["'][^"']*(?:drawing|vmlDrawing)[^"']*["'][^>]*\/?>(?:<\/Relationship>)?/gi,
        ''
      );
      zip.file(zipPath, cleanedRel);
    } else if (/^xl\/(?:drawings|comments|vmlDrawings)\//i.test(zipPath)) {
      zip.remove(zipPath);
    }
  }

  const cleanedBuffer = await zip.generateAsync({ type: 'nodebuffer' });
  return { cleanedBuffer, zipImagesByRow, zipMediaList };
}

export async function parseSpreadsheetBuffer(
  buffer: Buffer,
  fileName: string,
  startingDayNumber: number,
  tzOffsetMinutes?: number
): Promise<SheetPreviewResult> {
  const resolvedTzOffset =
    typeof tzOffsetMinutes === 'number' && Number.isFinite(tzOffsetMinutes)
      ? tzOffsetMinutes
      : new Date().getTimezoneOffset();
  const ext = fileName.toLowerCase().split('.').pop() || '';
  const workbook = new ExcelJS.Workbook();

  let zipImagesByRow = new Map<number, { imageUrl: string; fileName: string }>();
  let zipMediaList: Array<{ imageUrl: string; fileName: string }> = [];

  if (ext === 'csv') {
    await workbook.csv.read(Readable.from(buffer));
  } else if (ext === 'xlsx') {
    try {
      await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    } catch {
      const fallback = await extractZipImagesAndCleanXlsx(buffer);
      zipImagesByRow = fallback.zipImagesByRow;
      zipMediaList = fallback.zipMediaList;
      await workbook.xlsx.load(fallback.cleanedBuffer as unknown as ArrayBuffer);
    }
  } else {
    throw new Error('Please upload a .xlsx or .csv file.');
  }

  if (!workbook.worksheets || workbook.worksheets.length === 0) {
    throw new Error('The spreadsheet has no worksheets.');
  }

  let worksheet: ExcelJS.Worksheet | undefined;
  let headerResult: ReturnType<typeof findBestHeaderInWorksheet> = null;

  for (const ws of workbook.worksheets) {
    if (!ws || ws.rowCount < 2) continue;
    const found = findBestHeaderInWorksheet(ws);
    if (found) {
      worksheet = ws;
      headerResult = found;
      break;
    }
  }

  if (!worksheet) {
    worksheet = workbook.worksheets.find((ws) => ws && ws.rowCount >= 2);
  }
  if (!worksheet) {
    throw new Error('The spreadsheet is empty or missing data rows.');
  }
  if (!headerResult || headerResult.columnMap.size === 0) {
    throw new Error(
      'Could not detect columns. Include headers such as Title, Caption, Date, Time, and Platform.'
    );
  }

  const { headerRowNumber, columnMap, detectedColumns } = headerResult;

  // Extract any images embedded directly inside the .xlsx worksheet
  const excelJsImagesByRow =
    ext === 'xlsx' && zipImagesByRow.size === 0
      ? await extractEmbeddedImagesByRow(workbook, worksheet)
      : new Map<number, { imageUrl: string; fileName: string }>();
  const embeddedImagesByRow =
    zipImagesByRow.size > 0 ? zipImagesByRow : excelJsImagesByRow;

  // Fallback for in-cell / richData Excel images where row-anchored images are empty
  const fallbackMediaList =
    ext === 'xlsx' && embeddedImagesByRow.size === 0
      ? zipMediaList.length > 0
        ? zipMediaList
        : await extractWorkbookMediaSequential(workbook)
      : [];

  const rows: ParsedSheetRow[] = [];
  let seqIndex = 0;
  let consecutiveEmptyRows = 0;
  const maxImageRow = Array.from(embeddedImagesByRow.keys()).reduce(
    (max, k) => (k > max ? k : max),
    0
  );
  const maxRow = Math.min(Math.max(worksheet.rowCount, maxImageRow), 5000);

  for (let r = headerRowNumber + 1; r <= maxRow; r++) {
    const row = worksheet.getRow(r);
    const valuesByRole: Partial<Record<ColumnRole, unknown>> = {};
    let hasAnyValue = false;

    columnMap.forEach((role, colNumber) => {
      const rawVal = extractCellRawValue(row.getCell(colNumber));
      if (extractCellText(rawVal) !== '') {
        hasAnyValue = true;
      }
      valuesByRole[role] = rawVal;
    });

    const embeddedImg = embeddedImagesByRow.get(r);
    if (!hasAnyValue && !embeddedImg) {
      consecutiveEmptyRows++;
      if (consecutiveEmptyRows >= 50) break;
      continue;
    }
    consecutiveEmptyRows = 0;
    seqIndex++;

    const warnings: string[] = [];
    const rawDay = Number(extractCellText(valuesByRole.dayNumber));
    const dayNumber =
      Number.isFinite(rawDay) && rawDay >= 1
        ? Math.floor(rawDay)
        : startingDayNumber + seqIndex - 1;

    const rawTitle = extractCellText(valuesByRole.title);
    const rawCaption = extractCellText(valuesByRole.caption);

    const title = rawTitle || (rawCaption ? rawCaption.slice(0, 48) : `Post Day ${dayNumber}`);
    const caption = rawCaption || rawTitle;

    if (!rawCaption && !rawTitle) {
      warnings.push('Missing both title and caption.');
    }

    const hashtags = extractCellText(valuesByRole.hashtags);
    const platform = parsePlatformValue(extractCellText(valuesByRole.platform));
    const language = extractCellText(valuesByRole.language) || 'English';

    const scheduleResult = buildScheduledIso(
      valuesByRole.schedule,
      valuesByRole.date,
      valuesByRole.time,
      seqIndex - 1,
      resolvedTzOffset
    );
    if (scheduleResult.warning) {
      warnings.push(scheduleResult.warning);
    }

    const posterInfo = sanitizePosterReference(extractCellText(valuesByRole.poster));
    if (posterInfo.warning) {
      warnings.push(posterInfo.warning);
    }

    const sequentialFallbackImg =
      !embeddedImg && !posterInfo.imageUrl && fallbackMediaList[seqIndex - 1]
        ? fallbackMediaList[seqIndex - 1]
        : undefined;

    const finalImageUrl =
      embeddedImg?.imageUrl || posterInfo.imageUrl || sequentialFallbackImg?.imageUrl || '';
    const finalPosterName =
      posterInfo.posterFileName || embeddedImg?.fileName || sequentialFallbackImg?.fileName || '';

    const valid = Boolean(title.trim() && caption.trim());

    rows.push({
      rowIndex: r,
      dayNumber,
      title,
      caption,
      hashtags,
      platform,
      language,
      scheduledAt: scheduleResult.iso,
      imageUrl: finalImageUrl,
      posterFileName: finalPosterName,
      warnings,
      valid,
    });
  }

  if (rows.length === 0) {
    throw new Error('No content rows were found below the header row.');
  }

  return {
    rows,
    detectedColumns,
    embeddedImagesCount:
      embeddedImagesByRow.size > 0 ? embeddedImagesByRow.size : fallbackMediaList.length,
    totalRows: rows.length,
    validRows: rows.filter((r) => r.valid).length,
  };
}

export async function buildSampleTemplateWorkbook(): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Content Calendar');

  sheet.columns = [
    { header: 'Day', key: 'day', width: 8 },
    { header: 'Title', key: 'title', width: 28 },
    { header: 'Caption', key: 'caption', width: 52 },
    { header: 'Hashtags', key: 'hashtags', width: 32 },
    { header: 'Platform', key: 'platform', width: 22 },
    { header: 'Date', key: 'date', width: 14 },
    { header: 'Time', key: 'time', width: 12 },
    { header: 'Language', key: 'language', width: 12 },
    { header: 'Image URL / Poster File', key: 'poster', width: 32 },
  ];

  sheet.getRow(1).font = { bold: true };

  const today = new Date();
  const formatDmy = (offset: number) => {
    const dt = new Date(today.getTime() + offset * 86400000);
    const dd = String(dt.getDate()).padStart(2, '0');
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}/${dt.getFullYear()}`;
  };

  sheet.addRows([
    {
      day: 1,
      title: 'Personal Loan Instant Check',
      caption: 'Check your personal loan eligibility online in 2 minutes with transparent EMI plans.',
      hashtags: '#PersonalLoan #InstantApproval #SmartFinance',
      platform: 'Instagram & Facebook',
      date: formatDmy(0),
      time: '11:00 AM',
      language: 'English',
      poster: 'poster_day1.jpg',
    },
    {
      day: 2,
      title: 'Education Loan for 2027 Intake',
      caption: 'Fund tuition and living expenses for top universities in India and abroad.',
      hashtags: '#EducationLoan #StudyAbroad #HigherStudies',
      platform: 'Instagram',
      date: formatDmy(1),
      time: '11:00 AM',
      language: 'English',
      poster: 'poster_day2.jpg',
    },
    {
      day: 3,
      title: 'Home Loan Balance Transfer',
      caption: 'Lower your monthly home loan EMI by switching to competitive interest rates.',
      hashtags: '#HomeLoan #BalanceTransfer #DreamHome',
      platform: 'Facebook',
      date: formatDmy(2),
      time: '06:00 PM',
      language: 'English',
      poster: 'poster_day3.jpg',
    },
  ]);

  const out = await workbook.xlsx.writeBuffer();
  return Buffer.from(out);
}
