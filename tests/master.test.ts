import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMasterPayload } from '@/lib/master';
import { isPlainNumber } from '@/lib/validate';

test('a territoryMap-only payload is read as the envelope format', () => {
  const master = parseMasterPayload({ territoryMap: { A1: 'MIDRAND' } });
  assert.equal(Object.keys(master.territory).length, 1);
  assert.ok(!('territoryMap' in master.territory));
});

test('a flat account map is still accepted', () => {
  assert.equal(Object.keys(parseMasterPayload({ A1: 'MIDRAND', A2: 'SANDTON' }).territory).length, 2);
});

test('plain numbers are accepted and partial values are not', () => {
  assert.ok(isPlainNumber('') && isPlainNumber('12') && isPlainNumber('12.5') && isPlainNumber('1,250.5'));
  assert.ok(!isPlainNumber('12kg') && !isPlainNumber('1.2.3') && !isPlainNumber('abc'));
  assert.ok(!isPlainNumber('2.5', true) && isPlainNumber('25', true) && !isPlainNumber('12 boxes', true));
});
