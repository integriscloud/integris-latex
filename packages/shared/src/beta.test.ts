import { describe, expect, it } from 'vitest';
import { problemReportRequestSchema } from './beta.js';
import { reportPath } from './beta-constants.js';

describe('reportPath', () => {
  it('keeps the pathname only, without any token (step 15)', () => {
    expect(reportPath('/fr/invite?x=1#invite=secret')).toBe('/fr/invite');
    expect(reportPath('/fr/p/AbCdEf123/files')).toBe('/fr/p/…/files');
    expect(reportPath('/en/p/AbCdEf123')).toBe('/en/p/…');
    expect(reportPath('/fr/app/projects')).toBe('/fr/app/projects');
  });

  it('refuses a report that is not a path of the site', () => {
    const base = { message: 'x', locale: 'fr', viewport: '390x844' };
    expect(
      problemReportRequestSchema.safeParse({ ...base, path: 'https://evil.example/' }).success,
    ).toBe(false);
    expect(problemReportRequestSchema.safeParse({ ...base, path: '/fr' }).success).toBe(true);
  });
});
