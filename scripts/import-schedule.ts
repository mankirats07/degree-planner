// npm run import-schedule -- <file.xlsx> <termCode>
//
// Reads the Registrar's public class-schedule spreadsheet (e.g. 202790-class-schedule-public.xlsx for
// Fall 2027) and writes data/sections/<termCode>.json with only the courses this program needs.
// Then run `npm run validate` and `npm test`. See README: "Each July: update the schedule".
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, loadDataFiles } from './load-fs';
import { parseSchedule } from './schedule-parser';
import { readWorkbookRows } from './read-xlsx';
import { termLabel } from '../src/model/terms';
import { Catalog } from '../src/model/catalog';
import type { SectionsFile } from '../src/model/types';

async function main() {
  const [file, term] = process.argv.slice(2);
  if (!file || !term) {
    console.error('Usage: npm run import-schedule -- <file.xlsx> <termCode>\n  e.g. npm run import-schedule -- 202790-class-schedule-public.xlsx 202790');
    process.exit(1);
  }
  if (!/^\d{4}(10|50|90)$/.test(term)) {
    console.error(`"${term}" isn't a term code. Use YYYY10 (Winter), YYYY50 (Summer) or YYYY90 (Fall), e.g. 202790 for Fall 2027.`);
    process.exit(1);
  }
  if (!fs.existsSync(file)) { console.error(`Can't find the file "${file}". Put it in the project folder and check the name.`); process.exit(1); }

  const cat = new Catalog(loadDataFiles());
  const keep = (code: string) => !!cat.courses[code];
  const subjects = new Set(Object.keys(cat.courses).map(c => c.split(' ')[0]).filter(s => /^[A-Z]+$/.test(s)));

  console.log(`Reading ${path.basename(file)} …`);
  const sheets = await readWorkbookRows(file);
  let result = null, lastErr = '';
  for (const rows of sheets) {
    try { const r = parseSchedule(rows, keep, subjects); if (!result || r.sections.length > result.sections.length) result = r; }
    catch (e) { lastErr = (e as Error).message; }
  }
  if (!result || !result.sections.length) {
    console.error(`\nNo program courses found. ${lastErr}`);
    const first = sheets[0]?.slice(0, 5).map(r => r.map(c => String(c ?? '')).join(' | ')).join('\n  ');
    console.error(`The first rows of the sheet look like:\n  ${first}\nIf the column names changed, add them to COLUMNS in scripts/schedule-parser.ts.`);
    process.exit(1);
  }

  const out: SectionsFile = {
    term,
    label: termLabel(term),
    source: `${path.basename(file)}, imported ${new Date().toISOString().slice(0, 10)}`,
    sections: result.sections,
  };
  const dest = path.join(DATA_DIR, 'sections', `${term}.json`);
  const previous = cat.scheduleFor(term);
  fs.writeFileSync(dest, JSON.stringify(out, null, 2) + '\n');

  const courses = [...new Set(out.sections.map(s => s.course))];
  console.log(`\nWrote data/sections/${term}.json: ${out.sections.length} sections of ${courses.length} courses.`);
  if (previous) {
    const before = new Set(previous.file.sections.map(s => s.course));
    const added = courses.filter(c => !before.has(c)), dropped = [...before].filter(c => !courses.includes(c));
    const what = previous.forecast ? `${previous.file.label} (the forecast it replaces)` : 'the previous version';
    if (added.length) console.log(`New compared with ${what}: ${added.join(', ')}`);
    if (dropped.length) console.log(`Missing compared with ${what}: ${dropped.join(', ')}  ← check these are really not offered`);
  }
  if (result.unknown.length) console.log(`\nIn these subjects but not in courses.json (new electives? add them if so): ${result.unknown.filter(c => /^MECH [34]/.test(c)).join(', ') || 'none at 3000-4000 level'}`);
  if (result.skipped.length) console.log(`\nNotes:\n  ${result.skipped.slice(0, 20).join('\n  ')}${result.skipped.length > 20 ? `\n  …and ${result.skipped.length - 20} more` : ''}`);
  console.log('\nNext: npm run validate, then npm test.');
}

main().catch(e => { console.error(e); process.exit(1); });
