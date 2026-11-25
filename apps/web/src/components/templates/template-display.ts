import { TEMPLATE_GROUPS, type TemplateLanguage, type TemplateSummary } from '@integris/shared';

// Helpers shared by the server pages and the client components of the gallery (no 'use client').

export type TemplateImages = NonNullable<TemplateSummary['previews'][TemplateLanguage]>;

/** Images of the first pages in the interface language when that variant exists. */
export function previewOf(template: TemplateSummary, locale: string): TemplateImages | null {
  return (
    template.previews[locale as TemplateLanguage] ??
    template.previews[template.languages[0]!] ??
    Object.values(template.previews)[0] ??
    null
  );
}

/** Slides and posters drawn wider than high get landscape cards. */
export const isLandscape = (images: TemplateImages | null): boolean =>
  !!images && images.width > images.height;

/** Text compared by the search: lower case, without accents. */
export function searchable(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Templates shown on the home page: the first of each category, then the others, up to `count`. */
export function featuredTemplates(templates: TemplateSummary[], count: number): TemplateSummary[] {
  const first = TEMPLATE_GROUPS.flatMap((group) => {
    const template = templates.find((item) => item.group === group);
    return template ? [template] : [];
  });
  return [...first, ...templates.filter((item) => !first.includes(item))].slice(0, count);
}
