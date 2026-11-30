import type { Prisma, Template } from '@integris/db';
import {
  PDF_LINK_SECONDS,
  type PalettePreviewLinks,
  palettePreviewsSchema,
  TEMPLATE_FIELDS,
  TEMPLATE_LANGUAGES,
  TEMPLATES_BUCKET,
  type TemplateField,
  type TemplateLanguage,
  templateGroupOf,
  isTemplateStyle,
  templateLanguagesOf,
  type TemplatePreviewImages,
  templatePreviewImagesSchema,
  templatePreviewState,
  type TemplateSummary,
} from '@integris/shared';
import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiError } from '../common/api-error.js';
import { ApiConfig } from '../config/api-config.js';
import { previewLinkExpiry, previewLinkKey, signFileLink } from '../files/file-links.js';
import { PrismaService } from '../prisma/prisma.service.js';

type TemplateRow = Template & { organization: { name: string } | null };

/** Size given to a first-page image stored before the sizes were kept (A4 portrait). */
const LEGACY_SIZE = { width: 600, height: 849 };

/**
 * Preview images stored on a template (`{"fr": {"pages": [<compile-output key>…], "width",
 * "height"}}`), unknown entries left out. A bare key is an image of an older version.
 */
export function storedPreviews(
  value: Prisma.JsonValue,
): Partial<Record<TemplateLanguage, TemplatePreviewImages>> {
  const previews: Partial<Record<TemplateLanguage, TemplatePreviewImages>> = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return previews;
  for (const language of TEMPLATE_LANGUAGES) {
    const entry = (value as Record<string, unknown>)[language];
    const parsed = templatePreviewImagesSchema.safeParse(
      typeof entry === 'string' ? { pages: [entry], ...LEGACY_SIZE } : entry,
    );
    if (parsed.success) previews[language] = parsed.data;
  }
  return previews;
}

/** Every image key of stored previews (to delete them). */
export const previewKeys = (value: Prisma.JsonValue): string[] =>
  Object.values(storedPreviews(value)).flatMap((images) => [
    ...images.pages,
    ...(images.cache ? [images.cache] : []),
  ]);

/**
 * Templates a user may start from: the public templates published by Integris, and the official
 * templates of the organizations where the user is an active member. The gallery shows them with
 * their first-page previews, served by the files domain (docs/spec.md, "Lot Perfectionnement V1").
 * A template is offered only once the preview of its current sources is ready: one whose sources
 * changed (seed) waits for it, one that does not compile is never offered.
 */
@Injectable()
export class TemplatesService {
  readonly bucket = TEMPLATES_BUCKET;
  private readonly linkKey: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ApiConfig,
  ) {
    this.linkKey = previewLinkKey(config.env.AUTH_SECRET);
  }

  private where(userId: string | null): Prisma.TemplateWhereInput {
    if (!userId) return { isPublished: true, scope: 'PUBLIC' };
    return {
      isPublished: true,
      OR: [
        { scope: 'PUBLIC' as const },
        {
          scope: 'ORGANIZATION' as const,
          organization: { memberships: { some: { userId, status: 'ACTIVE' as const } } },
        },
      ],
    };
  }

  private previewLinks(template: Template): TemplateSummary['previews'] {
    // Images of older sources stay shown until the new ones are ready.
    const base = this.config.env.FILES_PUBLIC_URL.replace(/\/+$/, '');
    // Public images are public anyway: day-long links stay cached. Official templates are for
    // members only: short links, like the PDFs.
    const expires =
      template.scope === 'PUBLIC'
        ? previewLinkExpiry()
        : Math.floor(Date.now() / 1000) + PDF_LINK_SECONDS;
    const links: TemplateSummary['previews'] = {};
    for (const [language, images] of Object.entries(storedPreviews(template.previews))) {
      links[language as TemplateLanguage] = {
        pages: images.pages.map(
          (key) =>
            `${base}/preview/${signFileLink(this.linkKey, { key, expires, download: false })}/preview.jpg`,
        ),
        width: images.width,
        height: images.height,
      };
    }
    return links;
  }

  private summary(template: TemplateRow): TemplateSummary {
    return {
      id: template.id,
      name: template.name,
      description: template.description,
      category: template.category,
      group: template.scope === 'PUBLIC' ? templateGroupOf(template.category) : null,
      style: isTemplateStyle(template.style) ? template.style : null,
      scope: template.scope,
      organizationName: template.organization?.name ?? null,
      institution: template.institution,
      languages: templateLanguagesOf(template.languages),
      fields: TEMPLATE_FIELDS.filter((field: TemplateField) => template.fields.includes(field)),
      previews: this.previewLinks(template),
    };
  }

  /** The gallery of a user, or the public gallery (no account) when `userId` is null. */
  async list(userId: string | null): Promise<TemplateSummary[]> {
    const templates = await this.prisma.client.template.findMany({
      where: this.where(userId),
      include: { organization: { select: { name: true } } },
      orderBy: [{ scope: 'desc' }, { name: 'asc' }],
    });
    return templates
      .filter((template) => templatePreviewState(template) === 'ready')
      .map((template) => this.summary(template));
  }

  /** One template of the gallery (wizard page); "not found" when the user may not see it. */
  async get(userId: string | null, templateId: string): Promise<TemplateSummary> {
    const template = await this.prisma.client.template.findFirst({
      where: { id: templateId, ...this.where(userId) },
      include: { organization: { select: { name: true } } },
    });
    if (!template || templatePreviewState(template) !== 'ready') {
      throw new ApiError(HttpStatus.NOT_FOUND, 'not_found');
    }
    return { ...this.summary(template), palettePreviews: this.paletteLinks(template) };
  }

  /** Signed links of the CV's first page in each preset palette (wizard v2), when made. */
  private paletteLinks(template: Template): PalettePreviewLinks {
    const parsed = palettePreviewsSchema.safeParse(template.palettePreviews);
    if (!parsed.success || parsed.data.hash !== template.sourceHash) return {};
    const base = this.config.env.FILES_PUBLIC_URL.replace(/\/+$/, '');
    const expires =
      template.scope === 'PUBLIC'
        ? previewLinkExpiry()
        : Math.floor(Date.now() / 1000) + PDF_LINK_SECONDS;
    const links: PalettePreviewLinks = {};
    for (const [language, images] of Object.entries(parsed.data.images)) {
      links[language as TemplateLanguage] = Object.fromEntries(
        Object.entries(images ?? {}).map(([palette, image]) => [
          palette,
          `${base}/preview/${signFileLink(this.linkKey, { key: image.key, expires, download: false })}/preview.jpg`,
        ]),
      );
    }
    return links;
  }

  /** A template the user may use; "not found" otherwise. */
  async visible(userId: string, templateId: string): Promise<Template> {
    const template = await this.prisma.client.template.findFirst({
      where: { id: templateId, ...this.where(userId) },
    });
    if (!template || templatePreviewState(template) !== 'ready') {
      throw new ApiError(HttpStatus.NOT_FOUND, 'not_found');
    }
    return template;
  }
}
