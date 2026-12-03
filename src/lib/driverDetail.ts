export interface DriverEvent {
  delivery_date: string;
  outcome: 'delivered' | 'failed' | 'other';
  quantity: number | null;
  invoice_no: string;
  customer_name: string;
}

export interface DriverDay {
  date: string;
  delivered: number;
  boxes: number;
  failed: number;
  other: number;
}

export interface DriverDetail {
  days: DriverDay[];
  totals: { delivered: number; boxes: number; failed: number; other: number; days: number };
  failedInvoices: { date: string; invoice: string; customer: string }[];
}

/** Groups one driver's archive events into days (newest first) with totals and the failed invoices. */
export function summariseDriverEvents(events: DriverEvent[]): DriverDetail {
  const byDay = new Map<string, DriverDay>();
  const failedInvoices: DriverDetail['failedInvoices'] = [];
  for (const event of events) {
    const day = byDay.get(event.delivery_date) ?? { date: event.delivery_date, delivered: 0, boxes: 0, failed: 0, other: 0 };
    if (event.outcome === 'delivered') { day.delivered += 1; day.boxes += Number(event.quantity ?? 0) || 0; }
    else if (event.outcome === 'failed') { day.failed += 1; failedInvoices.push({ date: event.delivery_date, invoice: event.invoice_no, customer: event.customer_name }); }
    else day.other += 1;
    byDay.set(event.delivery_date, day);
  }
  const days = [...byDay.values()].sort((a, b) => b.date.localeCompare(a.date));
  failedInvoices.sort((a, b) => b.date.localeCompare(a.date) || a.invoice.localeCompare(b.invoice));
  const totals = days.reduce((sum, d) => ({ delivered: sum.delivered + d.delivered, boxes: sum.boxes + d.boxes, failed: sum.failed + d.failed, other: sum.other + d.other, days: sum.days + 1 }), { delivered: 0, boxes: 0, failed: 0, other: 0, days: 0 });
  return { days, totals, failedInvoices };
}

/** First day of the month after `monthStart` (YYYY-MM-01). */
export function nextMonthStart(monthStart: string): string {
  const [y, m] = monthStart.split('-').map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
}
