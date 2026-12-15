'use client';

import {
  CV_SECTIONS,
  type CvSection,
  currentAcademicYear,
  type ProjectDetail,
  type ProjectLimits,
  type ProjectSummary,
  profilesFor,
  TEMPLATE_CHOICE_FIELDS,
  TEMPLATE_COUNTRIES,
  TEMPLATE_DOMAINS,
  isLongTemplateField,
  TEMPLATE_SUMMARY_MAX,
  templateFieldMax,
  TEMPLATE_FIELDS,
  TEMPLATE_MARKER_FIELDS,
  TEMPLATE_PALETTES,
  type TemplateCover,
  type TemplateDomain,
  type TemplateField,
  type TemplateFieldValues,
  type TemplateLanguage,
  type TemplatePalette,
  templateProfile,
  type TemplateProfileId,
  type TemplateSummary,
} from '@integris/shared';
import {
  Alert,
  Button,
  Checkbox,
  FileDrop,
  Panel,
  SelectField,
  TextAreaField,
  TextField,
} from '@integris/ui';
import { Check } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useState } from 'react';
import { useRouter } from '../../i18n/navigation';
import { apiPost, apiUpload } from '../../lib/api-client';
import { useApiErrorMessage } from '../app/use-api-error';
import { CV_PHOTO_TYPES, cropPhoto } from './crop-photo';
import styles from './templates.module.css';

type TextFieldName = Exclude<
  TemplateField,
  (typeof TEMPLATE_CHOICE_FIELDS)[number] | (typeof TEMPLATE_MARKER_FIELDS)[number] | 'country'
>;

/** Fields taking the whole width of the form. */
const WIDE: ReadonlySet<TemplateField> = new Set([
  'title',
  'jobTitle',
  'subtitle',
  'ministry',
  'institution',
  'school',
  'laboratory',
  'doctoralSchool',
  'company',
  'motto',
]);
/** Browser autofill of the fields a person fills with their own details (CV). */
const AUTOCOMPLETE: Partial<Record<TemplateField, string>> = {
  author: 'name',
  email: 'email',
  phone: 'tel',
  city: 'address-level2',
  website: 'url',
  jobTitle: 'organization-title',
};
/**
 * Order of the questions of a cover letter (family 4): your details, the organisation, the
 * position, then the text of the letter (opening, motivations, closing formula) and its date.
 */
const LETTER_ORDER: readonly TemplateField[] = [
  'author',
  'email',
  'phone',
  'city',
  'company',
  'recipient',
  'jobTitle',
  'summary',
  'motivation',
  'closing',
  'date',
];
/** Questions of a cover letter worded for it (the same fields serve the CV and the reports). */
const LETTER_LABELS = new Set<TemplateField>([
  'author',
  'company',
  'jobTitle',
  'summary',
  'recipient',
  'motivation',
  'closing',
  'date',
]);
type LetterLabel =
  'author' | 'company' | 'jobTitle' | 'summary' | 'recipient' | 'motivation' | 'closing' | 'date';
/** Fields with an example or an explanation under them. */
const HINTED = new Set(['title', 'motto', 'internshipPeriod', 'president', 'date'] as const);
type HintedField = typeof HINTED extends Set<infer T> ? T : never;

export interface TemplateWizardProps {
  template: TemplateSummary;
  limits: ProjectLimits;
  /** Profile chosen by a direct link (`?profil=`), one of the template type's profiles. */
  initialProfile?: TemplateProfileId;
}

/** Swatch classes of each palette (main colour, accent), as the templates draw them. */
const SWATCHES: Record<TemplatePalette, string> = {
  vertor: styles.paletteVertor!,
  nuit: styles.paletteNuit!,
  bordeaux: styles.paletteBordeaux!,
  noiretblanc: styles.paletteNoiretblanc!,
};

/** Domain choice: '' keeps the samples of the gallery's preview. */
const DOMAIN_OPTIONS = ['', ...TEMPLATE_DOMAINS] as const;

