'use client';

import {
  TEMPLATE_CATEGORIES,
  TEMPLATE_GROUPS,
  TEMPLATE_LANGUAGES,
  TEMPLATE_STYLES,
  isTemplateCategory,
  isTemplateStyle,
  type TemplateGroup,
  type TemplateSummary,
} from '@integris/shared';
import {
  Badge,
  ButtonLink,
  EmptyState,
  FilterChips,
  SelectField,
  TemplateGalleryCard,
  TemplateGalleryGrid,
} from '@integris/ui';
import { BadgeCheck, LayoutTemplate, Search, SearchX } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useMemo, useState } from 'react';
import { isLandscape, previewOf, searchable } from './template-display';
import styles from './templates.module.css';

export interface TemplateGalleryProps {
  templates: TemplateSummary[];
  /** Path of a template's page without its id (locale included), e.g. "/fr/app/templates". */
  basePath: string;
  /** Empty gallery: link to the other ways of creating a project (app only). */
  newProjectHref?: string;
  initialGroup?: string;
}

/**
 * Gallery of templates (docs/spec.md, "Lot Perfectionnement V1"): a tab per family, a search on
 * name, type, style and description (accents ignored), and filters by document type, style and
 * language. Without a type filter or a search, the templates are grouped by type, one section
 * each. Each card opens the template's page (wizard, or sign-up on the public gallery).
 */
