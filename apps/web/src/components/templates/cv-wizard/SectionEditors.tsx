'use client';

import {
  CV_ENTRY_DETAILS_MAX,
  CV_LIST_MAX,
  type CvData,
  type CvEntry,
  TEMPLATE_FIELD_MAX,
  type TemplateLanguage,
} from '@integris/shared';
import { Checkbox, SelectField, TextField } from '@integris/ui';
import { useTranslations } from 'next-intl';
import { ItemsEditor } from './ItemsEditor';
import { emptyEntry } from './steps';
import styles from './cv-wizard.module.css';

type ListSection = 'experience' | 'education' | 'skills' | 'languages' | 'interests' | 'references';

export interface SectionEditorProps {
  section: ListSection;
  data: CvData;
  language: TemplateLanguage;
  onChange: (data: CvData) => void;
  onEditing: (editing: boolean) => void;
}

const LEVELS = [1, 2, 3, 4, 5] as const;
const filled = (value: string) => value.trim() !== '';

/** The items of one section of the CV, entered one at a time. */
export function SectionEditor({
  section,
  data,
  language,
  onChange,
  onEditing,
}: SectionEditorProps) {
  const t = useTranslations('CvWizard');
  const text = (label: string, value: string, set: (value: string) => void, extra = {}) => (
    <TextField
      label={label}
      lang={language}
      maxLength={TEMPLATE_FIELD_MAX}
      value={value}
      onChange={(event) => set(event.target.value)}
      {...extra}
    />
  );
  const level = (label: string, value: number, set: (value: number) => void) => (
    <SelectField
      label={label}
      value={String(value)}
      options={LEVELS.map((item) => ({ value: String(item), label: t(`levels.${item}`) }))}
      onChange={(event) => set(Number(event.target.value))}
    />
  );

  switch (section) {
    case 'experience':
    case 'education': {
      const kind = section;
      const entryScreens = [
        (entry: CvEntry, set: (entry: CvEntry) => void) => (
          <div className={styles.fields}>
            {text(t(`${kind}.title`), entry.title, (title) => set({ ...entry, title }), {
              required: true,
            })}
            {text(t(`${kind}.organisation`), entry.organisation, (organisation) =>
              set({ ...entry, organisation }),
            )}
            {text(t('entry.place'), entry.place, (place) => set({ ...entry, place }))}
            <fieldset className={styles.dates}>
              <legend className={styles.label}>{t('entry.dates')}</legend>
              <div className={styles.datesRow}>
                {text(t('entry.start'), entry.start, (start) => set({ ...entry, start }), {
                  placeholder: t('entry.startExample'),
                })}
                {!entry.current &&
                  text(t('entry.end'), entry.end, (end) => set({ ...entry, end }), {
                    placeholder: t('entry.endExample'),
                  })}
              </div>
              <Checkbox
                checked={entry.current}
                onChange={(event) => set({ ...entry, current: event.target.checked })}
              >
                {t(`${kind}.current`)}
              </Checkbox>
            </fieldset>
          </div>
        ),
        (entry: CvEntry, set: (entry: CvEntry) => void) => (
          <div className={styles.fields}>
            <p className={styles.muted}>{t(`${kind}.detailsHelp`)}</p>
            {Array.from({ length: CV_ENTRY_DETAILS_MAX }, (_, index) => (
              <div key={index}>
                {text(
                  t(`${kind}.detail`, { number: index + 1 }),
                  entry.details[index] ?? '',
                  (value) => {
                    const details = [...entry.details];
                    details[index] = value;
                    set({ ...entry, details: details.map((item) => item ?? '') });
                  },
                )}
              </div>
            ))}
          </div>
        ),
      ];
      return (
        <ItemsEditor<CvEntry>
          items={data[kind]}
          onChange={(items) => onChange({ ...data, [kind]: items })}
          max={CV_LIST_MAX[kind]}
          empty={emptyEntry}
          summary={(entry) =>
            [
              entry.title,
              entry.organisation,
              [entry.start, entry.current ? t('entry.now') : entry.end].filter(filled).join(' – '),
            ]
              .filter(filled)
              .join(' · ')
          }
          valid={(entry) => filled(entry.title)}
          screens={entryScreens}
          labels={{
            add: t(`${kind}.add`),
            save: t(`${kind}.save`),
            empty: t(`${kind}.empty`),
            item: t(`${kind}.item`),
          }}
          onEditing={onEditing}
        />
      );
    }
    case 'skills':
      return (
        <ItemsEditor
          items={data.skills}
          onChange={(skills) => onChange({ ...data, skills })}
          max={CV_LIST_MAX.skills}
          empty={() => ({ name: '', level: 4 })}
          summary={(item) => `${item.name} · ${t(`levels.${item.level as 1}`)}`}
          valid={(item) => filled(item.name)}
          screens={[
            (item, set) => (
              <div className={styles.fields}>
                {text(t('skills.name'), item.name, (name) => set({ ...item, name }), {
                  required: true,
                })}
                {level(t('skills.level'), item.level, (value) => set({ ...item, level: value }))}
              </div>
            ),
          ]}
          labels={{
            add: t('skills.add'),
            save: t('skills.save'),
            empty: t('skills.empty'),
            item: t('skills.item'),
          }}
          onEditing={onEditing}
        />
      );
    case 'languages':
      return (
        <ItemsEditor
          items={data.languages}
          onChange={(languages) => onChange({ ...data, languages })}
          max={CV_LIST_MAX.languages}
          empty={() => ({ name: '', level: '', score: 4 })}
          summary={(item) => [item.name, item.level].filter(filled).join(' · ')}
          valid={(item) => filled(item.name)}
          screens={[
            (item, set) => (
              <div className={styles.fields}>
                {text(t('languages.name'), item.name, (name) => set({ ...item, name }), {
                  required: true,
                })}
                {text(t('languages.level'), item.level, (value) => set({ ...item, level: value }), {
                  placeholder: t('languages.levelExample'),
                })}
                {level(t('languages.score'), item.score, (score) => set({ ...item, score }))}
              </div>
            ),
          ]}
          labels={{
            add: t('languages.add'),
            save: t('languages.save'),
            empty: t('languages.empty'),
            item: t('languages.item'),
          }}
          onEditing={onEditing}
        />
      );
    case 'interests':
      return (
        <ItemsEditor<string>
          items={data.interests}
          onChange={(interests) => onChange({ ...data, interests })}
          max={CV_LIST_MAX.interests}
          empty={() => ''}
          summary={(item) => item}
          valid={filled}
          screens={[
            (item, set) => (
              <div className={styles.fields}>
                {text(t('interests.name'), item, set, { required: true })}
              </div>
            ),
          ]}
          labels={{
            add: t('interests.add'),
            save: t('interests.save'),
            empty: t('interests.empty'),
            item: t('interests.item'),
          }}
          onEditing={onEditing}
        />
      );
    case 'references':
      return (
        <ItemsEditor
          items={data.references}
          onChange={(references) => onChange({ ...data, references })}
          max={CV_LIST_MAX.references}
          empty={() => ({ name: '', role: '', organisation: '', contact: '' })}
          summary={(item) => [item.name, item.role, item.organisation].filter(filled).join(' · ')}
          valid={(item) => filled(item.name)}
          screens={[
            (item, set) => (
              <div className={styles.fields}>
                {text(t('references.name'), item.name, (name) => set({ ...item, name }), {
                  required: true,
                })}
                {text(t('references.role'), item.role, (role) => set({ ...item, role }))}
                {text(t('references.organisation'), item.organisation, (organisation) =>
                  set({ ...item, organisation }),
                )}
                {text(t('references.contact'), item.contact, (contact) =>
                  set({ ...item, contact }),
                )}
              </div>
            ),
          ]}
          labels={{
            add: t('references.add'),
            save: t('references.save'),
            empty: t('references.empty'),
            item: t('references.item'),
          }}
          onEditing={onEditing}
        />
      );
  }
}
