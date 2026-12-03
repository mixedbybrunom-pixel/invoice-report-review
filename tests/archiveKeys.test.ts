import test from 'node:test';
import assert from 'node:assert/strict';
import { collapseArchiveLines } from '@/lib/archiveKeys';

const line = (weight: number | null, quantity: number | null, extra: Partial<Record<string, string>> = {}) => ({
  invoice_no: '5001', account_no: 'A1', delivery_date: '2026-12-01', document_id: 'D1', driver_name: 'X', vehicle: 'V', details: '',
  weight, quantity, ...extra,
});

test('identical lines are kept once', () => {
  assert.equal(collapseArchiveLines([line(5, 2), line(5, 2)]).length, 1);
});

test('lines that differ in weight or quantity are both kept; the first keeps the original key', () => {
  const out = collapseArchiveLines([line(9, 3), line(5, 2)]);
  assert.equal(out.length, 2);
  assert.equal(out[0].keySuffix, '');
  assert.equal(out[0].row.weight, 5);
  assert.notEqual(out[1].keySuffix, '');
});

test('different invoices never interfere', () => {
  const out = collapseArchiveLines([line(5, 2), line(5, 2, { invoice_no: '5002' })]);
  assert.equal(out.length, 2);
  assert.ok(out.every((o) => o.keySuffix === ''));
});