/**
 * Start wizard (docs/spec.md, "Lot Perfectionnement V1"): the template's own fields (declared by
 * `% @field` markers), all optional, the colour palette when the template offers one, and the
 * language when the template has two variants. Only the fields the template declares are asked.
 * An official header (`country` field) offers the countries of TEMPLATE_COUNTRIES: choosing one
 * fills the national motto, which stays editable. The project name follows the title until it is
 * edited.
 * An assembled template (point 7) also offers the institution profiles of its document type, the
 * cover (the template's design, or the one the profile describes, preselected for the profiles
 * that ask for it) and the domain of the sample texts; the chosen profile's fields are added.
 * A CV (family 2) offers its photo, included by default (the user's own, cropped to the CV
 * format and uploaded once the project exists, or a sample silhouette), and its sections.
 */
export function TemplateWizard({ template, limits, initialProfile }: TemplateWizardProps) {
  const t = useTranslations('Templates');
  const locale = useLocale();
  const router = useRouter();
  const message = useApiErrorMessage(locale);
  const [language, setLanguage] = useState<TemplateLanguage>(
    template.languages.includes(locale as TemplateLanguage)
      ? (locale as TemplateLanguage)
      : template.languages[0]!,
  );
  const [values, setValues] = useState<TemplateFieldValues>({});
  const [palette, setPalette] = useState<TemplatePalette>('vertor');
  const profiles = template.fields.includes('profile') ? profilesFor(template.category) : [];
  const [profileId, setProfileId] = useState<TemplateProfileId>(
    initialProfile ?? profiles[0]?.id ?? templateProfile(undefined).id,
  );
  const profile = templateProfile(profileId);
  // A cover page alone (decision of the 24th of November 2026): one choice between the template's
  // cover and the conforming covers of the profiles, instead of a profile and its cover.
  const coverOnly = template.category === 'page-de-garde';
  const [cover, setCover] = useState<TemplateCover>(
    profile.preselectConforming && (!coverOnly || initialProfile) ? 'conforme' : 'design',
  );
  const chooseProfile = (id: TemplateProfileId) => {
    setProfileId(id);
    setCover(templateProfile(id).preselectConforming ? 'conforme' : 'design');
  };
  const [domain, setDomain] = useState<TemplateDomain | ''>('');
  const hasDomain = template.fields.includes('domain');
  const offersCover = profiles.length > 0 && profile.conformingCover;
  const asked = new Set<TemplateField>([
    ...template.fields,
    ...(profiles.length ? profile.fields : []),
  ]);
  const textFields = TEMPLATE_FIELDS.filter(
    (field): field is TextFieldName =>
      asked.has(field) &&
      field !== 'country' &&
      !(TEMPLATE_CHOICE_FIELDS as readonly string[]).includes(field) &&
      !(TEMPLATE_MARKER_FIELDS as readonly string[]).includes(field),
  );
  const hasPalette = template.fields.includes('palette');
  const hasCountry = asked.has('country');
  const [country, setCountry] = useState<string>(TEMPLATE_COUNTRIES[0].code);
  const chooseCountry = (code: string) => {
    setCountry(code);
    const chosen = TEMPLATE_COUNTRIES.find((item) => item.code === code);
    if (chosen && asked.has('motto')) {
      setValues((current) => ({ ...current, motto: chosen.motto }));
    }
  };
  const isCv = template.fields.includes('photo');
  const isLetter = template.category === 'lettre';
  if (isLetter) {
    textFields.sort((a, b) => LETTER_ORDER.indexOf(a) - LETTER_ORDER.indexOf(b));
  }
  const [withPhoto, setWithPhoto] = useState(true);
  // The cropped photo and its object URL, shown as a preview.
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const offeredSections = CV_SECTIONS.filter(
    (section) => section !== 'publications' || template.fields.includes('publications'),
  );
  const [sections, setSections] = useState<CvSection[]>(offeredSections);
  // A project created whose photo could not be added: the user opens it from the notice.
  const [created, setCreated] = useState<string | null>(null);
  useEffect(() => (photo ? () => URL.revokeObjectURL(photo.url) : undefined), [photo]);
  const choosePhoto = async (file: File | undefined) => {
    setPhotoError(null);
    if (!file) return;
    if (!(CV_PHOTO_TYPES as readonly string[]).includes(file.type)) {
      setPhotoError(t('cv.photoInvalid'));
      return;
    }
    if (file.size > limits.maxFileBytes) {
      setPhotoError(t('cv.photoTooLarge'));
      return;
    }
    try {
      const blob = await cropPhoto(file);
      setPhoto({ blob, url: URL.createObjectURL(blob) });
    } catch {
      setPhotoError(t('cv.photoUnreadable'));
    }
  };
  const toggleSection = (section: CvSection, on: boolean) =>
    setSections((current) =>
      on
        ? offeredSections.filter((item) => item === section || current.includes(item))
        : current.filter((item) => item !== section),
    );
  const [name, setName] = useState(template.name);
  const [nameEdited, setNameEdited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setField = (field: TextFieldName, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    if (field === 'title' && !nameEdited)
      setName(value.trim() ? value.slice(0, 120) : template.name);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    const fields = {
      // Only the fields shown: a value typed for another profile is not sent.
      ...Object.fromEntries(
        Object.entries(values).filter(
          ([field, value]) =>
            typeof value === 'string' && value.trim() && asked.has(field as TemplateField),
        ),
      ),
      ...(hasPalette ? { palette } : {}),
      // The country as printed at the top of official documents, in the chosen language.
      ...(hasCountry
        ? { country: TEMPLATE_COUNTRIES.find((item) => item.code === country)?.[language] }
        : {}),
      ...(profiles.length ? { profile: profileId, cover: offersCover ? cover : 'design' } : {}),
      ...(hasDomain && domain ? { domain } : {}),
      ...(isCv ? { photo: withPhoto, sections } : {}),
    } as TemplateFieldValues;
    const result = await apiPost<ProjectSummary>('projects', {
      name: name.trim(),
      templateId: template.id,
      language,
      fields,
    });
    if (!result.ok) {
      setBusy(false);
      setError(message(result.error, limits));
      return;
    }
    const id = result.data.id;
    if (isCv && withPhoto && photo) {
      const upload = await apiUpload<ProjectDetail>(
        'PUT',
        `projects/${id}/files/upload?path=photo.jpg&replace=true`,
        photo.blob,
        'application/octet-stream',
      );
      if (!upload.ok) {
        setBusy(false);
        setCreated(id);
        setError(t('cv.photoFailed', { message: message(upload.error, limits) }));
        return;
      }
    }
    router.push(`/app/projects/${id}/edit`);
  };

  /** The question of a field: worded for a cover letter or a CV when they need it. */
  const labelOf = (field: TextFieldName) =>
    isLetter && LETTER_LABELS.has(field)
      ? t(`letter.fields.${field as LetterLabel}`)
      : isCv && field === 'author'
        ? t('cv.author')
        : t(`fields.${field}`);

  const helpOf = (field: TextFieldName) => {
    if (field === 'year') {
      return t('hints.year', { year: currentAcademicYear().replace('--', '-') });
    }
    return HINTED.has(field as HintedField) ? t(`hints.${field as HintedField}`) : undefined;
  };

  return (
    <Panel>
      <form className={styles.form} onSubmit={submit}>
        <p className={styles.lead}>
          {isCv ? t('cv.intro') : isLetter ? t('letter.intro') : t('wizard.intro')}
        </p>
        {template.languages.length > 1 && (
          <SelectField
            label={t('wizard.language')}
            value={language}
            options={template.languages.map((value) => ({
              value,
              label: t(`languages.${value}`),
            }))}
            onChange={(event) => setLanguage(event.target.value as TemplateLanguage)}
          />
        )}
        {profiles.length > 0 && coverOnly && (
          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>{t('wizard.cover')}</legend>
            <div className={styles.covers} role="radiogroup" aria-label={t('wizard.cover')}>
              {[
                { key: 'design', id: profiles[0]!.id, kind: 'design' as const },
                ...profiles
                  .filter((item) => item.conformingCover)
                  .map((item) => ({ key: item.id, id: item.id, kind: 'conforme' as const })),
              ].map((item) => (
                <label key={item.key} className={styles.cover}>
                  <input
                    type="radio"
                    name="cover"
                    className={styles.paletteInput}
                    value={item.key}
                    checked={
                      cover === item.kind && (item.kind === 'design' || profileId === item.id)
                    }
                    onChange={() => {
                      setProfileId(item.id);
                      setCover(item.kind);
                    }}
                  />
                  <span>
                    {item.kind === 'design'
                      ? t('wizard.coverDesign', { name: template.name })
                      : t('wizard.coverConformeOf', { profile: templateProfile(item.id).name })}
                  </span>
                  {item.kind === 'conforme' && (
                    <span className={styles.coverMention}>
                      <Check size={16} strokeWidth={1.75} aria-hidden="true" />
                      {t('wizard.coverConformeMention')}
                    </span>
                  )}
                </label>
              ))}
            </div>
            <p className={styles.notice}>{t('wizard.profileNotice')}</p>
          </fieldset>
        )}
        {profiles.length > 0 && !coverOnly && (
          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>{t('wizard.profile')}</legend>
            <SelectField
              label={t('wizard.profile')}
              help={t(`profiles.${profileId}`)}
              value={profileId}
              options={profiles.map((item) => ({ value: item.id, label: item.name }))}
              onChange={(event) => chooseProfile(event.target.value as TemplateProfileId)}
            />
            <p className={styles.notice}>{t('wizard.profileNotice')}</p>
            <p className={styles.muted}>{t('wizard.profileHelp')}</p>
            {offersCover && (
              <div className={styles.covers} role="radiogroup" aria-label={t('wizard.cover')}>
                {(['conforme', 'design'] as const).map((item) => (
                  <label key={item} className={styles.cover}>
                    <input
                      type="radio"
                      name="cover"
                      className={styles.paletteInput}
                      value={item}
                      checked={cover === item}
                      onChange={() => setCover(item)}
                    />
                    <span>
                      {item === 'conforme'
                        ? t('wizard.coverConforme')
                        : t('wizard.coverDesign', { name: template.name })}
                    </span>
                    {item === 'conforme' && (
                      <span className={styles.coverMention}>
                        <Check size={16} strokeWidth={1.75} aria-hidden="true" />
                        {t('wizard.coverConformeMention')}
                      </span>
                    )}
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        )}
        {hasDomain && (
          <SelectField
            label={t('wizard.domain')}
            help={t('wizard.domainHelp')}
            value={domain}
            options={DOMAIN_OPTIONS.map((value) => ({
              value,
              label: t(`domains.${value}`),
            }))}
            onChange={(event) => setDomain(event.target.value as TemplateDomain | '')}
          />
        )}
        {hasPalette && (
          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>{t('wizard.palette')}</legend>
            <div className={styles.palettes}>
              {TEMPLATE_PALETTES.map((item) => (
                <label key={item} className={styles.palette}>
                  <input
                    type="radio"
                    name="palette"
                    className={styles.paletteInput}
                    value={item}
                    checked={palette === item}
                    onChange={() => setPalette(item)}
                  />
                  <span className={`${styles.swatch} ${SWATCHES[item]}`} aria-hidden="true">
                    {palette === item && <Check size={18} strokeWidth={1.75} />}
                  </span>
                  <span className={styles.paletteName}>{t(`palettes.${item}`)}</span>
                </label>
              ))}
            </div>
            <p className={styles.muted}>{t('wizard.paletteHelp')}</p>
          </fieldset>
        )}
        {textFields.length || hasCountry ? (
          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>
              {isCv ? t('cv.fields') : isLetter ? t('letter.legend') : t('wizard.fields')}
            </legend>
            <div className={styles.fieldGrid}>
              {hasCountry && (
                <div className={styles.wide}>
                  <SelectField
                    label={t('fields.country')}
                    help={t('hints.country')}
                    value={country}
                    options={TEMPLATE_COUNTRIES.map((item) => ({
                      value: item.code,
                      label: t(`countries.${item.code}`),
                    }))}
                    onChange={(event) => chooseCountry(event.target.value)}
                  />
                </div>
              )}
              {textFields.map((field) =>
                field === 'summary' && !isLetter ? (
                  <div key={field} className={styles.wide}>
                    <TextAreaField
                      label={t('fields.summary')}
                      optionalLabel={t('wizard.optional')}
                      help={t('cv.summaryHelp', {
                        count: Array.from(values.summary ?? '').length,
                        max: TEMPLATE_SUMMARY_MAX,
                      })}
                      placeholder={
                        values.jobTitle?.trim()
                          ? t('cv.summaryExample', { title: values.jobTitle.trim() })
                          : t('cv.summaryExampleGeneric')
                      }
                      lang={language}
                      maxLength={TEMPLATE_SUMMARY_MAX}
                      value={values.summary ?? ''}
                      onChange={(event) => setField(field, event.target.value)}
                    />
                  </div>
                ) : isLongTemplateField(field) ? (
                  // The paragraphs of a cover letter: opening, motivations, closing formula.
                  <div key={field} className={styles.wide}>
                    <TextAreaField
                      label={labelOf(field)}
                      optionalLabel={t('wizard.optional')}
                      help={t('letter.count', {
                        help: t(
                          `letter.hints.${field as Exclude<LetterLabel, 'author' | 'company' | 'jobTitle' | 'recipient' | 'date'>}`,
                        ),
                        count: Array.from(values[field] ?? '').length,
                        max: templateFieldMax(field),
                      })}
                      lang={language}
                      rows={field === 'closing' ? 2 : 4}
                      maxLength={templateFieldMax(field)}
                      value={values[field] ?? ''}
                      onChange={(event) => setField(field, event.target.value)}
                    />
                  </div>
                ) : (
                  <div key={field} className={WIDE.has(field) ? styles.wide : undefined}>
                    <TextField
                      label={labelOf(field)}
                      optionalLabel={t('wizard.optional')}
                      help={isLetter && field === 'date' ? t('letter.hints.date') : helpOf(field)}
                      type={field === 'email' ? 'email' : field === 'phone' ? 'tel' : 'text'}
                      autoComplete={AUTOCOMPLETE[field] ?? 'off'}
                      lang={language}
                      maxLength={templateFieldMax(field)}
                      value={values[field] ?? ''}
                      onChange={(event) => setField(field, event.target.value)}
                    />
                  </div>
                ),
              )}
            </div>
          </fieldset>
        ) : (
          <p className={styles.muted}>{t('wizard.noFields')}</p>
        )}
        {isCv && (
          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>{t('cv.photoLegend')}</legend>
            <Checkbox checked={withPhoto} onChange={(event) => setWithPhoto(event.target.checked)}>
              {t('cv.photo')}
            </Checkbox>
            {template.fields.includes('ats') && <p className={styles.notice}>{t('cv.photoAts')}</p>}
            {withPhoto && (
              <div className={styles.photo}>
                {photo ? (
                  // A local blob, not an optimisable remote image.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className={styles.photoPreview} src={photo.url} alt={t('cv.photoPreview')} />
                ) : (
                  <p className={styles.muted}>{t('cv.photoSample')}</p>
                )}
                <div className={styles.photoActions}>
                  <FileDrop
                    label={photo ? t('cv.photoReplace') : t('cv.photoUpload')}
                    hint={t('cv.photoHint')}
                    accept={CV_PHOTO_TYPES.join(',')}
                    onFiles={(files) => void choosePhoto(files[0])}
                  />
                  {photo && (
                    <Button type="button" variant="secondary" onClick={() => setPhoto(null)}>
                      {t('cv.photoRemove')}
                    </Button>
                  )}
                </div>
                {photoError && (
                  <Alert tone="error">
                    <p>{photoError}</p>
                  </Alert>
                )}
              </div>
            )}
          </fieldset>
        )}
        {isCv && (
          <fieldset className={styles.fieldset}>
            <legend className={styles.legend}>{t('cv.sections')}</legend>
            <div className={styles.sections}>
              {offeredSections.map((section) => (
                <Checkbox
                  key={section}
                  checked={sections.includes(section)}
                  onChange={(event) => toggleSection(section, event.target.checked)}
                >
                  {t(`cv.sectionNames.${section}`)}
                </Checkbox>
              ))}
            </div>
            <p className={styles.muted}>{t('cv.sectionsHelp')}</p>
          </fieldset>
        )}
        <TextField
          label={t('wizard.name')}
          value={name}
          maxLength={120}
          required
          onChange={(event) => {
            setNameEdited(true);
            setName(event.target.value);
          }}
        />
        {error && (
          <Alert tone="error">
            <p>{error}</p>
          </Alert>
        )}
        <div className={styles.actions}>
          {created ? (
            <Button type="button" onClick={() => router.push(`/app/projects/${created}/edit`)}>
              {t('cv.openProject')}
            </Button>
          ) : (
            <Button type="submit" busy={busy} disabled={!name.trim()}>
              {busy ? t('wizard.creating') : t('wizard.submit')}
            </Button>
          )}
        </div>
      </form>
    </Panel>
  );
}
