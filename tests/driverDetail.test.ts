import test from 'node:test';
import assert from 'node:assert/strict';
import { nextMonthStart, summariseDriverEvents } from '@/lib/driverDetail';

const ev = (delivery_date: string, outcome: 'delivered' | 'failed' | 'other', quantity: number | null, invoice_no = 'I', customer_name = 'C') => ({ delivery_date, outcome, quantity, invoice_no, customer_name });

test('days, boxes and failed invoices are summed per driver', () => {
  const out = summariseDriverEvents([ev('2026-12-01', 'delivered', 23), ev('2026-12-01', 'delivered', 2), ev('2026-12-02', 'failed', 5, 'X1', 'Acme'), ev('2026-12-02', 'other', null)]);
  assert.equal(out.days[0].date, '2026-12-02');
  assert.equal(out.totals.delivered, 2);
  assert.equal(out.totals.boxes, 25);
  assert.equal(out.totals.failed, 1);
  assert.equal(out.totals.other, 1);
  assert.equal(out.totals.days, 2);
  assert.deepEqual(out.failedInvoices, [{ date: '2026-12-02', invoice: 'X1', customer: 'Acme' }]);
});

test('boxes only count on delivered invoices', () => {
  assert.equal(summariseDriverEvents([ev('2026-12-01', 'failed', 40)]).totals.boxes, 0);
});

test('next month rolls over the year', () => {
  assert.equal(nextMonthStart('2026-12-01'), '2027-01-01');
  assert.equal(nextMonthStart('2026-11-01'), '2026-12-01');
});
