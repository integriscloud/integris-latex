import {
  API_PREFIX,
  type TemplateSummary,
  templateListSchema,
  templateSummarySchema,
} from '@integris/shared';
import { connection } from 'next/server';
import { apiBaseUrl } from './api-base';

/** Seconds between two refreshes of the public gallery (its image links last a day or more). */
const GALLERY_REVALIDATE_SECONDS = 60;

async function fetchPublic<T>(
  path: string,
  schema: { parse(value: unknown): T },
): Promise<T | null> {
  // Rendered at request time, never baked at build time: an image built where the API cannot be
  // reached (CI) would otherwise serve an empty gallery. The API's answer stays cached 60 s.
  await connection();
  try {
    const response = await fetch(`${apiBaseUrl()}/${API_PREFIX}/${path}`, {
      next: { revalidate: GALLERY_REVALIDATE_SECONDS },
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return schema.parse(await response.json());
  } catch (error) {
    console.warn('Public gallery unavailable:', error instanceof Error ? error.message : error);
    return null;
  }
}

/** Public templates of the gallery (no account), or null when the API cannot be reached. */
export function fetchGallery(): Promise<TemplateSummary[] | null> {
  return fetchPublic('gallery', templateListSchema);
}

/** One public template, or null when it does not exist (or the API cannot be reached). */
export function fetchGalleryTemplate(id: string): Promise<TemplateSummary | null> {
  return fetchPublic(`gallery/${encodeURIComponent(id)}`, templateSummarySchema);
}
