// The validator must pass on the real data and catch the mistakes it is meant to catch.
import { describe, expect, it } from 'vitest';
import { dataFiles } from '../src/model/load';
import { validateData } from '../src/model/validate-data';

const clone = () => structuredClone(dataFiles);

describe('validateData', () => {
  it('passes on the real data', () => {
    expect(validateData(dataFiles).errors).toEqual([]);
  });

  it('catches a prerequisite that does not exist', () => {
    const d = clone();
    d.courses.courses['MECH 3420'].pre = ['MECH 9999'];
    expect(validateData(d).errors.join('\n')).toMatch(/MECH 9999 is not in courses.json/);
  });

  it('catches a prerequisite cycle', () => {
    const d = clone();
    d.courses.courses['MATH 2130'].pre = ['MATH 3132'];
    expect(validateData(d).errors.join('\n')).toMatch(/Prerequisite cycle/);
  });

  it('catches a time that does not parse', () => {
    const d = clone();
    d.sections[0].sections[0].meetings = [{ days: 'MWF', start: '8:30am', end: '09:20' }];
    expect(validateData(d).errors.join('\n')).toMatch(/Bad time "8:30am"/);
  });

  it('catches a pinned section that does not exist', () => {
    const d = clone();
    d.me.terms['202710'].courses[0].sections = ['A07'];
    expect(validateData(d).errors.join('\n')).toMatch(/MATH 2130 has no section A07/);
  });
});
