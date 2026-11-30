import { cvDataSchema } from '@integris/shared';
import { describe, expect, it } from 'vitest';
import { cvSteps, isSample, pendingItems } from './steps';

const offered = [
  'experience',
  'education',
  'skills',
  'languages',
  'interests',
  'references',
] as const;

describe('CV wizard steps', () => {
  it('asks the sections a CV offers, publications only for an academic one', () => {
    expect(cvSteps(offered)).toEqual([
      'style',
      'identity',
      'contact',
      'summary',
      'experience',
      'education',
      'skills',
      'languages',
      'interests',
      'references',
      'review',
    ]);
    expect(cvSteps([...offered, 'publications'])).toContain('publications');
  });

  it('lists the samples left: empty fields and shown sections without items', () => {
    const data = cvDataSchema.parse({
      author: 'Awa KABORÉ',
      sections: ['experience', 'skills', 'references'],
      skills: [{ name: 'Excel', level: 4 }],
      experience: [{ title: '  ' }],
    });
    expect(pendingItems(data, offered)).toEqual([
      'jobTitle',
      'phone',
      'email',
      'city',
      'website',
      'summary',
      'experience',
    ]);
  });

  it('tells a sample CV, whose preview is drawn beforehand', () => {
    const sample = cvDataSchema.parse({ palette: { kind: 'preset', id: 'nuit' } });
    expect(isSample(sample, offered, false)).toBe(true);
    expect(isSample(sample, offered, true)).toBe(false);
    expect(isSample({ ...sample, author: 'Awa' }, offered, false)).toBe(false);
    expect(isSample({ ...sample, sections: ['experience'] }, offered, false)).toBe(false);
  });
});
