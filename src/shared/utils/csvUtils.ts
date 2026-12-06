/**
 * @module shared/utils/csvUtils
 * @description CSV building and download helpers for export operations: value escaping, row
 * assembly, browser download, and filename helpers.
 *
 * @remarks
 * - Every export cell goes through {@link escapeCSV}. Exports carry end-user-controlled Okta
 *   data, so no cell is interpolated directly.
 *
 * @see docs/security.md
 */

/**
 * Format a date for CSV export in `YYYY-MM-DD` form.
 *
 * @param date - A `Date`, an ISO/parseable date string, or nullish.
 * @returns The date portion of the ISO string, or `'N/A'` for nullish or
 *   unparseable input.
 *
 * @example
 * formatDateForCSV('2026-03-05T14:30:00Z'); // => '2026-03-05'
 * formatDateForCSV(null); // => 'N/A'
 */
export function formatDateForCSV(date: Date | string | null | undefined): string {
  if (!date) return 'N/A';
  const dateObj = date instanceof Date ? date : new Date(date);
  if (isNaN(dateObj.getTime())) return 'N/A';
  return dateObj.toISOString().split('T')[0];
}

/**
 * Escape a single value for safe inclusion in a CSV field.
 *
 * Values containing a comma, newline, or double quote are quoted per RFC 4180,
 * and a string starting with a formula trigger (`=`, `+`, `-`, `@`, tab, CR) is
 * prefixed with `'` so a spreadsheet renders it as text. Exports carry
 * end-user-controlled Okta data, so **every** cell goes through this function.
 *
 * @param value - The cell value to escape; nullish becomes an empty field.
 * @returns The escaped field string.
 *
 * @example
 * escapeCSV('a,b');   // => '"a,b"'
 * escapeCSV('he "x"'); // => '"he ""x"""'
 * escapeCSV('=SUM(A1)'); // => "'=SUM(A1)"
 * escapeCSV(null);     // => ''
 */
export function escapeCSV(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  let stringValue = String(value);
  // Neutralize spreadsheet formula injection. Only string inputs are prefixed
  // so numeric cells (e.g. -5) stay numeric.
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(stringValue)) {
    stringValue = `'${stringValue}`;
  }
  // Escape double quotes and wrap in quotes if contains comma, newline, or quote
  if (stringValue.includes(',') || stringValue.includes('\n') || stringValue.includes('"')) {
    return `"${stringValue.replace(/"/g, '""')}"`;
  }
  return stringValue;
}

/**
 * Assemble a full CSV document from a header row and data rows. Every cell,
 * headers included, is passed through {@link escapeCSV}.
 *
 * @param rows - Data rows; each is an array of cells aligned to `headers`.
 */
export function generateCSV(
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][],
): string {
  const headerLine = headers.map((h) => escapeCSV(h)).join(',');
  const dataLines = rows.map((row) => row.map((cell) => escapeCSV(cell)).join(','));
  return [headerLine, ...dataLines].join('\n');
}

/**
 * Trigger a browser download of CSV content as a file. Requires a DOM (runs in
 * the side panel).
 *
 * @param filename - Suggested download filename, including the `.csv` extension.
 */
export function downloadCSV(
  content: string,
  filename: string,
  mimeType = 'text/csv;charset=utf-8;',
): void {
  const blob = new Blob([content], { type: mimeType });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);

  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Sanitize a string for use in a filename: every non-alphanumeric character
 * becomes `_` and the result is lower-cased.
 *
 * @returns A filesystem-safe, lower-cased token.
 *
 * @example
 * sanitizeFilename('Sales Team (EMEA)'); // => 'sales_team__emea_'
 */
export function sanitizeFilename(name: string): string {
  return name.replace(/[^a-z0-9]/gi, '_').toLowerCase();
}

/**
 * Current date in `YYYY-MM-DD` form, for stamping export filenames.
 *
 * @returns Today's date as an ISO date string (date portion only).
 */
export function getDateForFilename(): string {
  return new Date().toISOString().split('T')[0];
}
