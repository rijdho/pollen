// One cell of the CSV export.
//
// A spreadsheet reads a cell that starts with =, +, - or @ as a formula, and
// some cells of the export carry text typed by the room. A string that starts
// with one of those characters, or with a tab or a carriage return, gets an
// apostrophe in front and is wrapped in double quotes. Only strings are
// guarded: a number is written as it is, a negative one included.

const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value) {
  if (value === null || value === undefined) return '';
  let text = String(value);
  const guarded = typeof value === 'string' && FORMULA_START.test(text);
  if (guarded) text = "'" + text;
  return guarded || /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}
