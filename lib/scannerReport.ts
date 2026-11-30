import type { ScanResult } from './niftyScanner';

// A small display-only report. Never restore quotes, candles or entry eligibility
// from browser storage, and never write to either paper-trading journal.
export const SCANNER_REPORT_KEY = 'scanner_last_report_v1';
export type ScanReportRow = {
  symbol: string;
  name: string;
  status: ScanResult['status'];
  reason: string;
  price?: number;
  exchangeTime?: string;
};
export type ScanReport = {
  version: 1;
  completedAt: string;
  rows: ScanReportRow[];
};
const statuses = new Set(['SHORTLIST', 'WATCH', 'UNAVAILABLE', 'CLOSED']);
export function parseScanReport(raw: string | null): ScanReport | null {
  if (!raw || raw.length > 100_000) return null;
  try {
    const report = JSON.parse(raw);
    if (
      report?.version !== 1 ||
      typeof report.completedAt !== 'string' ||
      !Number.isFinite(Date.parse(report.completedAt)) ||
      !Array.isArray(report.rows) ||
      report.rows.length < 1 ||
      report.rows.length > 50 ||
      new Set(report.rows.map((r: ScanReportRow) => r?.symbol)).size !==
        report.rows.length
    )
      return null;
    const rows: ScanReportRow[] = [];
    for (const row of report.rows) {
      if (
        !row ||
        typeof row.symbol !== 'string' ||
        !/^[A-Z0-9][A-Z0-9&.-]{0,29}$/.test(row.symbol) ||
        typeof row.name !== 'string' ||
        row.name.length > 200 ||
        !statuses.has(row.status) ||
        typeof row.reason !== 'string' ||
        row.reason.length > 1000 ||
        (row.price !== undefined &&
          (typeof row.price !== 'number' ||
            !Number.isFinite(row.price) ||
            row.price <= 0)) ||
        (row.exchangeTime !== undefined &&
          (typeof row.exchangeTime !== 'string' ||
            !Number.isFinite(Date.parse(row.exchangeTime))))
      )
        return null;
      // Pick only display fields, even if a stored object contains extra keys.
      rows.push({
        symbol: row.symbol,
        name: row.name,
        status: row.status,
        reason: row.reason,
        price: row.price,
        exchangeTime: row.exchangeTime,
      });
    }
    return { version: 1, completedAt: report.completedAt, rows };
  } catch {
    return null;
  }
}
