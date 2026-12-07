import { afterEach, describe, expect, it, vi } from 'vitest';

const calls: string[] = [];
vi.mock('next/server', () => ({
  connection: async () => {
    calls.push('connection');
  },
}));

const { fetchGallery } = await import('./gallery');
const { fetchPublicPlans } = await import('./plans');

// The public gallery and the plans are read when a page is asked for, never when the image is
// built: a build where the API cannot be reached (CI) once served "no template" in production.
describe('public data of the site', () => {
  afterEach(() => {
    calls.length = 0;
    vi.unstubAllGlobals();
  });

  it('asks for request-time rendering before reading the API', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        calls.push('fetch');
        throw new Error('fetch failed');
      }),
    );
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await fetchGallery()).toBeNull();
    expect(await fetchPublicPlans()).toBeNull();
    expect(calls).toEqual(['connection', 'fetch', 'connection', 'fetch']);
  });
});
