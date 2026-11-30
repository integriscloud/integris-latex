import { API_PREFIX, type LegalInfo, legalInfoSchema } from '@integris/shared';
import { connection } from 'next/server';
import { apiBaseUrl } from './api-base';

/** Identity of Integris Cloud for the legal notice (server configuration), or null. */
export async function fetchLegalInfo(): Promise<LegalInfo | null> {
  // Read at request time, never baked at build time.
  await connection();
  try {
    const response = await fetch(`${apiBaseUrl()}/${API_PREFIX}/legal/info`, {
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return legalInfoSchema.parse(await response.json());
  } catch (error) {
    console.warn('Legal info unavailable:', error instanceof Error ? error.message : error);
    return null;
  }
}
