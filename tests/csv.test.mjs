// The CSV export carries text typed by the room, and a spreadsheet reads a cell that starts
// with =, +, - or @ as a formula. These pin the guard and what it must leave alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { csvCell } from '../public/js/shared/csv.js?v=7';

test('text that a spreadsheet would read as a formula gets an apostrophe and quotes', () => {
  assert.equal(csvCell('=1+1'), '"\'=1+1"');
  assert.equal(csvCell('+1'), '"\'+1"');
  assert.equal(csvCell('-1'), '"\'-1"');
  assert.equal(csvCell('@SUM(A1)'), '"\'@SUM(A1)"');
  assert.equal(csvCell('\t=1+1'), '"\'\t=1+1"');
  assert.equal(csvCell('=HYPERLINK("http://x","y")'), '"\'=HYPERLINK(""http://x"",""y"")"',
    'the apostrophe goes in before the quotes are doubled');
});

test('numbers and ordinary text are written as they are', () => {
  assert.equal(csvCell(-3), '-3', 'a negative count or mean is a number, not a formula');
  assert.equal(csvCell(12), '12');
  assert.equal(csvCell('reuse'), 'reuse');
  assert.equal(csvCell('a = b'), 'a = b', 'only the first character matters');
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(undefined), '');
});

test('separators, quotes and line breaks are quoted', () => {
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('a\nb'), '"a\nb"');
  assert.equal(csvCell('a\rb'), '"a\rb"');
});

test('the export uses this cell and has no other', () => {
  const present = readFileSync('public/js/views/present.js', 'utf8');
  assert.match(present, /const cell = csvCell;/);
  assert.doesNotMatch(present, /text\.replace\(\/"\/g/, 'a second, unguarded cell writer');
});
