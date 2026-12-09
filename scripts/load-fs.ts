// Loads the data files from disk (for command-line scripts, which run outside Vite).
import fs from 'node:fs';
import path from 'node:path';
import type { DataFiles } from '../src/model/catalog';

export const DATA_DIR = path.resolve(import.meta.dirname, '..', 'data');

const read = (p: string) => JSON.parse(fs.readFileSync(p, 'utf8'));

export function loadDataFiles(dir = DATA_DIR): DataFiles {
  const secDir = path.join(dir, 'sections');
  return {
    courses: read(path.join(dir, 'courses.json')),
    program: read(path.join(dir, 'program.json')),
    me: read(path.join(dir, 'me.json')),
    sections: fs.readdirSync(secDir).filter(f => f.endsWith('.json')).map(f => read(path.join(secDir, f))),
  };
}
