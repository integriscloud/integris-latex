import type { CvDataInput, LetterDataInput } from '@integris/shared';
import type { Locale } from 'next-intl';

// The fictional person of the home page's demonstrations ("Alex Démo", docs/spec.md, "Refonte
// de la page d'accueil"): what the wizards are shown filling in, and the very data the CV and
// the letter of public/home/docs were compiled with (the same project, created by the API).

export const DEMO_CV: Record<Locale, CvDataInput> = {
  fr: {
    palette: { kind: 'preset', id: 'vertor' },
    photo: true,
    author: 'Alex DÉMO',
    jobTitle: 'Coordinateur de projets eau et assainissement',
    phone: '+226 25 00 00 00',
    email: 'alex.demo@exemple.com',
    city: 'Bobo-Dioulasso, Burkina Faso',
    website: 'exemple.com/alex-demo',
    summary:
      "Cinq ans de suivi de projets d'accès à l'eau : budgets, rapports aux partenaires et ateliers de terrain. Je cherche à coordonner des programmes au plus près des communes.",
    experience: [
      {
        title: 'Chargé de suivi-évaluation',
        organisation: 'Programme Exemple Eau et Santé',
        place: 'Ouagadougou',
        start: '2023',
        current: true,
        details: [
          'Suivi du budget de trois projets financés par des partenaires',
          'Rapports trimestriels et tableaux de bord',
          'Animation de vingt ateliers dans les communes',
        ],
      },
      {
        title: 'Assistant de projet',
        organisation: 'ONG Exemple Santé',
        place: 'Bobo-Dioulasso',
        start: '2021',
        end: '2023',
        details: [
          'Plans de travail annuels de quatre districts',
          'Collecte et analyse des données de terrain',
        ],
      },
    ],
    education: [
      {
        title: 'Master en gestion de projets',
        organisation: 'Université Exemple',
        place: 'Ouagadougou',
        start: '2019',
        end: '2021',
        details: ['Mention bien'],
      },
    ],
    skills: [
      { name: 'Suivi budgétaire', level: 5 },
      { name: 'Gestion de projet', level: 4 },
      { name: 'Tableaux de bord', level: 4 },
      { name: 'Cartographie (SIG)', level: 3 },
    ],
    languages: [
      { name: 'Français', level: 'Courant', score: 5 },
      { name: 'Anglais', level: 'Intermédiaire (B1)', score: 3 },
    ],
    interests: ['Football', 'Photographie', 'Bénévolat associatif'],
  },
  en: {
    palette: { kind: 'preset', id: 'vertor' },
    photo: true,
    author: 'Alex DÉMO',
    jobTitle: 'Water and sanitation project coordinator',
    phone: '+226 25 00 00 00',
    email: 'alex.demo@example.com',
    city: 'Bobo-Dioulasso, Burkina Faso',
    website: 'example.com/alex-demo',
    summary:
      'Five years of monitoring water access projects: budgets, partner reports and field workshops. I am looking to coordinate programmes close to the municipalities.',
    experience: [
      {
        title: 'Monitoring and evaluation officer',
        organisation: 'Example Water and Health Programme',
        place: 'Ouagadougou',
        start: '2023',
        current: true,
        details: [
          'Budget monitoring of three partner-funded projects',
          'Quarterly reports and dashboards',
          'Twenty workshops in the municipalities',
        ],
      },
      {
        title: 'Project assistant',
        organisation: 'Example Health NGO',
        place: 'Bobo-Dioulasso',
        start: '2021',
        end: '2023',
        details: ['Annual work plans of four districts', 'Field data collection and analysis'],
      },
    ],
    education: [
      {
        title: "Master's degree in project management",
        organisation: 'Example University',
        place: 'Ouagadougou',
        start: '2019',
        end: '2021',
        details: ['With honours'],
      },
    ],
    skills: [
      { name: 'Budget monitoring', level: 5 },
      { name: 'Project management', level: 4 },
      { name: 'Dashboards', level: 4 },
      { name: 'Mapping (GIS)', level: 3 },
    ],
    languages: [
      { name: 'French', level: 'Fluent', score: 5 },
      { name: 'English', level: 'Intermediate (B1)', score: 3 },
    ],
    interests: ['Football', 'Photography', 'Volunteering'],
  },
};

export const DEMO_LETTER: Record<Locale, LetterDataInput> = {
  fr: {
    kind: 'letter',
    palette: { kind: 'preset', id: 'vertor' },
    author: 'Alex DÉMO',
    city: 'Bobo-Dioulasso, Burkina Faso',
    phone: '+226 25 00 00 00',
    email: 'alex.demo@exemple.com',
    recipient: 'Monsieur le Directeur des programmes',
    company: "Agence Exemple de l'eau potable",
    department: 'Service du recrutement',
    companyAddress: '01 BP 0000, Ouagadougou',
    jobTitle: 'Coordinateur de projets eau et assainissement',
    date: 'Bobo-Dioulasso, le 15 décembre 2026',
    availability: 'Dès février 2027',
    strengths: ['Suivi budgétaire', 'Rapports aux partenaires', "Animation d'ateliers"],
    salutation: 'Monsieur le Directeur,',
    summary:
      "Chargé de suivi-évaluation depuis trois ans, je souhaite mettre mon expérience des projets d'accès à l'eau au service de vos programmes.",
    motivation: [
      "Au sein du Programme Exemple Eau et Santé, je suis le budget de trois projets financés par des partenaires, je prépare les rapports trimestriels et j'ai animé une vingtaine d'ateliers dans les communes. Cette expérience m'a appris à rendre des chiffres utiles à ceux qui décident.",
      "Votre action pour l'accès à l'eau potable dans les communes rurales rejoint mes convictions. Rigueur, aisance avec les tableaux de bord et goût du travail en équipe sont les qualités que je souhaite mettre à votre service ; je me tiens à votre disposition pour un entretien.",
    ],
    closing:
      "Je vous prie d'agréer, Monsieur le Directeur, l'expression de ma considération distinguée.",
    enclosures: ['Curriculum vitae', 'Copie du diplôme de master'],
  },
  en: {
    kind: 'letter',
    palette: { kind: 'preset', id: 'vertor' },
    author: 'Alex DÉMO',
    city: 'Bobo-Dioulasso, Burkina Faso',
    phone: '+226 25 00 00 00',
    email: 'alex.demo@example.com',
    recipient: 'Programmes Director',
    company: 'Example Drinking Water Agency',
    department: 'Recruitment office',
    companyAddress: '01 BP 0000, Ouagadougou',
    jobTitle: 'Water and sanitation project coordinator',
    date: 'Bobo-Dioulasso, 15 December 2026',
    availability: 'From February 2027',
    strengths: ['Budget monitoring', 'Partner reporting', 'Workshop facilitation'],
    salutation: 'Dear Programmes Director,',
    summary:
      'A monitoring and evaluation officer for three years, I would like to bring my experience of water access projects to your programmes.',
    motivation: [
      'With the Example Water and Health Programme, I monitor the budget of three partner-funded projects, prepare the quarterly reports and have run some twenty workshops in the municipalities. This taught me to turn figures into something useful for those who decide.',
      'Your work for access to drinking water in rural municipalities matches my convictions. Rigour, ease with dashboards and a taste for teamwork are the qualities I would like to put at your service; I would be glad to meet you for an interview.',
    ],
    closing: 'Yours sincerely,',
    enclosures: ['Curriculum vitae', "Copy of the master's degree"],
  },
};
