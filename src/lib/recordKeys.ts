import type { ValidatedRecord } from './types';

/**
 * Stable keys for review marks. A mark is stored against the invoice itself
 * (document id + invoice number + account), not the row position in the file,
 * so it survives re-exporting or reloading the same report.
 */
export interface RecordKeys {
  keyOfId: Map<string, string>; // row id (as text) -> stable key
  idOfKey: Map<string, string>; // stable key -> row id (as text)
}

const clean = (value: unknown) => String(value ?? '').trim().toUpperCase();

export function buildRecordKeys(records: Pick<ValidatedRecord, 'id' | 'documentId' | 'invoiceNo' | 'account'>[]): RecordKeys {
  const keyOfId = new Map<string, string>();
  const idOfKey = new Map<string, string>();
  const seen = new Map<string, number>();
  for (const record of records) {
    const base = `${clean(record.documentId)}|${clean(record.invoiceNo)}|${clean(record.account)}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    const key = n === 1 ? base : `${base}#${n}`;
    keyOfId.set(String(record.id), key);
    idOfKey.set(key, String(record.id));
  }
  return { keyOfId, idOfKey };
}

/** Marks are shared by every load of a report covering the same dates. */
export function scopeIdFor(dateRange: string, fileId: string): string {
  const range = dateRange.trim();
  // A report with no date range cannot be matched by dates, so it is scoped to that exact file instead.
  return range ? `v2:${range}` : `v2:file:${fileId}`;
}
