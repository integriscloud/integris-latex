'use client';

import {
  CV_PENDING_LABELS,
  type CvData,
  cvDataSchema,
  type CvForm,
  type CvSection,
  isLetterData,
  type ProjectDetail,
  type ProjectLimits,
  type ProjectSummary,
  TEMPLATE_FIELD_MAX,
  TEMPLATE_SUMMARY_MAX,
  type TemplateDraft,
  type TemplateLanguage,
  type TemplateSummary,
} from '@integris/shared';
import {
  Alert,
  Button,
  ButtonLink,
  Checkbox,
  Dialog,
  FileDrop,
  HydrationGate,
  ProgressBar,
  SelectField,
  SuccessBurst,
  TextAreaField,
  TextField,
} from '@integris/ui';
import { Check, Code, Eye, RefreshCw } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getPathname, useRouter } from '../../../i18n/navigation';
import { apiPost, apiRequest, apiUpload, type ClientError } from '../../../lib/api-client';
import { useCelebration } from '../../../lib/use-celebration';
import { useApiErrorMessage } from '../../app/use-api-error';
import { CV_PHOTO_TYPES, cropPhoto } from '../crop-photo';
import { PalettePicker } from './PalettePicker';
import { SectionEditor } from './SectionEditors';
import {
  type CvStep,
  cvSteps,
  isSample,
  pendingItems,
  STEP_SECTIONS,
  shownSections,
} from './steps';
import { DraftSaver } from './draft-saver';
import { useWizardPreview } from './use-wizard-preview';
import styles from './cv-wizard.module.css';

/** Autosave of the draft, a few seconds after the last change. */
const SAVE_DELAY_MS = 3000;

const emptyCv = (): CvData => cvDataSchema.parse({ sections: undefined });
/** What a draft saves of the form, compared with the fresh start (DraftSaver). */
const draftContent = (language: TemplateLanguage, data: CvData) =>
  JSON.stringify({ language, data });

export type CvWizardProps =
  | {
      mode: 'template';
      template: TemplateSummary;
      limits: ProjectLimits;
      /** The user's draft of this template, resumed. */
      draft: TemplateDraft | null;
    }
  | {
      mode: 'project';
      projectId: string;
      limits: ProjectLimits;
      /** cv-donnees.tex read back. */
      form: CvForm;
    };

/** Sections a CV template offers (its `% @field` markers). */
export function templateSections(template: TemplateSummary): CvSection[] {
  const offered: CvSection[] = ['experience', 'education'];
  if (template.fields.includes('publications')) offered.push('publications');
  return [...offered, 'skills', 'languages', 'interests', 'references'];
}

/**
 * Wizard v2 of a CV (docs/spec.md, "Lot Perfectionnement V1", point 3 bis): a progressive form,
 * four fields at most per screen, with its live preview (beside the form on a computer, behind
 * "Voir mon CV" on a phone). From a template, it saves a draft on the server as the user types and
 * creates the project; from a project, it only rewrites cv-donnees.tex. "Éditer en LaTeX" is
 * always at hand.
 */
