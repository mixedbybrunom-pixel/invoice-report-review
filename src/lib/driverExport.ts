import * as XLSX from 'xlsx';

export interface DriverExportRow {
  name: string;
  deliveries: number;
  invoices: number;
  delivered: number;
  boxes: number;
  failed: number;
  unconfirmed: number;
  rate: number | null;
}

/** Downloads the driver table, as shown on screen, as an Excel file. */
export function exportDriverTable(rows: DriverExportRow[], periodLabel: string, fileName: string) {
  const data = rows.map((r) => ({
    Driver: r.name,
    Records: r.deliveries,
    Invoices: r.invoices,
    Delivered: r.delivered,
    'Boxes delivered': r.boxes,
    Failed: r.failed,
    Unconfirmed: r.unconfirmed,
    'Confirmed rate': r.rate == null ? '' : `${Math.round(r.rate * 100)}%`,
  }));
  const sheet = XLSX.utils.json_to_sheet(data);
  sheet['!cols'] = [{ wch: 24 }, { wch: 10 }, { wch: 10 }, { wch: 11 }, { wch: 15 }, { wch: 9 }, { wch: 13 }, { wch: 15 }];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, periodLabel.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Drivers');
  XLSX.writeFile(book, fileName);
}
