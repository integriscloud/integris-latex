import { TemplatePreview } from '@integris/ui';
import { getTranslations } from 'next-intl/server';
import { isLandscape, type TemplateImages } from './template-display';
import styles from './templates.module.css';

/**
 * The first pages of a template on its page (docs/spec.md, "Lot Perfectionnement V1"): the cover
 * and an inside page, side by side for a portrait document, one under the other for slides.
 */
export async function TemplatePages({
  name,
  images,
}: {
  name: string;
  images: TemplateImages | null;
}) {
  const t = await getTranslations('Templates');
  const landscape = isLandscape(images);
  const pages = images?.pages ?? [null];
  return (
    <div className={[styles.pages, landscape && styles.pagesLandscape].filter(Boolean).join(' ')}>
      {pages.map((src, index) => (
        <TemplatePreview
          key={src ?? index}
          size="large"
          landscape={landscape}
          src={src}
          alt={index === 0 ? t('gallery.previewAlt', { name }) : t('gallery.insideAlt', { name })}
        />
      ))}
    </div>
  );
}
