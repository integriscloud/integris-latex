'use client';

import {
  emptyLetter,
  LETTER_LIST_MAX,
  LETTER_PENDING_LABELS,
  LETTER_TEXT_FIELDS,
  type LetterData,
  type LetterForm,
  type LetterList,
  type LetterTextField,
  letterFieldMax,
  letterItemMax,
  letterPendingOf,
  type ProjectLimits,
  type ProjectSummary,
  type TemplateDraft,
  type TemplateLanguage,
  type TemplateSummary,
} from '@integris/shared';
import {
  Alert,
  Button,
  ButtonLink,
  Dialog,
  HydrationGate,
  IconButton,
  ProgressBar,
  SelectField,
  SuccessBurst,
  TextAreaField,
  TextField,
} from '@integris/ui';
import { Check, Code, Eye, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getPathname, useRouter } from '../../../i18n/navigation';
import { apiPost, apiRequest, type ClientError } from '../../../lib/api-client';
import { useCelebration } from '../../../lib/use-celebration';
import { useApiErrorMessage } from '../../app/use-api-error';
import { DraftSaver } from '../cv-wizard/draft-saver';
import { PalettePicker } from '../cv-wizard/PalettePicker';
import { useWizardPreview } from '../cv-wizard/use-wizard-preview';
import cvStyles from '../cv-wizard/cv-wizard.module.css';
import styles from './letter-wizard.module.css';

/** Autosave of the draft, a few seconds after the last change. */
const SAVE_DELAY_MS = 3000;

/** Steps of the letter, in order: four fields at most per screen. */
export const LETTER_STEPS = [
  'style',
  'sender',
  'recipient',
  'position',
  'opening',
  'motivation',
  'closing',
  'review',
] as const;
export type LetterStep = (typeof LETTER_STEPS)[number];

/** Fields of each step (the lists have their own editors). */
const STEP_FIELDS: Record<LetterStep, readonly LetterTextField[]> = {
  style: [],
  sender: ['author', 'city', 'phone', 'email'],
  recipient: ['recipient', 'company', 'department', 'companyAddress'],
  position: ['jobTitle', 'date', 'availability'],
  opening: ['salutation', 'summary'],
  motivation: [],
  closing: ['closing', 'signature'],
  review: [],
};

const AUTOCOMPLETE: Partial<Record<LetterTextField, string>> = {
  author: 'name',
  city: 'street-address',
  phone: 'tel',
  email: 'email',
};
const TYPES: Partial<Record<LetterTextField, string>> = { phone: 'tel', email: 'email' };
/** Fields written as paragraphs. */
const LONG_FIELDS: readonly LetterTextField[] = ['summary', 'closing'];

const length = (value: string) => Array.from(value).length;
const draftContent = (language: TemplateLanguage, data: LetterData) =>
  JSON.stringify({ language, data });

/** Nothing typed yet: the letter is the template's sample, drawn beforehand in each palette. */
function isSample(data: LetterData): boolean {
  return (
    LETTER_TEXT_FIELDS.every((field) => !data[field].trim()) &&
    !data.motivation.some((item) => item.trim()) &&
    !data.strengths.some((item) => item.trim()) &&
    !data.enclosures.some((item) => item.trim())
  );
}

export type LetterWizardProps =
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
      /** lettre-donnees.tex read back. */
      form: LetterForm;
    };

/**
 * Wizard v2 of a cover letter (docs/spec.md, "Lot Perfectionnement V1", point 3 bis, and "Lettre
 * de motivation"), for someone who has never seen LaTeX: eight steps, a draft saved on the server
 * as the user types, the preview of the real letter after each step, then the project. From a
 * project, it only rewrites lettre-donnees.tex. "Éditer en LaTeX" is always at hand.
 */
