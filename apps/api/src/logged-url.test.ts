import { describe, expect, it } from 'vitest';
import { loggedUrl } from './app.module.js';

describe('loggedUrl', () => {
  it('never writes a query string nor the token of a public link (step 15)', () => {
    expect(loggedUrl('/api/public/AbCdEf123/files/42?download=1')).toBe('/api/public/…/files/42');
    expect(loggedUrl('/api/projects?x=1')).toBe('/api/projects');
    expect(loggedUrl(undefined)).toBeUndefined();
  });
});
