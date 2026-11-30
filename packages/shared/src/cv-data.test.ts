import { describe, expect, it } from 'vitest';
import {
  type CvSamples,
  cvDataSchema,
  readCvData,
  readCvSamples,
  textFingerprint,
  writeCvData,
  writeCvSamples,
} from './cv-data.js';

const samples: CvSamples = new Map([
  ['author', 'Moussa ILBOUDO'],
  ['jobTitle', 'Gestionnaire de projets'],
  ['phone', '+226 70 00 00 00'],
  ['email', 'm.ilboudo@exemple.com'],
  ['city', 'Ouagadougou'],
  ['website', 'linkedin.com/in/milboudo'],
  ['summary', 'Huit ans d’expérience.'],
  [
    'experience',
    '\\Experience{Chef de projet}{ONG}{Ouagadougou}{2021}{\\EnCours}{\n  \\Mission{Pilotage.}\n}',
  ],
  ['education', '\\Formation{Master}{Université}{Ouagadougou}{2014}{2016}{}'],
  ['skills', '\\Competence{Excel}{4}'],
  ['languages', '\\Langue{Français}{Courant}{5}'],
  ['interests', '\\Interet{Lecture}'],
  ['references', '\\ReferencesSurDemande'],
]);
const offered = [
  'experience',
  'education',
  'skills',
  'languages',
  'interests',
  'references',
] as const;
const write = (data: Parameters<typeof cvDataSchema.parse>[0]) =>
  writeCvData({
    data: cvDataSchema.parse(data),
    header: { language: 'fr', template: 'tpl1' },
    offered,
    samples,
  });
const read = (text: string) =>
  readCvData(text, readCvSamples(writeCvSamples(samples, offered, 'fr')));

const filled = {
  palette: { kind: 'custom', primary: '1f5e3b', accent: 'C9A227' },
  photo: false,
  sections: ['experience', 'skills', 'references'],
  author: 'Awa KABORÉ',
  jobTitle: 'Juriste & médiatrice',
  phone: '+226 76 12 34 56',
  email: 'awa_k@exemple.com',
  city: 'Bobo-Dioulasso',
  website: 'https://awa.example',
  summary: 'Dix ans au service des PME ; 100 % de dossiers traités.',
  experience: [
    {
      title: 'Juriste',
      organisation: 'Cabinet {Kaboré}',
      place: 'Bobo',
      start: '2019',
      current: true,
      details: ['Contrats', 'Contentieux'],
    },
    { title: 'Stagiaire', organisation: 'Tribunal', start: '2018', end: '2019' },
  ],
  skills: [{ name: 'Droit OHADA', level: 5 }],
  languages: [{ name: 'Dioula', level: 'Maternelle', score: 5 }],
  interests: ['Voyages'],
  references: [
    { name: 'Me Issa SANOU', role: 'Avocat', organisation: 'Barreau', contact: '+226 70 11 22 33' },
  ],
} as const;

describe('CV data file', () => {
  it('reads back what the wizard wrote, intact', () => {
    const text = write(filled);
    expect(text).toContain('\\renewcommand{\\IntegrisPalette}{perso} % @field palette');
    expect(text).toContain('\\renewcommand{\\IntegrisCouleurPrincipale}{1F5E3B}');
    expect(text).toContain('\\renewcommand{\\IntegrisCouleurSurAccent}{1A1A1A}');
    expect(text).toContain('\\Experience{Juriste}{Cabinet \\{Kaboré\\}}{Bobo}{2019}{\\EnCours}{');
    expect(text).toContain('\\Referent{Me Issa SANOU}{Avocat}{Barreau}{+226 70 11 22 33}');
    const reading = read(text);
    expect(reading.status).toBe('intact');
    expect(reading.header).toEqual({ language: 'fr', template: 'tpl1' });
    expect(reading.data).toEqual(cvDataSchema.parse(filled));
    // Education and interests keep their samples, but only shown sections are pending.
    expect(reading.pending).toEqual([]);
  });

  it('lists the samples kept in the shown sections', () => {
    const reading = read(
      write({ author: 'Awa KABORÉ', sections: ['experience', 'education', 'references'] }),
    );
    expect(reading.pending).toEqual([
      'jobTitle',
      'phone',
      'email',
      'city',
      'website',
      'summary',
      'experience',
      'education',
    ]);
    expect(reading.data.author).toBe('Awa KABORÉ');
    expect(reading.data.experience).toEqual([]);
    expect(reading.data.references).toEqual([]);
  });

  it('notices an edit by hand, and stops flagging a changed sample', () => {
    const text = write({});
    const edited = text.replace('\\Interet{Lecture}', '\\Interet{Lecture et cinéma}');
    const reading = read(edited);
    expect(reading.status).toBe('modified');
    expect(reading.fingerprint).not.toBe(read(text).fingerprint);
    expect(reading.pending).not.toContain('interests');
    expect(reading.data.interests).toEqual(['Lecture et cinéma']);
    // A changed comment or blank line is an edit too, but the content reads the same.
    expect(read(`${text}\n`).status).toBe('intact');
    expect(read(text.replace('% Couleurs', '%  Couleurs')).status).toBe('modified');
  });

  it('says when the file holds more than the wizard can write', () => {
    const text = write({}).replace('\\Interet{Lecture}', '\\Interet{\\textbf{Lecture}}');
    const reading = read(text);
    expect(reading.status).toBe('unreadable');
    expect(reading.data.interests).toEqual(['Lecture']);
    expect(read('% rien').status).toBe('unreadable');
  });

  it('fingerprints text stably', () => {
    expect(textFingerprint('abc')).toBe(textFingerprint('abc'));
    expect(textFingerprint('abc')).not.toBe(textFingerprint('abd'));
    expect(textFingerprint('abc')).toMatch(/^[0-9a-f]{14}$/);
  });
});
