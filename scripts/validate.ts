// npm run validate — checks every data file. Exits with an error (failing CI) if anything is broken.
import { loadDataFiles } from './load-fs';
import { validateData } from '../src/model/validate-data';

let files;
try {
  files = loadDataFiles();
} catch (e) {
  console.error('Could not read the data files:', (e as Error).message);
  process.exit(1);
}
const { errors, warnings } = validateData(files);
for (const w of warnings) console.warn('warning:', w);
for (const e of errors) console.error('ERROR:', e);
console.log(`\n${files.sections.length} schedule file(s), ${Object.keys(files.courses.courses).length} courses checked.`);
if (errors.length) {
  console.error(`${errors.length} error(s). Fix them before pushing.`);
  process.exit(1);
}
console.log(warnings.length ? `OK, with ${warnings.length} warning(s).` : 'All data OK.');
