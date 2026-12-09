// Loads the data files into a Catalog. Used by the app and by the tests (Vite / Vitest).
// The data is bundled at build time, so a push that changes /data redeploys the app with it.
import courses from '../../data/courses.json';
import program from '../../data/program.json';
import me from '../../data/me.json';
import { Catalog, type DataFiles } from './catalog';
import type { CoursesFile, MeFile, ProgramFile, SectionsFile } from './types';

// Every file in data/sections/ is picked up automatically; adding a term needs no code change.
const sectionModules = import.meta.glob<SectionsFile>('../../data/sections/*.json', { eager: true, import: 'default' });

export const dataFiles: DataFiles = {
  courses: courses as unknown as CoursesFile,
  program: program as unknown as ProgramFile,
  me: me as unknown as MeFile,
  sections: Object.values(sectionModules),
};

export const catalog = new Catalog(dataFiles);
