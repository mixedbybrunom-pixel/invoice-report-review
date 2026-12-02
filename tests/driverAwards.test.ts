import test from 'node:test';
import assert from 'node:assert/strict';
import { isArchiveStale, isCompletedMonth, latestMonthAward, previousWeekday } from '@/lib/driverAwards';

const rows = [
  { month_start: '2026-11-01', driver_name: 'Current Star', delivered: 900, failed: 0 },
  { month_start: '2026-10-01', driver_name: 'Thabo', delivered: 600, failed: 20 },
  { month_start: '2026-10-01', driver_name: 'Samson', delivered: 450, failed: 5 },
  { month_start: '2026-09-01', driver_name: 'Older', delivered: 700, failed: 0 },
];

test('the month we are in is never awarded', () => {
  assert.equal(isCompletedMonth('2026-11-01', '2026-11-27'), false);
  assert.equal(isCompletedMonth('2026-10-01', '2026-11-27'), true);
  const award = latestMonthAward(rows, '2026-11-27');
  assert.equal(award?.month, '2026-10-01');
  assert.deepEqual(award?.leaders, ['Thabo']);
  assert.equal(award?.delivered, 600);
});

test('on the first of a new month the finished month becomes eligible', () => {
  assert.equal(latestMonthAward(rows, '2026-12-01')?.month, '2026-11-01');
});

test('ties are shared and a month with no deliveries is skipped', () => {
  const tie = [
    { month_start: '2026-10-01', driver_name: 'A', delivered: 10, failed: 0 },
    { month_start: '2026-10-01', driver_name: 'B', delivered: 10, failed: 1 },
  ];
  assert.deepEqual(latestMonthAward(tie, '2026-11-27')?.leaders, ['A', 'B']);
  assert.equal(latestMonthAward(tie, '2026-11-27')?.rate, null);
  const empty = [{ month_start: '2026-10-01', driver_name: 'A', delivered: 0, failed: 3 }, ...rows.filter((r) => r.month_start === '2026-09-01')];
  assert.equal(latestMonthAward(empty, '2026-11-27')?.month, '2026-09-01');
});

test('weekdays are used to decide if the archive is behind', () => {
  assert.equal(previousWeekday('2026-11-30'), '2026-11-27'); // Monday looks back to Friday
  assert.equal(previousWeekday('2026-11-28'), '2026-11-27'); // Saturday
  assert.equal(isArchiveStale('2026-11-26', '2026-11-27'), false);
  assert.equal(isArchiveStale('2026-11-25', '2026-11-27'), true);
  assert.equal(isArchiveStale('2026-11-27', '2026-11-30'), false);
  assert.equal(isArchiveStale(null, '2026-11-27'), true);
});

test('most boxes is awarded separately from most delivered invoices', () => {
  const data = [
    { month_start: '2026-10-01', driver_name: 'Invoices', delivered: 600, failed: 0, boxes_delivered: 900 },
    { month_start: '2026-10-01', driver_name: 'Boxes', delivered: 300, failed: 0, boxes_delivered: 2000 },
  ];
  const award = latestMonthAward(data, '2026-11-27');
  assert.deepEqual(award?.leaders, ['Invoices']);
  assert.deepEqual(award?.boxLeaders, ['Boxes']);
  assert.equal(award?.boxes, 2000);
});

test('boxes award is empty when no box counts exist', () => {
  const award = latestMonthAward([{ month_start: '2026-10-01', driver_name: 'A', delivered: 5, failed: 0 }], '2026-11-27');
  assert.deepEqual(award?.boxLeaders, []);
});
