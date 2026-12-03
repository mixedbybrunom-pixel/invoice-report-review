import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRecordKeys, scopeIdFor } from '@/lib/recordKeys';

const rec = (id: number, documentId: string, invoiceNo: string, account: string) => ({ id, documentId, invoiceNo, account });

test('keys do not depend on row position', () => {
  const a = buildRecordKeys([rec(0, 'D1', '5001', 'A1'), rec(1, 'D1', '5002', 'A1')]);
  const b = buildRecordKeys([rec(0, 'D1', '5002', 'A1'), rec(1, 'D1', '5001', 'A1')]);
  assert.equal(a.keyOfId.get('0'), b.keyOfId.get('1'));
  assert.equal(a.keyOfId.get('1'), b.keyOfId.get('0'));
});

test('identical lines get separate numbered keys and map back', () => {
  const k = buildRecordKeys([rec(0, 'D1', '5001', 'A1'), rec(1, 'd1', '5001 ', 'a1')]);
  assert.notEqual(k.keyOfId.get('0'), k.keyOfId.get('1'));
  assert.equal(k.idOfKey.get(k.keyOfId.get('1')!), '1');
});

test('the scope is the report date range', () => {
  assert.equal(scopeIdFor(' 30-11-2026 to 01-12-2026 ', 'abc'), 'v2:30-11-2026 to 01-12-2026');
});

test('a report without dates is scoped to its own file', () => {
  assert.equal(scopeIdFor('', 'abc'), 'v2:file:abc');
  assert.notEqual(scopeIdFor('', 'abc'), scopeIdFor('', 'def'));
});