export function CvWizard(props: CvWizardProps) {
  const t = useTranslations('CvWizard');
  const locale = useLocale();
  const router = useRouter();
  const message = useApiErrorMessage(locale);
  const fromTemplate = props.mode === 'template';
  const template = fromTemplate ? props.template : null;
  const offered = useMemo<CvSection[]>(
    () => (props.mode === 'template' ? templateSections(props.template) : props.form.sections),
    [props],
  );
  const ats = props.mode === 'template' ? props.template.fields.includes('ats') : props.form.ats;
  const steps = useMemo(() => cvSteps(offered), [offered]);

  const initialLanguage = (): TemplateLanguage => {
    if (props.mode === 'project') return props.form.language;
    if (props.draft) return props.draft.language;
    return props.template.languages.includes(locale as TemplateLanguage)
      ? (locale as TemplateLanguage)
      : props.template.languages[0]!;
  };
  const [language, setLanguage] = useState<TemplateLanguage>(initialLanguage);
  const [data, setData] = useState<CvData>(() =>
    props.mode === 'project'
      ? props.form.data
      : props.draft && !isLetterData(props.draft.data)
        ? props.draft.data
        : emptyCv(),
  );
  const { celebrating, celebrate } = useCelebration();
  // Each step slides in from the side it comes from (backwards when going back).
  const [back, setBack] = useState(false);
  const [stepIndex, setStepIndex] = useState(() =>
    props.mode === 'template' && props.draft ? Math.min(props.draft.step, steps.length - 1) : 0,
  );
  const step: CvStep = steps[stepIndex]!;
  const [ownPhoto, setOwnPhoto] = useState(
    props.mode === 'template' && Boolean(props.draft?.hasPhoto),
  );
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState(false);
  const [resumed, setResumed] = useState(props.mode === 'template' && props.draft !== null);
  const [saved, setSaved] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [name, setName] = useState(template?.name ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [statusNotice, setStatusNotice] = useState(
    props.mode === 'project' ? props.form.status : 'intact',
  );
  const title = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  // Nothing is saved before the user changes something; a resumed draft is saved as it changes.
  const [saver] = useState(
    () =>
      new DraftSaver(
        props.mode === 'template' && !props.draft ? draftContent(language, data) : null,
      ),
  );
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const update = useCallback((next: CvData) => setData(next), []);
  const set = <K extends keyof CvData>(key: K, value: CvData[K]) =>
    setData((current) => ({ ...current, [key]: value }));
  const shown = shownSections(data, offered);
  const toggleSection = (section: CvSection, on: boolean) =>
    setData((current) => {
      const now = shownSections(current, offered);
      return {
        ...current,
        sections: on
          ? offered.filter((item) => item === section || now.includes(item))
          : now.filter((item) => item !== section),
      };
    });

  // ---- Preview: drawn beforehand for the sample in a preset palette, else compiled on demand.
  const preview = useWizardPreview(
    props.mode === 'template'
      ? `wizard-previews/templates/${props.template.id}`
      : `wizard-previews/projects/${props.projectId}`,
  );
  const sample = fromTemplate && isSample(data, offered, ownPhoto);
  const precomputed = (() => {
    if (!template || !sample || data.palette.kind !== 'preset') return null;
    if (data.palette.id === 'vertor') return template.previews[language]?.pages[0] ?? null;
    return template.palettePreviews?.[language]?.[data.palette.id] ?? null;
  })();
  const requestPreview = useCallback(
    (current: CvData = data) =>
      preview.request(fromTemplate ? { language, data: current } : { data: current }),
    [preview, fromTemplate, language, data],
  );
  const needsCompile = !precomputed;
  // The preview follows the step and the palette, never the typing.
  useEffect(() => {
    if (needsCompile) requestPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepIndex, data.palette, language, data.photo, needsCompile]);

  // ---- Draft (from a template): saved on each step change and a few seconds after typing.
  const saveDraft = useCallback(
    async (step = stepIndex) => {
      if (props.mode !== 'template') return;
      const templateId = props.template.id;
      const result = await saver.save(draftContent(language, data), async () => {
        setSaved('saving');
        return (await apiRequest('PUT', `template-drafts/${templateId}`, { language, step, data }))
          .ok;
      });
      if (result !== null) setSaved(result ? 'saved' : 'error');
    },
    [props, saver, language, stepIndex, data],
  );
  useEffect(() => {
    if (props.mode !== 'template') return;
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    saveTimer.current = setTimeout(() => void saveDraft(), SAVE_DELAY_MS);
    return () => clearTimeout(saveTimer.current);
  }, [data, language, saveDraft, props.mode]);

  const goTo = (index: number) => {
    const next = Math.max(0, Math.min(steps.length - 1, index));
    setBack(next < stepIndex);
    setStepIndex(next);
    setError(null);
    if (props.mode === 'template') void saveDraft(next);
  };
  useEffect(() => {
    title.current?.focus();
  }, [stepIndex]);

  const restart = async () => {
    if (props.mode !== 'template') return;
    const templateId = props.template.id;
    clearTimeout(saveTimer.current);
    const fresh = emptyCv();
    // After the save in flight; no draft is written again until the user changes something.
    await saver.restart(draftContent(language, fresh), async () => {
      await apiRequest('DELETE', `template-drafts/${templateId}`);
    });
    setSaved('idle');
    setData(fresh);
    setOwnPhoto(false);
    setPhotoUrl(null);
    setStepIndex(0);
    setResumed(false);
  };

  // ---- Photo: cropped in the browser to 3:4, then kept with the draft or put in the project.
  useEffect(() => (photoUrl ? () => URL.revokeObjectURL(photoUrl) : undefined), [photoUrl]);
  const choosePhoto = async (file: File | undefined) => {
    setPhotoError(null);
    if (!file) return;
    if (!(CV_PHOTO_TYPES as readonly string[]).includes(file.type)) {
      setPhotoError(t('style.photoInvalid'));
      return;
    }
    if (file.size > props.limits.maxFileBytes) {
      setPhotoError(t('style.photoTooLarge'));
      return;
    }
    let blob: Blob;
    try {
      blob = await cropPhoto(file);
    } catch {
      setPhotoError(t('style.photoUnreadable'));
      return;
    }
    const upload =
      props.mode === 'template'
        ? await apiUpload<TemplateDraft>(
            'PUT',
            `template-drafts/${props.template.id}/photo`,
            blob,
            'application/octet-stream',
          )
        : await apiUpload<ProjectDetail>(
            'PUT',
            `projects/${props.projectId}/files/upload?path=photo.jpg&replace=true`,
            blob,
            'application/octet-stream',
          );
    if (!upload.ok) {
      setPhotoError(message(upload.error, props.limits));
      return;
    }
    setOwnPhoto(true);
    setPhotoUrl(URL.createObjectURL(blob));
    set('photo', true);
    requestPreview({ ...data, photo: true });
  };

  // ---- Creating the project, or saving the form of a project.
  // "Edit the LaTeX" and "Create my CV" both create the project and open its editor.
  const create = async () => {
    if (props.mode !== 'template') return;
    setBusy(true);
    setError(null);
    const result = await apiPost<ProjectSummary>('projects', {
      name: (name.trim() || props.template.name).slice(0, 120),
      templateId: props.template.id,
      language,
      cv: data,
      fromDraft: true,
    });
    if (!result.ok) {
      setBusy(false);
      setError(message(result.error, props.limits));
      return;
    }
    celebrate(`/app/projects/${result.data.id}/edit`);
  };
  const save = async (confirm: boolean) => {
    if (props.mode !== 'project') return;
    setBusy(true);
    setError(null);
    const result = await apiRequest<CvForm>('PUT', `projects/${props.projectId}/form`, {
      data,
      fingerprint: props.form.fingerprint,
      confirm,
    });
    setBusy(false);
    if (!result.ok) {
      if (result.error.code === 'data_file_modified') setConfirming(true);
      else setError(message(result.error, props.limits));
      return;
    }
    setConfirming(false);
    router.push(`/app/projects/${props.projectId}/edit`);
  };
  const editorHref =
    props.mode === 'project'
      ? getPathname({ href: `/app/projects/${props.projectId}/edit`, locale })
      : null;

  const pending = pendingItems(data, offered);
  const section = STEP_SECTIONS[step];
  const stepName = t(`steps.${step}`);
  const previewError = (error: ClientError | 'failed') =>
    error === 'failed' ? t('preview.failed') : message(error, props.limits);

  const previewImage = precomputed ? { url: precomputed, width: 0, height: 0 } : preview.image;
  const previewPane = (
    <div className={styles.preview}>
      {previewImage ? (
        // A signed image of the files domain, not an optimisable asset.
        // eslint-disable-next-line @next/next/no-img-element
        // A new picture fades in over the place of the old one.
        <img
          key={previewImage.url}
          className={styles.previewImage}
          src={previewImage.url}
          alt={t('preview.alt')}
        />
      ) : (
        <p className={styles.previewEmpty}>{t('preview.empty')}</p>
      )}
      <p className={styles.previewState} aria-live="polite">
        {preview.busy && !precomputed ? t('preview.busy') : ''}
      </p>
      {preview.error && !precomputed && (
        <Alert tone="warning">
          <p>{previewError(preview.error)}</p>
        </Alert>
      )}
      <Button
        type="button"
        variant="secondary"
        busy={preview.busy && !precomputed}
        onClick={() => requestPreview()}
      >
        <RefreshCw size={18} strokeWidth={1.75} aria-hidden="true" />
        {t('preview.refresh')}
      </Button>
    </div>
  );

  const textField = (
    field: 'author' | 'jobTitle' | 'phone' | 'email' | 'city' | 'website',
    autoComplete: string,
    type = 'text',
  ) => (
    <TextField
      label={t(`fields.${field}`)}
      optionalLabel={t('optional')}
      help={t('fields.keepSample')}
      type={type}
      autoComplete={autoComplete}
      lang={language}
      maxLength={TEMPLATE_FIELD_MAX}
      value={data[field]}
      onChange={(event) => set(field, event.target.value)}
    />
  );

  const content = (() => {
    switch (step) {
      case 'style':
        return (
          <>
            {template && template.languages.length > 1 && (
              <SelectField
                label={t('style.language')}
                value={language}
                options={template.languages.map((value) => ({
                  value,
                  label: t(`languageNames.${value}`),
                }))}
                onChange={(event) => setLanguage(event.target.value as TemplateLanguage)}
              />
            )}
            <PalettePicker value={data.palette} onChange={(palette) => set('palette', palette)} />
            <fieldset className={styles.fieldset}>
              <legend className={styles.legend}>{t('style.photoLegend')}</legend>
              <Checkbox
                checked={data.photo}
                onChange={(event) => set('photo', event.target.checked)}
              >
                {t('style.photo')}
              </Checkbox>
              {ats && <p className={styles.notice}>{t('style.photoAts')}</p>}
              {data.photo && (
                <div className={styles.photo}>
                  {photoUrl ? (
                    // A local blob, not an optimisable remote image.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      className={styles.photoPreview}
                      src={photoUrl}
                      alt={t('style.photoPreview')}
                    />
                  ) : (
                    <p className={styles.muted}>
                      {ownPhoto ? t('style.photoKept') : t('style.photoSample')}
                    </p>
                  )}
                  <FileDrop
                    label={ownPhoto ? t('style.photoReplace') : t('style.photoUpload')}
                    hint={t('style.photoHint')}
                    accept={CV_PHOTO_TYPES.join(',')}
                    onFiles={(files) => void choosePhoto(files[0])}
                  />
                  {photoError && (
                    <Alert tone="error">
                      <p>{photoError}</p>
                    </Alert>
                  )}
                </div>
              )}
            </fieldset>
          </>
        );
      case 'identity':
        return (
          <div className={styles.fields}>
            {textField('author', 'name')}
            {textField('jobTitle', 'organization-title')}
          </div>
        );
      case 'contact':
        return (
          <div className={styles.fields}>
            {textField('phone', 'tel', 'tel')}
            {textField('email', 'email', 'email')}
            {textField('city', 'address-level2')}
            {textField('website', 'url')}
          </div>
        );
      case 'summary':
        return (
          <TextAreaField
            label={t('fields.summary')}
            optionalLabel={t('optional')}
            help={t('fields.summaryHelp', {
              count: Array.from(data.summary).length,
              max: TEMPLATE_SUMMARY_MAX,
            })}
            placeholder={
              data.jobTitle.trim()
                ? t('fields.summaryExample', { title: data.jobTitle.trim() })
                : t('fields.summaryExampleGeneric')
            }
            rows={3}
            lang={language}
            maxLength={TEMPLATE_SUMMARY_MAX}
            value={data.summary}
            onChange={(event) => set('summary', event.target.value)}
          />
        );
      case 'publications':
        return (
          <>
            <Checkbox
              checked={shown.includes('publications')}
              onChange={(event) => toggleSection('publications', event.target.checked)}
            >
              {t('sections.show', { section: t('steps.publications') })}
            </Checkbox>
            <p className={styles.muted}>{t('publications.help')}</p>
          </>
        );
      case 'review':
        return (
          <>
            {pending.length ? (
              <Alert tone="warning">
                <p>{t('review.pending')}</p>
                <ul className={styles.pending}>
                  {pending.map((item) => (
                    <li key={item}>{CV_PENDING_LABELS[item][language]}</li>
                  ))}
                </ul>
              </Alert>
            ) : (
              <Alert tone="success">
                <p>{t('review.complete')}</p>
              </Alert>
            )}
            {fromTemplate && (
              <TextField
                label={t('review.name')}
                value={name}
                maxLength={120}
                required
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </>
        );
      default:
        return section ? (
          <>
            <Checkbox
              checked={shown.includes(section)}
              onChange={(event) => toggleSection(section, event.target.checked)}
            >
              {t('sections.show', { section: stepName })}
            </Checkbox>
            {shown.includes(section) ? (
              <>
                <SectionEditor
                  section={section as Exclude<CvSection, 'publications'>}
                  data={data}
                  language={language}
                  onChange={update}
                  onEditing={setEditingItem}
                />
                {section !== 'references' && (
                  <p className={styles.muted}>{t('sections.keepSample')}</p>
                )}
              </>
            ) : (
              <p className={styles.muted}>{t('sections.hidden')}</p>
            )}
          </>
        ) : null;
    }
  })();

  const last = stepIndex === steps.length - 1;
  // Its own gate inside the page's: the wizard says it is loading until it reacts.
  return (
    <HydrationGate label={t('loading')}>
      <div className={styles.wizard}>
        <div className={styles.form}>
          <div className={styles.top}>
            <ProgressBar
              current={stepIndex + 1}
              total={steps.length}
              label={t('progress', { current: stepIndex + 1, total: steps.length })}
              stepName={stepName}
            />
            <div className={styles.topActions}>
              {fromTemplate && saved !== 'idle' && (
                <span className={styles.saved} aria-live="polite">
                  {saved === 'saved' && <Check size={16} strokeWidth={1.75} aria-hidden="true" />}
                  {t(`draft.${saved}`)}
                </span>
              )}
              {editorHref ? (
                <ButtonLink href={editorHref} variant="ghost">
                  <Code size={18} strokeWidth={1.75} aria-hidden="true" />
                  {t('latex.back')}
                </ButtonLink>
              ) : (
                <Button type="button" variant="ghost" busy={busy} onClick={() => void create()}>
                  <Code size={18} strokeWidth={1.75} aria-hidden="true" />
                  {t('latex.edit')}
                </Button>
              )}
            </div>
          </div>
          {resumed && (
            <Alert tone="info">
              <p>{t('draft.resumed')}</p>
              <Button type="button" variant="secondary" onClick={() => void restart()}>
                {t('draft.restart')}
              </Button>
            </Alert>
          )}
          {statusNotice !== 'intact' && (
            <Alert tone="warning">
              <p>{statusNotice === 'modified' ? t('form.modified') : t('form.unreadable')}</p>
              {statusNotice === 'unreadable' && editorHref && (
                <div className={styles.navigation}>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setStatusNotice('intact')}
                  >
                    {t('form.useRead')}
                  </Button>
                  <ButtonLink href={editorHref} variant="ghost">
                    {t('form.stay')}
                  </ButtonLink>
                </div>
              )}
            </Alert>
          )}
          <div key={stepIndex} className={back ? styles.stepBack : styles.stepIn}>
            <h2 className={styles.stepTitle} ref={title} tabIndex={-1}>
              {stepName}
            </h2>
            <p className={styles.lead}>{t(`intro.${step}`)}</p>
            {content}
          </div>
          {error && (
            <Alert tone="error">
              <p>{error}</p>
            </Alert>
          )}
          {!editingItem && (
            <div className={styles.navigation}>
              <Button
                type="button"
                variant="secondary"
                disabled={stepIndex === 0}
                onClick={() => goTo(stepIndex - 1)}
              >
                {t('nav.previous')}
              </Button>
              {!last && (
                <Button type="button" variant="ghost" onClick={() => goTo(stepIndex + 1)}>
                  {t('nav.skip')}
                </Button>
              )}
              {last ? (
                fromTemplate ? (
                  celebrating ? (
                    <SuccessBurst label={t('review.created')} />
                  ) : (
                    <Button
                      type="button"
                      busy={busy}
                      busyLabel={t('review.creating')}
                      onClick={() => void create()}
                    >
                      {t('review.create')}
                    </Button>
                  )
                ) : (
                  <Button type="button" busy={busy} onClick={() => void save(false)}>
                    {t('review.save')}
                  </Button>
                )
              ) : (
                <Button type="button" onClick={() => goTo(stepIndex + 1)}>
                  {t('nav.next')}
                </Button>
              )}
            </div>
          )}
          <div className={styles.mobilePreview}>
            <Button
              type="button"
              variant="secondary"
              fullWidth
              onClick={() => setShowPreview(true)}
            >
              <Eye size={18} strokeWidth={1.75} aria-hidden="true" />
              {t('preview.show')}
            </Button>
          </div>
        </div>
        <aside className={styles.side} aria-label={t('preview.label')}>
          {previewPane}
        </aside>
        <Dialog
          open={showPreview}
          title={t('preview.label')}
          closeLabel={t('preview.close')}
          onClose={() => setShowPreview(false)}
          actions={
            <Button type="button" onClick={() => setShowPreview(false)}>
              {t('preview.back')}
            </Button>
          }
        >
          {showPreview && previewPane}
        </Dialog>
        <Dialog
          open={confirming}
          title={t('form.confirmTitle')}
          closeLabel={t('preview.close')}
          onClose={() => setConfirming(false)}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={() => setConfirming(false)}>
                {t('form.cancel')}
              </Button>
              <Button type="button" busy={busy} onClick={() => void save(true)}>
                {t('form.replace')}
              </Button>
            </>
          }
        >
          <p>{t('form.confirm')}</p>
        </Dialog>
      </div>
    </HydrationGate>
  );
}