export function LetterWizard(props: LetterWizardProps) {
  const t = useTranslations('LetterWizard');
  const cv = useTranslations('CvWizard');
  const locale = useLocale();
  const router = useRouter();
  const message = useApiErrorMessage(locale);
  const fromTemplate = props.mode === 'template';
  const template = fromTemplate ? props.template : null;
  const steps = LETTER_STEPS;

  const [language, setLanguage] = useState<TemplateLanguage>(() => {
    if (props.mode === 'project') return props.form.language;
    if (props.draft) return props.draft.language;
    return props.template.languages.includes(locale as TemplateLanguage)
      ? (locale as TemplateLanguage)
      : props.template.languages[0]!;
  });
  const [data, setData] = useState<LetterData>(() => {
    if (props.mode === 'project') return props.form.data;
    const draft = props.draft?.data;
    return draft && 'kind' in draft ? draft : emptyLetter();
  });
  const [stepIndex, setStepIndex] = useState(() =>
    props.mode === 'template' && props.draft ? Math.min(props.draft.step, steps.length - 1) : 0,
  );
  const step: LetterStep = steps[stepIndex]!;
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

  const set = <K extends keyof LetterData>(key: K, value: LetterData[K]) =>
    setData((current) => ({ ...current, [key]: value }));

  // ---- Preview: drawn beforehand for the sample in a preset palette, else compiled on demand.
  const preview = useWizardPreview(
    props.mode === 'template'
      ? `wizard-previews/templates/${props.template.id}`
      : `wizard-previews/projects/${props.projectId}`,
  );
  const precomputed = (() => {
    if (!template || !isSample(data) || data.palette.kind !== 'preset') return null;
    if (data.palette.id === 'vertor') return template.previews[language]?.pages[0] ?? null;
    return template.palettePreviews?.[language]?.[data.palette.id] ?? null;
  })();
  const requestPreview = useCallback(
    (current: LetterData = data) =>
      preview.request(fromTemplate ? { language, data: current } : { data: current }),
    [preview, fromTemplate, language, data],
  );
  const needsCompile = !precomputed;
  // The preview follows the step and the palette, never the typing.
  useEffect(() => {
    if (needsCompile) requestPreview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepIndex, data.palette, language, needsCompile]);

  // ---- Draft (from a template): saved on each step change and a few seconds after typing.
  const saveDraft = useCallback(
    async (next = stepIndex) => {
      if (props.mode !== 'template') return;
      const templateId = props.template.id;
      const result = await saver.save(draftContent(language, data), async () => {
        setSaved('saving');
        return (
          await apiRequest('PUT', `template-drafts/${templateId}`, {
            language,
            step: next,
            data,
          })
        ).ok;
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

  const { celebrating, celebrate } = useCelebration();
  // Each step slides in from the side it comes from (backwards when going back).
  const [back, setBack] = useState(false);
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
    const fresh = emptyLetter();
    await saver.restart(draftContent(language, fresh), async () => {
      await apiRequest('DELETE', `template-drafts/${templateId}`);
    });
    setSaved('idle');
    setData(fresh);
    setStepIndex(0);
    setResumed(false);
  };

  // ---- Creating the project, or saving the form of a project.
  const create = async () => {
    if (props.mode !== 'template') return;
    setBusy(true);
    setError(null);
    const result = await apiPost<ProjectSummary>('projects', {
      name: (name.trim() || props.template.name).slice(0, 120),
      templateId: props.template.id,
      language,
      letter: data,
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
    const result = await apiRequest<LetterForm>('PUT', `projects/${props.projectId}/form`, {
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

  const pending = letterPendingOf(data);
  const stepName = t(`steps.${step}`);
  const previewError = (failure: ClientError | 'failed') =>
    failure === 'failed' ? t('preview.failed') : message(failure, props.limits);

  const previewImage = precomputed ? { url: precomputed } : preview.image;
  const previewPane = (
    <div className={cvStyles.preview}>
      {previewImage ? (
        // A signed image of the files domain, not an optimisable asset.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={previewImage.url}
          className={cvStyles.previewImage}
          src={previewImage.url}
          alt={t('preview.alt')}
        />
      ) : (
        <p className={cvStyles.previewEmpty}>{t('preview.empty')}</p>
      )}
      <p className={cvStyles.previewState} aria-live="polite">
        {preview.busy && !precomputed ? cv('preview.busy') : ''}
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
        {cv('preview.refresh')}
      </Button>
    </div>
  );

  const field = (name: LetterTextField) => {
    const max = letterFieldMax(name);
    const common = {
      label: t(`fields.${name}`),
      optionalLabel: cv('optional'),
      placeholder: t(`placeholders.${name}`),
      lang: language,
      maxLength: max,
      value: data[name],
    };
    const help =
      name === 'signature'
        ? t('help.signature')
        : name === 'department'
          ? t('help.department')
          : t('help.keepSample');
    return LONG_FIELDS.includes(name) ? (
      <TextAreaField
        key={name}
        {...common}
        rows={name === 'summary' ? 4 : 3}
        help={t('help.count', { help, count: length(data[name]), max })}
        onChange={(event) => set(name, event.target.value)}
      />
    ) : (
      <TextField
        key={name}
        {...common}
        type={TYPES[name] ?? 'text'}
        autoComplete={AUTOCOMPLETE[name] ?? 'off'}
        help={help}
        onChange={(event) => set(name, event.target.value)}
      />
    );
  };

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
                  label: cv(`languageNames.${value}`),
                }))}
                onChange={(event) => setLanguage(event.target.value as TemplateLanguage)}
              />
            )}
            <PalettePicker value={data.palette} onChange={(palette) => set('palette', palette)} />
          </>
        );
      case 'motivation':
        return (
          <>
            <ListEditor
              list="motivation"
              items={data.motivation}
              language={language}
              onChange={(items) => set('motivation', items)}
            />
            <details className={styles.examples}>
              <summary>{t('examples.title')}</summary>
              <p className={cvStyles.muted}>{t('examples.intro')}</p>
              <ul className={styles.exampleList}>
                {(t.raw(`examples.${language}`) as { title: string; text: string }[]).map(
                  (example) => (
                    <li key={example.title} className={styles.example}>
                      <p className={styles.exampleTitle}>{example.title}</p>
                      <p className={styles.exampleText} lang={language}>
                        {example.text}
                      </p>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={
                          data.motivation.filter((item) => item.trim()).length >=
                          LETTER_LIST_MAX.motivation
                        }
                        onClick={() =>
                          set('motivation', [
                            ...data.motivation.filter((item) => item.trim()),
                            example.text,
                          ])
                        }
                      >
                        {t('examples.use')}
                      </Button>
                    </li>
                  ),
                )}
              </ul>
            </details>
          </>
        );
      case 'review':
        return (
          <>
            {pending.length ? (
              <Alert tone="warning">
                <p>{t('review.pending')}</p>
                <ul className={cvStyles.pending}>
                  {pending.map((item) => (
                    <li key={item}>{LETTER_PENDING_LABELS[item][language]}</li>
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
                label={cv('review.name')}
                value={name}
                maxLength={120}
                required
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </>
        );
      default:
        return (
          <div className={cvStyles.fields}>
            {STEP_FIELDS[step].map(field)}
            {step === 'position' && (
              <ListEditor
                list="strengths"
                items={data.strengths}
                language={language}
                onChange={(items) => set('strengths', items)}
              />
            )}
            {step === 'closing' && (
              <ListEditor
                list="enclosures"
                items={data.enclosures}
                language={language}
                onChange={(items) => set('enclosures', items)}
              />
            )}
          </div>
        );
    }
  })();

  const last = stepIndex === steps.length - 1;
  // Its own gate inside the page's: the wizard says it is loading until it reacts.
  return (
    <HydrationGate label={cv('loading')}>
      <div className={cvStyles.wizard}>
        <div className={cvStyles.form}>
          <div className={cvStyles.top}>
            <ProgressBar
              current={stepIndex + 1}
              total={steps.length}
              label={cv('progress', { current: stepIndex + 1, total: steps.length })}
              stepName={stepName}
            />
            <div className={cvStyles.topActions}>
              {fromTemplate && saved !== 'idle' && (
                <span className={cvStyles.saved} aria-live="polite">
                  {saved === 'saved' && <Check size={16} strokeWidth={1.75} aria-hidden="true" />}
                  {cv(`draft.${saved}`)}
                </span>
              )}
              {editorHref ? (
                <ButtonLink href={editorHref} variant="ghost">
                  <Code size={18} strokeWidth={1.75} aria-hidden="true" />
                  {cv('latex.back')}
                </ButtonLink>
              ) : (
                <Button type="button" variant="ghost" busy={busy} onClick={() => void create()}>
                  <Code size={18} strokeWidth={1.75} aria-hidden="true" />
                  {cv('latex.edit')}
                </Button>
              )}
            </div>
          </div>
          {resumed && (
            <Alert tone="info">
              <p>{cv('draft.resumed')}</p>
              <Button type="button" variant="secondary" onClick={() => void restart()}>
                {cv('draft.restart')}
              </Button>
            </Alert>
          )}
          {statusNotice !== 'intact' && (
            <Alert tone="warning">
              <p>{statusNotice === 'modified' ? t('form.modified') : t('form.unreadable')}</p>
              {statusNotice === 'unreadable' && editorHref && (
                <div className={cvStyles.navigation}>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setStatusNotice('intact')}
                  >
                    {cv('form.useRead')}
                  </Button>
                  <ButtonLink href={editorHref} variant="ghost">
                    {cv('form.stay')}
                  </ButtonLink>
                </div>
              )}
            </Alert>
          )}
          <div key={stepIndex} className={back ? cvStyles.stepBack : cvStyles.stepIn}>
            <h2 className={cvStyles.stepTitle} ref={title} tabIndex={-1}>
              {stepName}
            </h2>
            <p className={cvStyles.lead}>{t(`intro.${step}`)}</p>
            {content}
          </div>
          {error && (
            <Alert tone="error">
              <p>{error}</p>
            </Alert>
          )}
          <div className={cvStyles.navigation}>
            <Button
              type="button"
              variant="secondary"
              disabled={stepIndex === 0}
              onClick={() => goTo(stepIndex - 1)}
            >
              {cv('nav.previous')}
            </Button>
            {!last && (
              <Button type="button" variant="ghost" onClick={() => goTo(stepIndex + 1)}>
                {cv('nav.skip')}
              </Button>
            )}
            {last ? (
              fromTemplate ? (
                celebrating ? (
                  <SuccessBurst label={cv('review.created')} />
                ) : (
                  <Button
                    type="button"
                    busy={busy}
                    busyLabel={cv('review.creating')}
                    onClick={() => void create()}
                  >
                    {t('review.create')}
                  </Button>
                )
              ) : (
                <Button type="button" busy={busy} onClick={() => void save(false)}>
                  {cv('review.save')}
                </Button>
              )
            ) : (
              <Button type="button" onClick={() => goTo(stepIndex + 1)}>
                {cv('nav.next')}
              </Button>
            )}
          </div>
          <div className={cvStyles.mobilePreview}>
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
        <aside className={cvStyles.side} aria-label={t('preview.label')}>
          {previewPane}
        </aside>
        <Dialog
          open={showPreview}
          title={t('preview.label')}
          closeLabel={cv('preview.close')}
          onClose={() => setShowPreview(false)}
          actions={
            <Button type="button" onClick={() => setShowPreview(false)}>
              {cv('preview.back')}
            </Button>
          }
        >
          {showPreview && previewPane}
        </Dialog>
        <Dialog
          open={confirming}
          title={cv('form.confirmTitle')}
          closeLabel={cv('preview.close')}
          onClose={() => setConfirming(false)}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={() => setConfirming(false)}>
                {cv('form.cancel')}
              </Button>
              <Button type="button" busy={busy} onClick={() => void save(true)}>
                {cv('form.replace')}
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

/**
 * A list of the letter: the paragraphs of the motivations, the strengths or the enclosures, each
 * item in its own field, added and removed one by one (empty items are ignored).
 */
function ListEditor({
  list,
  items,
  language,
  onChange,
}: {
  list: LetterList;
  items: readonly string[];
  language: TemplateLanguage;
  onChange: (items: string[]) => void;
}) {
  const t = useTranslations('LetterWizard');
  const max = letterItemMax(list);
  const shown = items.length ? items : [''];
  const update = (index: number, value: string) =>
    onChange(shown.map((item, at) => (at === index ? value : item)));
  const remove = (index: number) => onChange(shown.filter((_, at) => at !== index));
  return (
    <fieldset className={cvStyles.fieldset}>
      <legend className={cvStyles.legend}>{t(`lists.${list}.legend`)}</legend>
      <p className={cvStyles.muted}>{t(`lists.${list}.help`)}</p>
      <ol className={styles.list}>
        {shown.map((item, index) => {
          const label = t(`lists.${list}.item`, { number: index + 1 });
          const input =
            list === 'motivation' ? (
              <TextAreaField
                label={label}
                rows={5}
                lang={language}
                maxLength={max}
                value={item}
                help={t('lists.count', { count: length(item), max })}
                placeholder={index === 0 ? t('placeholders.motivation') : undefined}
                onChange={(event) => update(index, event.target.value)}
              />
            ) : (
              <TextField
                label={label}
                lang={language}
                maxLength={max}
                value={item}
                placeholder={index === 0 ? t(`placeholders.${list}`) : undefined}
                onChange={(event) => update(index, event.target.value)}
              />
            );
          return (
            <li key={index} className={styles.listItem}>
              <div className={styles.listInput}>{input}</div>
              {shown.length > 1 && (
                <IconButton
                  icon={Trash2}
                  label={t('lists.remove', { item: label })}
                  tone="danger"
                  onClick={() => remove(index)}
                />
              )}
            </li>
          );
        })}
      </ol>
      {shown.length < LETTER_LIST_MAX[list] ? (
        <Button type="button" variant="secondary" onClick={() => onChange([...shown, ''])}>
          <Plus size={18} strokeWidth={1.75} aria-hidden="true" />
          {t(`lists.${list}.add`)}
        </Button>
      ) : (
        <p className={cvStyles.muted}>{t('lists.max', { max: LETTER_LIST_MAX[list] })}</p>
      )}
    </fieldset>
  );
}
