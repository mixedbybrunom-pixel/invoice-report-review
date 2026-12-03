/**
 * Archive rows are identified by invoice, account, date, document, driver, vehicle and details.
 * Two lines that share all of those but differ in weight or quantity are real separate lines, so
 * they are both kept. The first line (lowest weight, then quantity) keeps the original key, so rows
 * already in the archive are never duplicated by a re-import.
 */
export interface ArchiveLine {
  invoice_no: string;
  account_no: string;
  delivery_date: string;
  document_id: string;
  driver_name: string;
  vehicle: string;
  details: string;
  weight: number | null;
  quantity: number | null;
}

export const baseKeyOf = (row: ArchiveLine) =>
  [row.invoice_no, row.account_no, row.delivery_date, row.document_id, row.driver_name, row.vehicle, row.details].join('|');

export function collapseArchiveLines<T extends ArchiveLine>(rows: T[]): { row: T; keySuffix: string }[] {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = baseKeyOf(row);
    const list = groups.get(key) ?? [];
    if (!list.some((other) => other.weight === row.weight && other.quantity === row.quantity)) list.push(row);
    groups.set(key, list);
  }
  const result: { row: T; keySuffix: string }[] = [];
  for (const list of groups.values()) {
    list.sort((a, b) => (a.weight ?? -1) - (b.weight ?? -1) || (a.quantity ?? -1) - (b.quantity ?? -1));
    list.forEach((row, index) => result.push({ row, keySuffix: index === 0 ? '' : `|w=${row.weight ?? ''}|q=${row.quantity ?? ''}` }));
  }
  return result;
}
