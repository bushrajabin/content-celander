import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  Images,
  Loader2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  commitExcelImport,
  previewExcelSheet,
  uploadBulkPosterImages,
  uploadPosterImage,
} from '../api/client';
import type { ParsedSheetRow, PublicSocialAccount, SheetPreviewResult } from '../types';

interface ExcelImportModalProps {
  open: boolean;
  accounts: PublicSocialAccount[];
  defaultAccountId: string;
  onClose: () => void;
  onImported: (accountId: string, importedCount: number, publishedNow: number) => void;
}

export function ExcelImportModal({
  open,
  accounts,
  defaultAccountId,
  onClose,
  onImported,
}: ExcelImportModalProps) {
  const sheetInputRef = useRef<HTMLInputElement | null>(null);
  const postersInputRef = useRef<HTMLInputElement | null>(null);

  const [targetAccountId, setTargetAccountId] = useState(defaultAccountId);
  const [sheetFile, setSheetFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<SheetPreviewResult | null>(null);
  const [rows, setRows] = useState<ParsedSheetRow[]>([]);
  const [uploadedPosters, setUploadedPosters] = useState<
    Array<{ originalName: string; imageUrl: string }>
  >([]);

  const [replaceExisting, setReplaceExisting] = useState(false);
  const [autoApprove, setAutoApprove] = useState(false);
  const [autoPublishOnApprove, setAutoPublishOnApprove] = useState(true);

  const [parsing, setParsing] = useState(false);
  const [uploadingPosters, setUploadingPosters] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setTargetAccountId(defaultAccountId || accounts[0]?.id || 'acc_primary');
      setSheetFile(null);
      setPreview(null);
      setRows([]);
      setUploadedPosters([]);
      setReplaceExisting(false);
      setAutoApprove(false);
      setAutoPublishOnApprove(true);
      setError(null);
    }
    wasOpenRef.current = open;
  }, [open, defaultAccountId, accounts]);

  if (!open) return null;

  const applyPosterMatches = (
    targetRows: ParsedSheetRow[],
    posters: Array<{ originalName: string; imageUrl: string }>
  ): ParsedSheetRow[] => {
    if (posters.length === 0) return targetRows;
    const byLowerName = new Map(
      posters.map((p) => [p.originalName.toLowerCase().trim(), p.imageUrl])
    );

    return targetRows.map((row, index) => {
      if (row.imageUrl) return row;
      const rawName = row.posterFileName.toLowerCase().trim();
      const targetName = rawName.split(/[\\/]/).pop() || rawName;
      if (targetName && byLowerName.has(targetName)) {
        return { ...row, imageUrl: byLowerName.get(targetName)! };
      }
      if (targetName) {
        const baseTarget = targetName.replace(/\.[^.]+$/, '');
        const fuzzyMatch = posters.find(
          (p) => p.originalName.toLowerCase().replace(/\.[^.]+$/, '') === baseTarget
        );
        if (fuzzyMatch) {
          return { ...row, imageUrl: fuzzyMatch.imageUrl };
        }
      }
      if (!targetName && posters[index]) {
        return {
          ...row,
          imageUrl: posters[index].imageUrl,
          posterFileName: posters[index].originalName,
        };
      }
      return row;
    });
  };

  const handleRowPosterUpload = async (rowIndex: number, file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      const uploaded = await uploadPosterImage(file);
      setRows((prev) =>
        prev.map((r) =>
          r.rowIndex === rowIndex
            ? { ...r, imageUrl: uploaded.imageUrl, posterFileName: uploaded.fileName }
            : r
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload row poster.');
    }
  };

  const handleSheetSelected = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setSheetFile(file);
    setParsing(true);
    try {
      const result = await previewExcelSheet(file, replaceExisting, targetAccountId);
      setPreview(result);
      setRows(applyPosterMatches(result.rows, uploadedPosters));
    } catch (err) {
      setPreview(null);
      setRows([]);
      setError(err instanceof Error ? err.message : 'Failed to read Excel file.');
    } finally {
      setParsing(false);
    }
  };

  const handleBulkPostersSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    setUploadingPosters(true);
    try {
      const uploaded = await uploadBulkPosterImages(files);
      const merged = [...uploadedPosters, ...uploaded];
      setUploadedPosters(merged);
      setRows((prev) => applyPosterMatches(prev, merged));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload poster images.');
    } finally {
      setUploadingPosters(false);
    }
  };

  const handleRemoveRow = (rowIndex: number) => {
    setRows((prev) => prev.filter((r) => r.rowIndex !== rowIndex));
  };

  const handleCommit = async () => {
    const validRows = rows.filter((r) => r.valid);
    if (validRows.length === 0) {
      setError('No valid rows left to import.');
      return;
    }

    setError(null);
    setCommitting(true);
    try {
      const res = await commitExcelImport({
        accountId: targetAccountId,
        rows: validRows,
        replaceExisting,
        autoApprove,
        autoPublishOnApprove,
      });
      onImported(res.accountId, res.importedCount, res.publishedNow);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk import failed.');
    } finally {
      setCommitting(false);
    }
  };

  const validCount = rows.filter((r) => r.valid).length;
  const selectedAccountName =
    accounts.find((a) => a.id === targetAccountId)?.name || 'Selected Account';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="excel-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#0F1523] shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-3">
            <FileSpreadsheet className="h-5 w-5 text-indigo-400 shrink-0" />
            <div>
              <h2 id="excel-modal-title" className="text-base font-semibold text-slate-50">
                Import Excel Sheet to Account Calendar
              </h2>
              <p className="text-xs text-slate-400">
                Choose the target Instagram / Facebook account and upload its separate 30-post `.xlsx` or `.csv` schedule.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* Target Account Selection */}
          <div className="rounded-xl border border-slate-800 bg-[#090D16] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-100">
                Target Account for This Spreadsheet
              </div>
              <div className="text-[11px] text-slate-400">
                Each account maintains its own 30-post schedule and auto-posts from its own connected IG / FB profile.
              </div>
            </div>
            <select
              value={targetAccountId}
              onChange={(e) => setTargetAccountId(e.target.value)}
              className="sm:w-64 rounded-lg border border-slate-700 bg-[#101624] px-3.5 py-2 text-xs font-medium text-slate-100 focus:border-indigo-500 focus:outline-none"
            >
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}{' '}
                  {acc.igUsername
                    ? `(@${acc.igUsername})`
                    : acc.pageName
                      ? `(${acc.pageName})`
                      : '(Sandbox)'}
                </option>
              ))}
            </select>
          </div>

          {/* Upload Controls Row */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* 1. Spreadsheet Picker */}
            <div className="rounded-xl border border-slate-800 bg-[#090D16] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-100">
                  1. Upload Excel (.xlsx) or CSV Sheet
                </span>
                <a
                  href="/api/import/template.xlsx"
                  download="socialflow_content_template.xlsx"
                  className="inline-flex items-center gap-1 text-xs text-indigo-400 hover:text-indigo-300"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Sample .xlsx</span>
                </a>
              </div>

              <input
                ref={sheetInputRef}
                type="file"
                accept=".xlsx,.csv"
                className="hidden"
                onChange={(e) => {
                  void handleSheetSelected(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />

              <button
                type="button"
                onClick={() => sheetInputRef.current?.click()}
                disabled={parsing}
                className="flex w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-700 bg-[#101624]/60 px-4 py-5 text-center hover:border-indigo-500 transition-colors"
              >
                {parsing ? (
                  <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
                ) : (
                  <Upload className="h-5 w-5 text-slate-400" />
                )}
                <div className="text-xs text-slate-200 font-medium">
                  {sheetFile ? sheetFile.name : 'Choose .xlsx or .csv file'}
                </div>
                <div className="text-[11px] text-slate-500">
                  Extracts embedded Excel images, Drive/HTTPS links, Title, Caption, Date & Time
                </div>
              </button>
            </div>

            {/* 2. Optional Bulk Poster Images Uploader */}
            <div className="rounded-xl border border-slate-800 bg-[#090D16] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-100">
                  2. Bulk Attach Poster Images (Optional)
                </span>
                {uploadedPosters.length > 0 && (
                  <span className="font-mono text-xs text-emerald-400 tabular-nums">
                    {uploadedPosters.length} uploaded
                  </span>
                )}
              </div>

              <input
                ref={postersInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={(e) => void handleBulkPostersSelected(e.target.files)}
              />

              <button
                type="button"
                onClick={() => postersInputRef.current?.click()}
                disabled={uploadingPosters}
                className="flex w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-700 bg-[#101624]/60 px-4 py-5 text-center hover:border-indigo-500 transition-colors"
              >
                {uploadingPosters ? (
                  <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
                ) : (
                  <Images className="h-5 w-5 text-slate-400" />
                )}
                <div className="text-xs text-slate-200 font-medium">
                  Select multiple poster images at once
                </div>
                <div className="text-[11px] text-slate-500">
                  Auto-matches filenames in your sheet (e.g. poster_day1.jpg) or links in order
                </div>
              </button>
            </div>
          </div>

          {/* Import Settings */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 rounded-xl border border-slate-800/80 bg-[#090D16]/70 p-4 text-xs">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={replaceExisting}
                onChange={(e) => setReplaceExisting(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-900 text-indigo-600"
              />
              <span className="text-slate-300">
                <strong className="block font-medium text-slate-100">
                  Replace this account&apos;s posts
                </strong>
                Clear existing posts in {selectedAccountName} first
              </span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={autoApprove}
                onChange={(e) => setAutoApprove(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-900 text-indigo-600"
              />
              <span className="text-slate-300">
                <strong className="block font-medium text-slate-100">
                  Approve immediately
                </strong>
                Skip review queue & activate auto-posting right away
              </span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={autoPublishOnApprove}
                onChange={(e) => setAutoPublishOnApprove(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-900 text-indigo-600"
              />
              <span className="text-slate-300">
                <strong className="block font-medium text-slate-100">
                  Auto-post after approval
                </strong>
                Publish automatically from {selectedAccountName} once approved
              </span>
            </label>
          </div>

          {/* Parsed Rows Preview */}
          {preview && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-slate-300">
                  Detected columns:{' '}
                  <span className="font-mono text-indigo-300">
                    {Object.entries(preview.detectedColumns)
                      .map(([role, header]) => `${role}←"${header}"`)
                      .join(' · ')}
                  </span>
                </div>
                <div className="font-mono tabular-nums text-slate-400">
                  {rows.filter((r) => Boolean(r.imageUrl)).length}/{rows.length} images · {validCount} ready
                </div>
              </div>

              {validCount > 30 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-950/30 px-4 py-2.5 text-xs text-amber-200">
                  <span>
                    This sheet has <strong>{validCount}</strong> rows (max 30 posts per account). Trim to 30 or split across multiple accounts.
                  </span>
                  <button
                    type="button"
                    onClick={() => setRows((prev) => prev.filter((r) => r.valid).slice(0, 30))}
                    className="rounded-md border border-amber-400/50 bg-amber-500/20 px-2.5 py-1 font-medium text-amber-100 hover:bg-amber-500/30 whitespace-nowrap"
                  >
                    Keep First 30 Rows
                  </button>
                </div>
              )}

              <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#090D16]">
                <div className="max-h-72 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-[#101624] border-b border-slate-800 text-slate-400">
                      <tr>
                        <th className="py-2.5 px-3 font-medium">Day</th>
                        <th className="py-2.5 px-3 font-medium">Poster</th>
                        <th className="py-2.5 px-3 font-medium">Title & Caption</th>
                        <th className="py-2.5 px-3 font-medium">Schedule</th>
                        <th className="py-2.5 px-3 font-medium">Channel</th>
                        <th className="py-2.5 px-3 font-medium">Status</th>
                        <th className="py-2.5 px-3 text-right font-medium">Remove</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {rows.map((row) => (
                        <tr key={row.rowIndex} className="hover:bg-slate-800/30">
                          <td className="py-2.5 px-3 font-mono tabular-nums text-slate-200 whitespace-nowrap">
                            Day {row.dayNumber}
                          </td>
                          <td className="py-2.5 px-3">
                            <label
                              className="h-9 w-9 overflow-hidden rounded border border-slate-800 bg-[#101624] flex items-center justify-center cursor-pointer hover:border-indigo-500 transition-colors"
                              title={
                                row.imageUrl
                                  ? `${row.posterFileName || 'Poster attached'} (click to replace)`
                                  : 'Click to attach poster image'
                              }
                            >
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp,image/gif"
                                className="hidden"
                                onChange={(e) =>
                                  void handleRowPosterUpload(row.rowIndex, e.target.files?.[0])
                                }
                              />
                              {row.imageUrl ? (
                                <img
                                  src={row.imageUrl}
                                  alt={row.title}
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <ImageIcon className="h-3.5 w-3.5 text-slate-500" />
                              )}
                            </label>
                          </td>
                          <td className="py-2.5 px-3 max-w-xs">
                            <div className="font-medium text-slate-100 truncate">
                              {row.title}
                            </div>
                            <div className="text-slate-400 truncate mt-0.5">
                              {row.caption}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                            {new Date(row.scheduledAt).toLocaleString('en-GB', {
                              day: 'numeric',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                          <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap capitalize">
                            {row.platform === 'both' ? 'IG + FB' : row.platform}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {row.valid && row.warnings.length === 0 ? (
                              <span className="inline-flex items-center gap-1 text-emerald-400">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Ready</span>
                              </span>
                            ) : (
                              <span
                                className="inline-flex items-center gap-1 text-amber-400"
                                title={row.warnings.join(' ')}
                              >
                                <AlertTriangle className="h-3.5 w-3.5" />
                                <span>{row.valid ? 'Check date' : 'Missing text'}</span>
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleRemoveRow(row.rowIndex)}
                              className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-300"
                              aria-label={`Remove row ${row.rowIndex}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-800 px-6 py-4">
          <div className="text-xs text-slate-400">
            Importing into <strong className="text-slate-200">{selectedAccountName}</strong>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={committing || validCount === 0}
              onClick={() => void handleCommit()}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {committing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>
                Import {validCount > 0 ? `${validCount} Posts` : 'Posts'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
