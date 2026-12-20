/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export function getLocalDateInputValue(d: Date = new Date()): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function formatLocalDate(dateStr: string, locale = 'pt-BR'): string {
  if (!dateStr) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  const parsed = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(dateStr);
  if (isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString(locale);
}

export function formatMeasurementDelta(valB?: number, valA?: number, unit = 'cm'): string {
  if (valA === undefined || valB === undefined) return '—';
  const diff = valB - valA;
  const sign = diff > 0 ? '+' : '';
  return `${sign}${diff.toFixed(1)} ${unit}`;
}
