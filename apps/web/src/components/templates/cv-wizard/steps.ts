import {
  CV_DATA_SECTIONS,
  type CvData,
  type CvDataSection,
  type CvEntry,
  type CvSection,
  type CvTextField,
  cleanFieldValue,
} from '@integris/shared';

// Steps of the wizard v2 for a CV (docs/spec.md, "Lot Perfectionnement V1", point 3 bis): four
// fields at most per screen; experiences and degrees one at a time.

export type CvStep =
  | 'style'
  | 'identity'
  | 'contact'
  | 'summary'
  | 'experience'
  | 'education'
  | 'skills'
  | 'languages'
  | 'interests'
  | 'references'
  | 'publications'
  | 'review';

/** Section of the CV a step fills in (its checkbox shows or hides it). */
export const STEP_SECTIONS: Partial<Record<CvStep, CvSection>> = {
  experience: 'experience',
  education: 'education',
  skills: 'skills',
  languages: 'languages',
  interests: 'interests',
  references: 'references',
  publications: 'publications',
};

const ORDER: readonly CvStep[] = [
  'style',
  'identity',
  'contact',
  'summary',
  'experience',
  'education',
  'skills',
  'languages',
  'interests',
  'references',
  'publications',
  'review',
];

/** Steps of a CV offering `offered` sections, in order. */
export function cvSteps(offered: readonly CvSection[]): CvStep[] {
  return ORDER.filter((step) => {
    const section = STEP_SECTIONS[step];
    return !section || offered.includes(section);
  });
}

/** Sections shown: all those offered unless the data says otherwise. */
export function shownSections(data: CvData, offered: readonly CvSection[]): CvSection[] {
  return data.sections ? offered.filter((id) => data.sections!.includes(id)) : [...offered];
}

const filled = (value: string) => cleanFieldValue(value) !== '';

/** Items of a section that the CV will show (empty ones are ignored, as in cv-donnees.tex). */
export function sectionCount(data: CvData, id: CvDataSection): number {
  switch (id) {
    case 'experience':
    case 'education':
      return data[id].filter((entry) => filled(entry.title)).length;
    case 'skills':
      return data.skills.filter((item) => filled(item.name)).length;
    case 'languages':
      return data.languages.filter((item) => filled(item.name)).length;
    case 'interests':
      return data.interests.filter(filled).length;
    case 'references':
      return data.references.filter((item) => filled(item.name)).length;
  }
}

const TEXT_FIELDS: readonly CvTextField[] = [
  'author',
  'jobTitle',
  'phone',
  'email',
  'city',
  'website',
  'summary',
];

/**
 * What still holds the template's sample ("À compléter"): the empty fields, and the shown
 * sections with no item. References on request are no sample.
 */
export function pendingItems(
  data: CvData,
  offered: readonly CvSection[],
): (CvTextField | CvDataSection)[] {
  const shown = shownSections(data, offered);
  return [
    ...TEXT_FIELDS.filter((field) => !filled(data[field])),
    ...CV_DATA_SECTIONS.filter(
      (id) => id !== 'references' && shown.includes(id) && sectionCount(data, id) === 0,
    ),
  ];
}

/**
 * Nothing typed yet: the CV is the template's sample, drawn beforehand in each preset palette
 * (the preview needs no compilation).
 */
export function isSample(data: CvData, offered: readonly CvSection[], ownPhoto: boolean): boolean {
  return (
    data.photo &&
    !ownPhoto &&
    shownSections(data, offered).length === offered.length &&
    TEXT_FIELDS.every((field) => !filled(data[field])) &&
    CV_DATA_SECTIONS.every((id) => sectionCount(data, id) === 0)
  );
}

export const emptyEntry = (): CvEntry => ({
  title: '',
  organisation: '',
  place: '',
  start: '',
  end: '',
  current: false,
  details: [],
});