export function TemplateGallery({
  templates,
  basePath,
  newProjectHref,
  initialGroup,
}: TemplateGalleryProps) {
  const t = useTranslations('Templates');
  const locale = useLocale();
  const hasOfficial = templates.some((template) => template.scope === 'ORGANIZATION');
  const groups: ('all' | TemplateGroup | 'official')[] = [
    'all',
    ...TEMPLATE_GROUPS.filter((group) => templates.some((template) => template.group === group)),
    ...(hasOfficial ? ['official' as const] : []),
  ];
  const [group, setGroup] = useState<(typeof groups)[number]>(
    groups.find((item) => item === initialGroup) ?? 'all',
  );
  const searchId = useId();
  const [query, setQuery] = useState('');
  const [language, setLanguage] = useState('');
  const [type, setType] = useState('');
  const [style, setStyle] = useState('');

  const sectionOf = (template: TemplateSummary) =>
    template.scope === 'ORGANIZATION' ? 'official' : template.category;
  const sectionRank = (key: string) =>
    key === 'official' ? -1 : (TEMPLATE_CATEGORIES as readonly string[]).indexOf(key);

  const categoryOf = (template: TemplateSummary) =>
    template.scope === 'ORGANIZATION'
      ? t('categories.official')
      : isTemplateCategory(template.category)
        ? t(`categories.${template.category}`)
        : template.category;

  const shown = useMemo(() => {
    const words = searchable(query).split(/\s+/).filter(Boolean);
    return templates.filter((template) => {
      if (
        group === 'official'
          ? template.scope !== 'ORGANIZATION'
          : group !== 'all' && template.group !== group
      ) {
        return false;
      }
      if (
        language &&
        !template.languages.includes(language as (typeof TEMPLATE_LANGUAGES)[number])
      ) {
        return false;
      }
      if (type && template.category !== type) return false;
      if (style && template.style !== style) return false;
      if (!words.length) return true;
      const text = searchable(
        [
          template.name,
          template.description ?? '',
          categoryOf(template),
          template.style ? t(`styles.${template.style}`) : '',
          template.organizationName ?? '',
          template.institution ?? '',
        ].join(' '),
      );
      return words.every((word) => text.includes(word));
    });
    // categoryOf and t only depend on the translations of the locale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templates, group, language, query, type, style]);

  // Document types present in the gallery, in the order of TEMPLATE_CATEGORIES.
  const types = TEMPLATE_CATEGORIES.filter((category) =>
    templates.some((template) => template.scope === 'PUBLIC' && template.category === category),
  );
  // Without a type or a search, one section per type (official templates in their own).
  const grouped = !type && !query.trim();
  const sections = grouped
    ? [...new Set(shown.map((template) => sectionOf(template)))]
        // Official templates first, then the types in the order of TEMPLATE_CATEGORIES.
        .sort((a, b) => sectionRank(a) - sectionRank(b))
        .map((key) => ({
          key,
          items: shown.filter((template) => sectionOf(template) === key),
        }))
    : [{ key: '', items: shown }];

  const card = (template: TemplateSummary) => (
    <TemplateGalleryCard
      key={template.id}
      href={`${basePath}/${encodeURIComponent(template.id)}`}
      title={template.name}
      category={categoryOf(template)}
      description={template.description}
      previewSrc={previewOf(template, locale)?.pages[0]}
      previewLandscape={isLandscape(previewOf(template, locale))}
      previewAlt={t('gallery.previewAlt', { name: template.name })}
      badges={
        <>
          {template.scope === 'ORGANIZATION' && (
            <Badge tone="accent" icon={BadgeCheck}>
              {t('gallery.official', { organization: template.organizationName ?? '' })}
            </Badge>
          )}
          {isTemplateStyle(template.style) && (
            <Badge tone="neutral">{t(`styles.${template.style}`)}</Badge>
          )}
          {template.languages.map((item) => (
            <Badge key={item} tone="neutral">
              <span lang={item}>{item.toUpperCase()}</span>
              <span className={styles.visuallyHidden}> {t(`languages.${item}`)}</span>
            </Badge>
          ))}
        </>
      }
    />
  );

  if (!templates.length) {
    return (
      <EmptyState
        icon={LayoutTemplate}
        title={t('gallery.empty')}
        text={t('gallery.emptyHelp')}
        action={
          newProjectHref ? (
            <ButtonLink href={newProjectHref}>{t('gallery.emptyAction')}</ButtonLink>
          ) : undefined
        }
      />
    );
  }

  return (
    <div className={styles.gallery}>
      <FilterChips
        label={t('gallery.tabsLabel')}
        value={group}
        onChange={setGroup}
        items={groups.map((id) => ({ id, label: t(`groups.${id}`) }))}
      />
      <div className={styles.galleryBody}>
        <div className={styles.filters}>
          <div className={styles.searchField}>
            <label className={styles.searchLabel} htmlFor={searchId}>
              {t('gallery.search')}
            </label>
            <div className={styles.search}>
              <Search size={20} strokeWidth={1.75} aria-hidden="true" />
              <input
                id={searchId}
                type="search"
                className={styles.searchInput}
                placeholder={t('gallery.searchHint')}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
          </div>
          <div className={styles.languageFilter}>
            <SelectField
              label={t('gallery.language')}
              value={language}
              options={[
                { value: '', label: t('gallery.anyLanguage') },
                ...TEMPLATE_LANGUAGES.map((value) => ({ value, label: t(`languages.${value}`) })),
              ]}
              onChange={(event) => setLanguage(event.target.value)}
            />
          </div>
          {types.length > 1 && (
            <div className={styles.languageFilter}>
              <SelectField
                label={t('gallery.type')}
                value={type}
                options={[
                  { value: '', label: t('gallery.anyType') },
                  ...types.map((value) => ({ value, label: t(`categories.${value}`) })),
                ]}
                onChange={(event) => setType(event.target.value)}
              />
            </div>
          )}
          <div className={styles.languageFilter}>
            <SelectField
              label={t('gallery.style')}
              value={style}
              options={[
                { value: '', label: t('gallery.anyStyle') },
                ...TEMPLATE_STYLES.map((value) => ({ value, label: t(`styles.${value}`) })),
              ]}
              onChange={(event) => setStyle(event.target.value)}
            />
          </div>
          <p className={styles.count} role="status">
            {t('gallery.count', { count: shown.length })}
          </p>
        </div>
        {shown.length ? (
          sections.map((section) =>
            section.key ? (
              <section key={section.key} className={styles.typeSection}>
                <h2 className={styles.typeTitle}>
                  {section.key === 'official'
                    ? t('categories.official')
                    : isTemplateCategory(section.key)
                      ? t(`categories.${section.key}`)
                      : section.key}
                  <span className={styles.typeCount}>
                    {t('gallery.count', { count: section.items.length })}
                  </span>
                </h2>
                <TemplateGalleryGrid label={t('gallery.gridLabel')}>
                  {section.items.map(card)}
                </TemplateGalleryGrid>
              </section>
            ) : (
              <TemplateGalleryGrid key="all" label={t('gallery.gridLabel')}>
                {section.items.map(card)}
              </TemplateGalleryGrid>
            ),
          )
        ) : (
          <EmptyState
            icon={SearchX}
            title={t('gallery.noResult')}
            text={t('gallery.noResultHelp')}
            action={
              <button
                type="button"
                className={styles.reset}
                onClick={() => {
                  setQuery('');
                  setLanguage('');
                  setType('');
                  setStyle('');
                  setGroup('all');
                }}
              >
                {t('gallery.reset')}
              </button>
            }
          />
        )}
      </div>
    </div>
  );
}
